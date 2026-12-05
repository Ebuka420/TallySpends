import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useRef, useState, type ComponentRef } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import BrandMark from "../components/BrandMark";
import AuthBackdrop, { AuthEntrance } from "../components/AuthBackdrop";
import PasswordRecoveryForm from "../components/PasswordRecoveryForm";
import { loginSession, registerSession } from "../src/register";
import { clearPendingSignup } from "../src/security/signup";
import { claimPersonalizationDraft, hasSavedPersonalization, loadPersonalization, savePersonalization } from "../src/onboarding/personalization";
import { profileScope } from "../src/profile/model";
import { readPin } from "../src/security/pin";
import { useAppStore } from "../src/store";
import { SIGNUP_HINTS, signupFieldErrors, type SignupField } from "../src/onboarding/signupValidation";

export default function AuthScreen() {
  const router = useRouter();
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const { height: screenHeight } = useWindowDimensions();
  const [contentHeight, setContentHeight] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);

  const { login, validateOnboardingSession, theme, themeMode } = useAppStore();

  const isDark = themeMode === "dark";


  const authColors = useMemo(
    () => ({
      background: theme.background,
      surface: theme.surface,
      surfaceSoft: theme.surfaceSoft,
      inputBg: theme.surfaceSoft,
      border: theme.border,
      textPrimary: theme.textPrimary,
      textSecondary: theme.textSecondary,
      placeholder: theme.textSecondary,
      accent: theme.accent,
      accentSoft: theme.accentSoft,
      tabTrack: isDark ? theme.surfaceSoft : theme.mutedBackground,
      tabActive: theme.surface,
      buttonBg: theme.accent,
      buttonText: theme.onAccent,
    }),
    [isDark, theme],
  );

  const [authMode, setAuthMode] = useState<"login" | "signup">(mode === "signup" ? "signup" : "login");

  const [fullName, setFullName] = useState("");
  const [signupUsername, setSignupUsername] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [authError, setAuthError] = useState("");
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const [touched, setTouched] = useState<Partial<Record<SignupField, boolean>>>({});
  const [attemptedSignup, setAttemptedSignup] = useState(false);
  const fieldRefs = useRef<Partial<Record<SignupField, ComponentRef<typeof TextInput> | null>>>({});
  const signupValues = { fullName, tallyTag: signupUsername, phoneNumber, email, password, confirmPassword };
  const fieldErrors = signupFieldErrors(signupValues);
  const inputFeedback = (field: SignupField) => ({
    ref: (node: ComponentRef<typeof TextInput> | null) => { fieldRefs.current[field] = node; },
    onBlur: () => setTouched(current => ({ ...current, [field]: true })),
    accessibilityLabel: field === "tallyTag" ? "TallyTag" : field === "fullName" ? "Full name" : field === "phoneNumber" ? "Phone number" : field === "confirmPassword" ? "Confirm password" : field === "email" && authMode === "login" ? "Email or TallyTag" : field === "email" ? "Email address" : "Password",
  });
  const fieldFeedback = (field: SignupField) => {
    if (authMode !== "signup") return null;
    const error = (attemptedSignup || touched[field] || signupValues[field].length > 0) ? fieldErrors[field] : undefined;
    return <Text accessibilityLiveRegion="polite" style={{ color: error ? theme.danger : theme.textSecondary, fontSize: 12, lineHeight: 18, marginTop: -6, marginBottom: 12 }}>{error || SIGNUP_HINTS[field]}</Text>;
  };
  const handleAuthAction = async () => {
    if (isLoading) return;
    setAuthError("");
    if (authMode === "signup") {
      setAttemptedSignup(true);
      const invalid = Object.keys(fieldErrors)[0] as SignupField | undefined;
      if (invalid) { fieldRefs.current[invalid]?.focus(); setAuthError(fieldErrors[invalid] || "Check the highlighted details."); return; }
    }
    const identifierTrimmed = email.trim().toLowerCase().replace(/^@+/, "");
    if (!identifierTrimmed || !password) {
      setAuthError(authMode === "login" ? "Enter your email or TallyTag and password." : "Enter your email and password.");
      return;
    }
    setIsLoading(true);
    try {
      await clearPendingSignup();
      if (authMode === "signup") {
        const signup = {
          fullName: fullName.trim(),
          tallyTag: signupUsername.trim().replace(/^@+/, "").toLowerCase(),
          phoneNumber: phoneNumber.trim(),
          email: identifierTrimmed,
          password,
        };
        const session = await registerSession(signup);
        const user = {
          userId: session.userId,
          fullName: session.fullName || signup.fullName,
          email: session.email || signup.email,
          tallyTag: session.tallyTag || signup.tallyTag,
          phoneNumber: session.phoneNumber || signup.phoneNumber,
        };
        const owner = profileScope(user);
        if (!owner) throw new Error("The server didn't identify the new account. Please sign in to continue.");
        await login(session.accessToken, session.refreshToken, user, { activate: false });
        await validateOnboardingSession();
        await claimPersonalizationDraft(user.email || signup.email, owner);
        await savePersonalization(owner, { stage: "job", completed: false });
        setPassword(""); setConfirmPassword("");
        router.replace("/verify-email");
        return;
      }

      const session = await loginSession(identifierTrimmed, password);
      const user = {
        userId: session.userId,
        fullName: session.fullName || identifierTrimmed.split("@")[0] || "User",
        email: session.email || (identifierTrimmed.includes("@") ? identifierTrimmed : ""),
        tallyTag: session.tallyTag || (identifierTrimmed.includes("@") ? "" : identifierTrimmed),
        phoneNumber: session.phoneNumber || "",
      };
      const owner = profileScope(user);
      if (!owner) throw new Error("The server didn't identify your account. Please try again.");
      await login(session.accessToken, session.refreshToken, user, { activate: false });
      await validateOnboardingSession();
      if (user.email) await claimPersonalizationDraft(user.email, owner);
      let progress = await loadPersonalization(owner);
      if (hasSavedPersonalization(owner) && !progress.completed && progress.stage === "pin" && await readPin(owner)) {
        await savePersonalization(owner, { stage: "complete" });
        progress = await loadPersonalization(owner);
      }
      await login(undefined, undefined, undefined, { activate: true });
      setPassword(""); setConfirmPassword("");
      router.replace("/unlock");
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Couldn't complete authentication. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <SafeAreaView
      style={[
        styles.container,
        {
          backgroundColor: authColors.background,
        },
      ]}
    >
      <AuthBackdrop color={theme.accent} dark={isDark} />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={{ flex: 1 }}
      >
        <View style={[styles.authContent, { paddingTop: Math.min(96, Math.max(32, screenHeight * 0.10)) }]}>
          {/* Logo & Branding */}
          <View style={styles.brandContainer}>
            <AuthEntrance delay={60}>
              <BrandMark size={64} dark={isDark} />
            </AuthEntrance>
            <AuthEntrance delay={150} style={{ alignItems: "center", marginTop: 10 }}>
              <Text style={[styles.brandName, { color: theme.accent }]}>
                TallySpends
              </Text>
              <Text style={[styles.brandSubtitle, { color: authColors.textSecondary }]}>
                Automate your budgets, track operations.
              </Text>
            </AuthEntrance>
          </View>
          {/* Auth Mode Switcher */}
          {!passwordRecovery && <AuthEntrance delay={240}
            style={[
              styles.tabContainer,
              {
                backgroundColor: authColors.tabTrack,
                borderColor: authColors.border,
              },
            ]}
          >
            <TouchableOpacity
              style={[
                styles.tabButton,
                authMode === "login" && [
                  styles.activeTabButton,
                  {
                    backgroundColor: authColors.tabActive,
                    borderColor: isDark ? authColors.border : "transparent",
                  },
                ],
              ]}
              onPress={() => setAuthMode("login")}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.tabText,
                  {
                    color:
                      authMode === "login"
                        ? authColors.textPrimary
                        : authColors.textSecondary,
                    fontWeight: authMode === "login" ? "700" : "500",
                  },
                ]}
              >
                Log In
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.tabButton,
                authMode === "signup" && [
                  styles.activeTabButton,
                  {
                    backgroundColor: authColors.tabActive,
                    borderColor: isDark ? authColors.border : "transparent",
                  },
                ],
              ]}
              onPress={() => setAuthMode("signup")}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.tabText,
                  {
                    color:
                      authMode === "signup"
                        ? authColors.textPrimary
                        : authColors.textSecondary,
                    fontWeight: authMode === "signup" ? "700" : "500",
                  },
                ]}
              >
                Sign Up
              </Text>
            </TouchableOpacity>
          </AuthEntrance>}

          {/* The card and tabs stay anchored; only overflowing form fields scroll. */}
          <ScrollView
            style={[
              styles.formContainer,
              {
                backgroundColor: authColors.surface,
                borderColor: authColors.border,
              },
            ]}
            contentContainerStyle={styles.formContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            bounces={false}
            overScrollMode="never"
            scrollEnabled={contentHeight > viewportHeight + 1}
            onLayout={event => setViewportHeight(event.nativeEvent.layout.height)}
            onContentSizeChange={(_, height) => setContentHeight(height)}
          >
            {passwordRecovery ? <PasswordRecoveryForm theme={theme} initialEmail={email} onCancel={() => setPasswordRecovery(false)} onSuccess={() => {
              setPasswordRecovery(false); setAuthMode("login"); setPassword("");
            }} /> : <AuthEntrance trigger={authMode} delay={320} fromY={8}>
            {/* SIGNUP FIELDS */}
            {authMode === "signup" && (
              <>
                {/* Full Name */}
                <Text
                  style={[
                    styles.inputLabel,
                    {
                      color: authColors.textSecondary,
                    },
                  ]}
                >
                  Full Name
                </Text>

                <View
                  style={[
                    styles.inputWrapper,
                    {
                      backgroundColor: authColors.inputBg,
                      borderColor: authColors.border,
                    },
                  ]}
                >
                  <Ionicons
                    name="person-outline"
                    size={18}
                    color={authColors.placeholder}
                    style={styles.inputIcon}
                  />

                  <TextInput {...inputFeedback("fullName")}
                    style={[
                      styles.textInput,
                      {
                        color: authColors.textPrimary,
                      },
                    ]}
                    placeholder="John Doe"
                    placeholderTextColor={authColors.placeholder}
                    autoCapitalize="words"
                    autoCorrect={false}
                    value={fullName}
                    onChangeText={setFullName}
                  />
                </View>
                {fieldFeedback("fullName")}

                {/* TallyTag */}
                <Text
                  style={[
                    styles.inputLabel,
                    {
                      color: authColors.textSecondary,
                    },
                  ]}
                >
                  TallyTag
                </Text>

                <View
                  style={[
                    styles.inputWrapper,
                    {
                      backgroundColor: authColors.inputBg,
                      borderColor: authColors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.atSymbol,
                      {
                        color: authColors.accent,
                      },
                    ]}
                  >
                    @
                  </Text>

                  <TextInput {...inputFeedback("tallyTag")}
                    style={[
                      styles.textInput,
                      {
                        color: authColors.textPrimary,
                      },
                    ]}
                    placeholder="ebuka_99"
                    placeholderTextColor={authColors.placeholder}
                    autoCapitalize="none"
                    autoCorrect={false}
                    maxLength={30}
                    value={signupUsername}
                    onChangeText={text => setSignupUsername(text.replace(/^@+/, "").toLowerCase())}
                  />
                </View>
                {fieldFeedback("tallyTag")}



                {/* Phone Number */}
                <Text
                  style={[
                    styles.inputLabel,
                    {
                      color: authColors.textSecondary,
                    },
                  ]}
                >
                  Phone Number
                </Text>

                <View
                  style={[
                    styles.inputWrapper,
                    {
                      backgroundColor: authColors.inputBg,
                      borderColor: authColors.border,
                    },
                  ]}
                >
                  <Ionicons
                    name="call-outline"
                    size={18}
                    color={authColors.placeholder}
                    style={styles.inputIcon}
                  />

                  <TextInput {...inputFeedback("phoneNumber")}
                    style={[
                      styles.textInput,
                      {
                        color: authColors.textPrimary,
                      },
                    ]}
                    placeholder="+234 800 000 0000"
                    placeholderTextColor={authColors.placeholder}
                    keyboardType="phone-pad"
                    autoCorrect={false}
                    value={phoneNumber}
                    onChangeText={setPhoneNumber}
                  />
                </View>
                {fieldFeedback("phoneNumber")}
              </>
            )}

            {/* EMAIL / TALLYTAG */}
            <Text
              style={[
                styles.inputLabel,
                {
                  color: authColors.textSecondary,
                },
              ]}
            >
              {authMode === "login" ? "Email or TallyTag" : "Email Address"}
            </Text>

            <View
              style={[
                styles.inputWrapper,
                {
                  backgroundColor: authColors.inputBg,
                  borderColor: authColors.border,
                },
              ]}
            >
              <Ionicons
                name={
                  authMode === "login"
                    ? "person-circle-outline"
                    : "mail-outline"
                }
                size={18}
                color={authColors.placeholder}
                style={styles.inputIcon}
              />

              <TextInput {...inputFeedback("email")}
                style={[
                  styles.textInput,
                  {
                    color: authColors.textPrimary,
                  },
                ]}
                placeholder={
                  authMode === "login"
                    ? "you@example.com or @tallytag"
                    : "you@example.com"
                }
                placeholderTextColor={authColors.placeholder}
                keyboardType={
                  authMode === "login" ? "default" : "email-address"
                }
                autoCapitalize="none"
                autoCorrect={false}
                value={email}
                onChangeText={setEmail}
              />
            </View>
                {fieldFeedback("email")}

            {/* Password */}
            <Text
              style={[
                styles.inputLabel,
                {
                  color: authColors.textSecondary,
                },
              ]}
            >
              Password
            </Text>

            <View
              style={[
                styles.inputWrapper,
                {
                  backgroundColor: authColors.inputBg,
                  borderColor: authColors.border,
                },
              ]}
            >
              <Ionicons
                name="lock-closed-outline"
                size={18}
                color={authColors.placeholder}
                style={styles.inputIcon}
              />

              <TextInput {...inputFeedback("password")}
                style={[
                  styles.textInput,
                  {
                    color: authColors.textPrimary,
                  },
                ]}
                placeholder="••••••••"
                placeholderTextColor={authColors.placeholder}
                secureTextEntry={!isPasswordVisible}
                autoCapitalize="none"
                autoCorrect={false}
                value={password}
                onChangeText={setPassword}
              />

              <TouchableOpacity
                onPress={() => setIsPasswordVisible(!isPasswordVisible)}
                style={styles.eyeIcon}
              >
                <Ionicons
                  name={isPasswordVisible ? "eye-off-outline" : "eye-outline"}
                  size={19}
                  color={authColors.placeholder}
                />
              </TouchableOpacity>
            </View>
                {fieldFeedback("password")}

            {authMode === "login" && <TouchableOpacity accessibilityRole="button" onPress={() => setPasswordRecovery(true)} style={{ alignSelf: "flex-end", paddingVertical: 8 }}>
              <Text style={{ color: authColors.accent, fontSize: 12, fontWeight: "600" }}>Forgot password?</Text>
            </TouchableOpacity>}

            {/* Confirm Password */}
            {authMode === "signup" && (
              <>
                <Text
                  style={[
                    styles.inputLabel,
                    {
                      color: authColors.textSecondary,
                    },
                  ]}
                >
                  Confirm Password
                </Text>

                <View
                  style={[
                    styles.inputWrapper,
                    {
                      backgroundColor: authColors.inputBg,
                      borderColor: authColors.border,
                    },
                  ]}
                >
                  <Ionicons
                    name="lock-closed-outline"
                    size={18}
                    color={authColors.placeholder}
                    style={styles.inputIcon}
                  />

                  <TextInput {...inputFeedback("confirmPassword")}
                    style={[
                      styles.textInput,
                      {
                        color: authColors.textPrimary,
                      },
                    ]}
                    placeholder="••••••••"
                    placeholderTextColor={authColors.placeholder}
                    secureTextEntry={!isPasswordVisible}
                    autoCapitalize="none"
                    autoCorrect={false}
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
                  />
                </View>
                {fieldFeedback("confirmPassword")}
              </>
            )}

            {/* Action Button */}
            <TouchableOpacity
              style={[
                styles.actionButton,
                {
                  backgroundColor: authColors.buttonBg,
                },
                isLoading && styles.actionButtonDisabled,
              ]}
              onPress={handleAuthAction}
              disabled={isLoading}
              activeOpacity={0.85}
            >
              {isLoading ? (
                <ActivityIndicator color={authColors.buttonText} />
              ) : (
                <Text
                  style={[
                    styles.actionButtonText,
                    {
                      color: authColors.buttonText,
                    },
                  ]}
                >
                  {authMode === "login" ? "Log In" : "Create Account"}
                </Text>
              )}
            </TouchableOpacity>
            {!!authError && <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: theme.danger, fontSize: 13, lineHeight: 19, marginTop: 12, textAlign: "center" }}>{authError}</Text>}
            </AuthEntrance>}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },

  authContent: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 32,
    paddingBottom: 32,
    alignSelf: "center",
    width: "100%",
    maxWidth: 460,
  },

  brandContainer: {
    alignItems: "center",
    marginBottom: 26,
  },

  brandName: {
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: -0.5,
    marginBottom: 4,
  },

  brandSubtitle: {
    fontSize: 13,
    textAlign: "center",
  },

  tabContainer: {
    flexDirection: "row",
    borderRadius: 14,
    borderWidth: 1,
    padding: 3,
    marginBottom: 20,
  },

  tabButton: {
    flex: 1,
    paddingVertical: 10,
    alignItems: "center",
    borderRadius: 11,
    borderWidth: 1,
    borderColor: "transparent",
  },

  activeTabButton: {
    borderWidth: 1,
    shadowColor: "#000000",
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },

  tabText: {
    fontSize: 13,
  },

  formContainer: {
    borderRadius: 20,
    borderWidth: 1,
    flexGrow: 0,
    flexShrink: 1,
  },

  formContent: {
    padding: 20,
  },

  inputLabel: {
    fontSize: 11.5,
    fontWeight: "700",
    marginBottom: 6,
    marginTop: 10,
    letterSpacing: 0.2,
  },

  inputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 48,
    marginBottom: 6,
  },

  inputIcon: {
    marginRight: 10,
  },

  atSymbol: {
    fontSize: 16,
    fontWeight: "700",
    marginRight: 6,
  },

  textInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: "500",
    height: "100%",
  },

  eyeIcon: {
    padding: 6,
  },

  helperRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 2,
    marginBottom: 4,
    paddingLeft: 2,
  },

  helperText: {
    fontSize: 10.5,
    marginLeft: 5,
    lineHeight: 15,
  },

  actionButton: {
    height: 50,
    borderRadius: 13,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 20,
    marginBottom: 6,
    shadowColor: "#000000",
    shadowOffset: {
      width: 0,
      height: 4,
    },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 3,
  },

  actionButtonDisabled: {
    opacity: 0.6,
  },

  actionButtonText: {
    fontSize: 15,
    fontWeight: "700",
    letterSpacing: -0.2,
  },
});

