import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { createRef, useState, type ComponentRef } from "react";
import {
    ActivityIndicator,
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    Pressable,
    type TextInputProps,
    View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import AuthBackdrop, { AuthEntrance } from "./AuthBackdrop";
import BrandMark from "./BrandMark";
import { StatusBar } from "expo-status-bar";
import { ONBOARDING_THEME } from "../src/onboarding/brand";
import PasswordRecoveryForm from "./PasswordRecoveryForm";
import {
    claimPersonalizationDraft,
    hasSavedPersonalization,
    loadPersonalization,
    savePersonalization,
} from "../src/onboarding/personalization";
import {
    SIGNUP_HINTS,
    signupFieldErrors,
    type SignupField,
} from "../src/onboarding/signupValidation";
import { profileScope } from "../src/profile/model";
import { loginSession, registerSession } from "../src/register";
import { readPin } from "../src/security/pin";
import { clearPendingSignup } from "../src/security/signup";
import { useAppStore } from "../src/store";

type Mode = "login" | "signup";
export default function AuthScreen({ mode }: { mode: Mode }) {
  const { login, validateOnboardingSession } = useAppStore();
  return <AuthForm mode={mode} session={{ login, validateOnboardingSession }} />;
}

type AuthProps = { mode: Mode } & (
  | { session: Pick<ReturnType<typeof useAppStore>, "login" | "validateOnboardingSession">; preview?: never }
  | { session?: never; preview: { open: (mode: Mode) => void; next: () => void } }
);
export function AuthForm({ mode: authMode, session: actions, preview }: AuthProps) {
  const router = useRouter();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const fullName = [firstName.trim(), lastName.trim()].filter(Boolean).join(" ");
  const [signupUsername, setSignupUsername] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [authError, setAuthError] = useState("");
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const [touched, setTouched] = useState<Partial<Record<SignupField, boolean>>>(
    {},
  );
  const [attemptedSignup, setAttemptedSignup] = useState(false);
  const [fieldRefs] = useState(() => ({
    fullName: createRef<ComponentRef<typeof TextInput>>(),
    tallyTag: createRef<ComponentRef<typeof TextInput>>(),
    phoneNumber: createRef<ComponentRef<typeof TextInput>>(),
    email: createRef<ComponentRef<typeof TextInput>>(),
    password: createRef<ComponentRef<typeof TextInput>>(),
    confirmPassword: createRef<ComponentRef<typeof TextInput>>(),
  }));
  const signupValues = {
    fullName,
    tallyTag: signupUsername,
    phoneNumber,
    email,
    password,
    confirmPassword,
  };
  const fieldErrors = signupFieldErrors(signupValues);
  const [focused, setFocused] = useState<SignupField | null>(null);
  const inputFeedback = (field: SignupField) => ({
    ref: fieldRefs[field],
    onFocus: () => setFocused(field),
    onBlur: () => { setFocused(null); setTouched(current => ({ ...current, [field]: true })); },
    accessibilityLabel:
      field === "tallyTag"
        ? "TallyTag"
        : field === "fullName"
          ? "Full name"
          : field === "phoneNumber"
            ? "Phone number"
            : field === "confirmPassword"
              ? "Confirm password"
              : field === "email" && authMode === "login"
                ? "Email or TallyTag"
                : field === "email"
                  ? "Email address"
                  : "Password",
  });
  const fieldFeedback = (field: SignupField) => {
    if (authMode !== "signup") return null;
    const error =
      attemptedSignup || touched[field]
        ? fieldErrors[field]
        : undefined;
    if (!error && (focused !== field || (field !== "password" && field !== "tallyTag"))) return null;
    return (
      <Text
        accessibilityLiveRegion="polite"
        style={{
          color: error ? theme.danger : theme.textSecondary,
          fontSize: 12,
          lineHeight: 18,
          marginTop: 6,
          marginBottom: 2,
        }}
      >
        {error || SIGNUP_HINTS[field]}
      </Text>
    );
  };
  const handleAuthAction = async () => {
    if (preview) return preview.next();
    const { login, validateOnboardingSession } = actions;
    if (isLoading) return;
    setAuthError("");
    if (authMode === "signup") {
      setAttemptedSignup(true);

      const invalid = Object.keys(fieldErrors)[0] as SignupField | undefined;
      if (invalid) {
        fieldRefs[invalid].current?.focus();
        setAuthError(fieldErrors[invalid] || "Check the highlighted details.");
        return;
      }
    }
    const identifierTrimmed = email.trim().toLowerCase().replace(/^@+/, "");
    if (!identifierTrimmed || !password) {
      setAuthError(
        authMode === "login"
          ? "Enter your email or TallyTag and password."
          : "Enter your email and password.",
      );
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
        if (!owner)
          throw new Error(
            "The server didn't identify the new account. Please sign in to continue.",
          );
        await login(session.accessToken, session.refreshToken, user, {
          activate: false,
        });
        await validateOnboardingSession();
        await claimPersonalizationDraft(user.email || signup.email, owner);

        await savePersonalization(owner, { stage: "birthday", completed: false });
        setPassword("");
        setConfirmPassword("");
        router.replace("/verify-email");
        return;
      }

      const session = await loginSession(identifierTrimmed, password);
      const user = {
        userId: session.userId,
        fullName: session.fullName || identifierTrimmed.split("@")[0] || "User",
        email:
          session.email ||
          (identifierTrimmed.includes("@") ? identifierTrimmed : ""),
        tallyTag:
          session.tallyTag ||
          (identifierTrimmed.includes("@") ? "" : identifierTrimmed),
        phoneNumber: session.phoneNumber || "",
      };
      const owner = profileScope(user);
      if (!owner)
        throw new Error(
          "The server didn't identify your account. Please try again.",
        );
      await login(session.accessToken, session.refreshToken, user, {
        activate: false,
      });
      await validateOnboardingSession();
      if (user.email) await claimPersonalizationDraft(user.email, owner);
      let progress = await loadPersonalization(owner);
      if (
        hasSavedPersonalization(owner) &&
        !progress.completed &&
        progress.stage === "pin" &&
        (await readPin(owner))
      ) {
        await savePersonalization(owner, { stage: "complete" });
        progress = await loadPersonalization(owner);
      }
      await login(undefined, undefined, undefined, { activate: true });
      setPassword("");
      setConfirmPassword("");
      router.replace("/unlock");
    } catch (error) {
      setAuthError(
        error instanceof Error
          ? error.message
          : "Couldn't complete authentication. Please try again.",
      );
    } finally {
      setIsLoading(false);
    }
  };
  const inputStyle = [styles.input, { color: theme.textPrimary }];
  const field = (name: SignupField, placeholder: string, value: string, onChangeText: (value: string) => void, props: TextInputProps = {}) => (
    <View style={styles.field}>
      <View style={styles.inputRow}>
        <TextInput {...inputFeedback(name)} placeholder={placeholder} placeholderTextColor={theme.textSecondary}
          value={value} onChangeText={onChangeText} style={inputStyle} editable={!preview && !isLoading}
          autoCapitalize="none" autoCorrect={false} {...props} />
        {(name === "password" || name === "confirmPassword") && <Pressable accessibilityRole="button"
          accessibilityLabel={isPasswordVisible ? "Hide password" : "Show password"}
          onPress={() => setIsPasswordVisible(value => !value)} style={styles.eye}>
          <Ionicons name={isPasswordVisible ? "eye-off-outline" : "eye-outline"} size={21} color={theme.textSecondary} />
        </Pressable>}
      </View>
      {fieldFeedback(name)}
    </View>
  );

  return <SafeAreaView style={styles.screen} edges={["top", "left", "right"]}>
    <StatusBar style="dark" />
    <AuthBackdrop />
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <View style={styles.card}>
          <AuthEntrance delay={40} fromY={3} style={styles.logo}>
            <View accessible accessibilityRole="header" accessibilityLabel={passwordRecovery ? "Reset password" : authMode === "signup" ? "Create a TallySpends account" : "Log in to TallySpends"}>
              <BrandMark size={92} palette={theme} />
            </View>
          </AuthEntrance>
          <AuthEntrance delay={100} fromY={4} style={styles.form}>
            {passwordRecovery ? <PasswordRecoveryForm theme={theme} initialEmail={email}
              onCancel={() => setPasswordRecovery(false)} onSuccess={() => { setPasswordRecovery(false); setPassword(""); }} /> : <>
              {authMode === "signup" && <>
                <View style={styles.field}>
                  <View style={styles.inputRow}>
                    <TextInput {...inputFeedback("fullName")} accessibilityLabel="First name" placeholder="First name" placeholderTextColor={theme.textSecondary}
                      autoCapitalize="words" autoComplete="given-name" autoCorrect={false} value={firstName} onChangeText={setFirstName} editable={!preview && !isLoading} style={inputStyle} />
                    <View style={styles.nameDivider} />
                    <TextInput accessibilityLabel="Last name" placeholder="Last name" placeholderTextColor={theme.textSecondary}
                      autoCapitalize="words" autoComplete="family-name" autoCorrect={false} value={lastName} onChangeText={setLastName} editable={!preview && !isLoading} style={inputStyle} />
                  </View>
                  {fieldFeedback("fullName")}
                </View>
                {field("email", "Email address", email, setEmail, { keyboardType: "email-address", autoComplete: "email" })}
                {field("tallyTag", "Your TallyTag", signupUsername, text => setSignupUsername(text.replace(/^@+/, "").toLowerCase()), { maxLength: 30, autoComplete: "username-new" })}
                {field("phoneNumber", "Phone number", phoneNumber, setPhoneNumber, { keyboardType: "phone-pad", autoComplete: "tel" })}
              </>}
              {authMode === "login" && field("email", "Email or TallyTag", email, setEmail, { autoComplete: "username" })}
              {field("password", "Password", password, setPassword, { secureTextEntry: !isPasswordVisible, autoComplete: authMode === "signup" ? "new-password" : "current-password" })}
              {authMode === "signup" && field("confirmPassword", "Confirm password", confirmPassword, setConfirmPassword, { secureTextEntry: !isPasswordVisible, autoComplete: "new-password" })}
              {authMode === "login" && <Pressable accessibilityRole="button" disabled={!!preview || isLoading} onPress={() => { setAuthError(""); setPasswordRecovery(true); }} style={styles.forgot}><Text style={styles.link}>Forgot password?</Text></Pressable>}
              {!!authError && <Text accessibilityRole="alert" style={styles.error}>{authError}</Text>}
              <Pressable accessibilityRole="button" accessibilityState={{ busy: isLoading, disabled: isLoading }} disabled={isLoading}
                onPress={() => void handleAuthAction()} style={({ pressed }) => [styles.submit, { opacity: isLoading ? .6 : pressed ? .85 : 1 }]}>
                {isLoading ? <ActivityIndicator color={theme.onAccent} /> : <Text style={styles.submitText}>{preview ? "Preview setup" : authMode === "signup" ? "Create account" : "Log in"}</Text>}
              </Pressable>
              <Pressable accessibilityRole="link" disabled={isLoading} onPress={() => preview ? preview.open(authMode === "signup" ? "login" : "signup") : router.replace(authMode === "signup" ? "/login" : "/signup")} style={styles.switchLink}>
                <Text style={styles.switchText}>{authMode === "signup" ? "Have an account? " : "New to TallySpends? "}<Text style={styles.link}>{authMode === "signup" ? "Log in here" : "Sign up here"}</Text></Text>
              </Pressable>
            </>}
          </AuthEntrance>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

const theme = ONBOARDING_THEME;
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.background },
  scroll: { flexGrow: 1, paddingTop: 16, paddingHorizontal: 16, paddingBottom: 28, justifyContent: "center" },
  card: { width: "100%", maxWidth: 480, alignSelf: "center" },
  logo: { alignItems: "center", marginBottom: 22 },
  form: { borderRadius: 36, paddingHorizontal: 22, paddingTop: 28, paddingBottom: 12, backgroundColor: theme.surface },
  field: { marginBottom: 9 },
  inputRow: { backgroundColor: theme.surfaceSoft, borderRadius: 28, flexDirection: "row", alignItems: "center", overflow: "hidden" },
  nameDivider: { alignSelf: "stretch", width: 3, backgroundColor: theme.surface },
  input: { flex: 1, minWidth: 0, minHeight: 49, paddingHorizontal: 17, paddingVertical: 12, fontSize: 14 },
  eye: { minWidth: 54, minHeight: 49, alignItems: "center", justifyContent: "center", borderLeftWidth: 3, borderColor: theme.surface },
  forgot: { alignSelf: "flex-end", minHeight: 44, justifyContent: "center" },
  link: { color: theme.accent, fontSize: 13, fontWeight: "600", textDecorationLine: "underline" },
  error: { color: theme.danger, fontSize: 12, lineHeight: 18, marginTop: 14 },
  submit: { minHeight: 56, borderRadius: 30, backgroundColor: theme.accent, alignItems: "center", justifyContent: "center", padding: 16, marginTop: 16 },
  submitText: { color: theme.onAccent, fontSize: 15, fontWeight: "700" },
  switchLink: { minHeight: 52, alignItems: "center", justifyContent: "center", marginTop: 6 },
  switchText: { color: theme.textSecondary, fontSize: 13, lineHeight: 21, textAlign: "center" },
});
