import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ScrollViewInstance, TextInputInstance } from "react-native";
import {
    ActivityIndicator,
    Keyboard,
    KeyboardAvoidingView,
    Modal,
    Platform,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { CoachAttachment } from "../src/coach/attachments";
import { CoachRequestError, requestCoachReply } from "../src/coach/chat";
import {
    coachFinancialFacts,
    coachQuestionWithContext,
    newConversation,
    saveCoachConversation,
    type CoachConversation,
} from "../src/coach/history";
import {
    getFinancialAccountScope,
    subscribeFinancialAccountScope,
} from "../src/financialAccountContext";
import { MotionPressable, MotionReveal } from "../src/motion/Motion";
import { MOTION } from "../src/motion/tokens";
import {
    getProfileSnapshot,
    subscribeProfile,
} from "../src/profile/repository";
import { readStoredSessionTokens } from "../src/security/tokenStorage";
import { useAppStore } from "../src/store";
import type { ThemePalette } from "../src/theme";
import CoachAttachmentTray from "./CoachAttachmentTray";
import CoachLibraryPanel from "./CoachLibraryPanel";
type Message = {
  id: string;
  sender: "user" | "coach";
  text: string;
};
const prompts = [
  {
    icon: "pie-chart-outline",
    title: "Plan my budget",
    text: "How can I build a budget I can stick to?",
  },
  {
    icon: "wallet-outline",
    title: "Build a saving habit",
    text: "Help me make a simple savings plan.",
  },
  {
    icon: "receipt-outline",
    title: "Spend more mindfully",
    text: "How can I cut back on everyday spending?",
  },
  {
    icon: "compass-outline",
    title: "Find my next step",
    text: "Where should I start with managing my money?",
  },
] as const;
export function SmartCoachSheet(
  props: Omit<Parameters<typeof AccountCoachSheet>[0], "owner">,
) {
  const { scope } = useSyncExternalStore(
    subscribeProfile,
    getProfileSnapshot,
    getProfileSnapshot,
  );
  return <AccountCoachSheet {...props} owner={scope} />;
}
export function AccountCoachSheet({
  visible,
  onClose,
  theme,
  dark,
  owner,
}: {
  visible: boolean;
  onClose: () => void;
  theme: ThemePalette;
  dark: boolean;
  owner: string | null;
}) {
  const financialScope = useSyncExternalStore(
    subscribeFinancialAccountScope,
    getFinancialAccountScope,
    getFinancialAccountScope,
  );
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const appStore = useAppStore();
  const [chat, setChat] = useState<CoachConversation>(newConversation);
  const messages = chat.messages;
  const setMessages = (change: (previous: Message[]) => Message[]) =>
    setChat((previous) => ({
      ...previous,
      updatedAt: new Date().toISOString(),
      messages: change(previous.messages),
    }));
  const [mode, setMode] = useState<"chat" | "history">("chat");
  const [conversationStarted, setConversationStarted] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [storageRevision, setStorageRevision] = useState(0);
  const ownerRef = useRef(owner);
  const ownerReady = ownerRef.current === owner;
  useEffect(() => {
    if (ownerRef.current === owner) return;
    request.current?.abort();
    request.current = null;
    locked.current = false;
    ownerRef.current = owner;
    Keyboard.dismiss();
    setChat(newConversation());
    setMode("chat");
    setConversationStarted(false);
    setStorageError(null);
    setStorageRevision(0);
    setInput("");
    setAttachments([]);
    setAttachmentMenu(false);
    setBusy(false);
    setFailure(null);
  }, [owner]);
  useEffect(() => {
    let active = true;
    if (owner && ownerReady && chat.messages.length)
      void saveCoachConversation(owner, chat, financialScope)
        .then(() => {
          if (active) setStorageError(null);
        })
        .catch(() => {
          if (active)
            setStorageError(
              "Couldn't save this conversation on this device. Please retry.",
            );
        });
    return () => {
      active = false;
    };
  }, [owner, ownerReady, chat, storageRevision, financialScope]);
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<CoachAttachment[]>([]);
  const [attachmentMenu, setAttachmentMenu] = useState(false);
  useEffect(() => {
    if (!visible || mode !== "chat") setAttachmentMenu(false);
  }, [visible, mode]);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{
    question: string;
    message: string;
    requiresSignIn: boolean;
  } | null>(null);
  const locked = useRef(false);
  const request = useRef<AbortController | null>(null);
  const feed = useRef<ScrollViewInstance | null>(null);
  const composer = useRef<TextInputInstance | null>(null);
  const followLatest = useRef(true);
  const onAccent = theme.onAccent;
  const startNewConversation = () => {
    if (busy) return;
    setChat(newConversation());
    setAttachments([]);
    setAttachmentMenu(false);
    setConversationStarted(true);
    setInput("");
    setFailure(null);
    setMode("chat");
    requestAnimationFrame(() => composer.current?.focus());
  };
  const returnToCoachHome = () => {
    setChat(newConversation());
    setAttachments([]);
    setAttachmentMenu(false);
    setConversationStarted(false);
    setInput("");
    setFailure(null);
    setMode("chat");
  };
  const handleBack = () => {
    if (mode === "history") {
      returnToCoachHome();
      return;
    }
    if (messages.length) {
      setMode("history");
      return;
    }
    if (conversationStarted) {
      returnToCoachHome();
      return;
    }
    onClose();
  };
  useEffect(
    () => () => {
      request.current?.abort();
    },
    [],
  );
  const send = async (retry?: string) => {
    const question = (retry ?? input).trim();
    if (
      !question ||
      locked.current ||
      !owner ||
      attachments.length ||
      attachmentMenu
    )
      return;
    locked.current = true;
    setBusy(true);
    setFailure(null);
    followLatest.current = true;
    if (!retry) {
      setConversationStarted(true);
      setMessages((previous) => [
        ...previous,
        {
          id: `user-${Date.now()}`,
          sender: "user",
          text: question,
        },
      ]);
      setInput("");
    }
    const controller = new AbortController();
    request.current = controller;
    const timeout = setTimeout(() => controller.abort(), 30000);
    try {
      const session = getProfileSnapshot();
      if (session.scope !== owner) return;
      // Prefer the persisted/current app credentials. The profile snapshot can
      // briefly lag after another authenticated request rotates the tokens.
      const storedTokens = await readStoredSessionTokens();
      if (getProfileSnapshot().scope !== owner) return;
      const token = storedTokens?.token || appStore.token || session.token;
      const refreshToken =
        storedTokens?.refreshToken ||
        appStore.refreshToken ||
        session.refreshToken;
      const answer = await requestCoachReply(
        coachQuestionWithContext(
          question,
          coachFinancialFacts(
            owner,
            appStore.budgetWallet,
            appStore.transactions,
            appStore.transactionFeedError,
            financialScope,
          ),
          retry ? messages.slice(0, -1) : messages,
        ),
        token,
        controller.signal,
        fetch,
        {
          refreshToken,
          saveTokens: async (accessToken, nextRefreshToken) => {
            if (getProfileSnapshot().scope !== owner)
              throw new Error("Account changed");
            // Update the shared authenticated store as well as persistence so
            // every feature sees the rotated access and refresh tokens.
            await appStore.login(accessToken, nextRefreshToken, undefined, {
              activate: false,
            });
            if (getProfileSnapshot().scope !== owner)
              throw new Error("Account changed");
          },
        },
      );
      if (getProfileSnapshot().scope !== owner) return;
      setMessages((previous) => [
        ...previous,
        {
          id: `coach-${Date.now()}`,
          sender: "coach",
          text: answer,
        },
      ]);
      Haptics.selectionAsync().catch(() => {});
    } catch (error) {
      if (getProfileSnapshot().scope !== owner) return;
      setFailure({
        question,
        requiresSignIn:
          !controller.signal.aborted &&
          error instanceof CoachRequestError &&
          error.requiresSignIn,
        message: controller.signal.aborted
          ? "That reply took too long. Your question is saved here—try again when you're ready."
          : error instanceof CoachRequestError
            ? error.message
            : "Couldn't connect. Check your connection and try again.",
      });
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) {
        request.current = null;
        locked.current = false;
        setBusy(false);
      }
    }
  };
  const starter = (text: string) => {
    setConversationStarted(true);
    setInput(text);
    composer.current?.focus();
  };
  return (
    <Modal
      visible={visible && ownerReady}
      transparent
      animationType="none"
      onRequestClose={handleBack}
    >
      <MotionReveal visible={visible} distance={0} style={s.overlay}>
        <MotionPressable
          accessibilityLabel="Close Smart Coach"
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={[
            s.keyboard,
            {
              paddingTop: insets.top + 10,
            },
          ]}
          pointerEvents="box-none"
        >
          <MotionReveal
            visible={visible}
            distance={MOTION.distance.sheet}
            accessibilityViewIsModal
            style={[
              s.sheet,
              {
                backgroundColor: theme.background,
                paddingTop: insets.top,
                paddingBottom: Math.max(12, insets.bottom),
              },
            ]}
          >
            <View
              style={[
                s.handle,
                {
                  backgroundColor: theme.border,
                },
              ]}
            />
            <View
              style={[
                s.header,
                {
                  borderColor: theme.border,
                },
              ]}
            >
              {mode === "chat" &&
                (messages.length > 0 || conversationStarted) && (
                  <MotionPressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      messages.length
                        ? "Back to chat history"
                        : "Back to coach home"
                    }
                    onPress={handleBack}
                    style={[
                      s.close,
                      { backgroundColor: theme.surfaceSoft, marginRight: 8 },
                    ]}
                  >
                    <Ionicons
                      name="chevron-back"
                      size={21}
                      color={theme.textPrimary}
                    />
                  </MotionPressable>
                )}
              <View
                style={[
                  s.avatar,
                  {
                    backgroundColor: theme.accentSoft,
                  },
                ]}
              >
                <Ionicons name="sparkles" size={23} color={theme.accent} />
              </View>
              <View
                style={{
                  flex: 1,
                }}
              >
                <Text
                  style={[
                    s.title,
                    {
                      color: theme.textPrimary,
                    },
                  ]}
                >
                  Smart Coach
                </Text>
                <Text
                  style={[
                    s.subtitle,
                    {
                      color: theme.textSecondary,
                    },
                  ]}
                >
                  A little clarity for your money
                </Text>
              </View>
              {mode === "chat" &&
                (messages.length > 0 || conversationStarted) && (
                  <MotionPressable
                    accessibilityRole="button"
                    accessibilityLabel="Start a new conversation"
                    disabled={busy}
                    onPress={startNewConversation}
                    style={[
                      s.close,
                      {
                        backgroundColor: theme.surfaceSoft,
                        marginRight: 8,
                        opacity: busy ? 0.5 : 1,
                      },
                    ]}
                  >
                    <Ionicons name="add" size={22} color={theme.accent} />
                  </MotionPressable>
                )}
              <MotionPressable
                accessibilityRole="button"
                accessibilityLabel="Close Smart Coach"
                onPress={onClose}
                style={[
                  s.close,
                  {
                    backgroundColor: theme.surfaceSoft,
                  },
                ]}
              >
                <Ionicons name="close" size={21} color={theme.textPrimary} />
              </MotionPressable>
            </View>
            <ScrollView
              ref={feed}
              style={{
                flex: 1,
              }}
              contentContainerStyle={s.feed}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              onScroll={({ nativeEvent: e }) => {
                followLatest.current =
                  e.contentOffset.y + e.layoutMeasurement.height >=
                  e.contentSize.height - 100;
              }}
              scrollEventThrottle={100}
              onContentSizeChange={() => {
                if (mode === "chat" && messages.length && followLatest.current)
                  feed.current?.scrollToEnd({
                    animated: true,
                  });
              }}
            >
              {mode !== "chat" ? (
                <CoachLibraryPanel
                  key={`${owner}-${financialScope.kind}-${financialScope.id}-${mode}`}
                  owner={owner}
                  theme={theme}
                  busy={busy}
                  activeId={chat.id}
                  backLabel="Back to coach home"
                  onBack={returnToCoachHome}
                  onOpen={(saved) => {
                    setChat(saved);
                    setAttachments([]);
                    setAttachmentMenu(false);
                    setConversationStarted(true);
                    setInput("");
                    setFailure(null);
                    setMode("chat");
                  }}
                  onNew={startNewConversation}
                />
              ) : (
                <>
                  {storageError && (
                    <View>
                      <Text
                        accessibilityLiveRegion="polite"
                        style={{ color: theme.textSecondary }}
                      >
                        {storageError}
                      </Text>
                      <MotionPressable
                        accessibilityRole="button"
                        onPress={() => setStorageRevision((value) => value + 1)}
                      >
                        <Text style={{ color: theme.accent }}>
                          Retry saving/loading
                        </Text>
                      </MotionPressable>
                    </View>
                  )}
                  {!owner && (
                    <Text style={{ color: theme.textSecondary }}>
                      Sign in to use Smart Coach and your saved conversations.
                    </Text>
                  )}
                  {!messages.length && !conversationStarted ? (
                    <>
                      <View style={s.welcome}>
                        <View
                          style={[
                            s.welcomeIcon,
                            {
                              backgroundColor: theme.accentSoft,
                            },
                          ]}
                        >
                          <Ionicons
                            name="sparkles-outline"
                            size={34}
                            color={theme.accent}
                          />
                        </View>
                        <Text
                          style={[
                            s.eyebrow,
                            {
                              color: theme.accent,
                            },
                          ]}
                        >
                          YOUR MONEY, A LITTLE CLEARER
                        </Text>
                        <Text
                          style={[
                            s.hero,
                            {
                              color: theme.textPrimary,
                            },
                          ]}
                        >
                          Let's figure it out,{"\n"}one step at a time.
                        </Text>
                        <Text
                          style={[
                            s.intro,
                            {
                              color: theme.textSecondary,
                            },
                          ]}
                        >
                          Talk through a budget, build a saving habit,{"\n"}or
                          start with what's on your mind.
                        </Text>
                      </View>
                      <Text
                        style={[
                          s.promptLabel,
                          {
                            color: theme.textSecondary,
                          },
                        ]}
                      >
                        A GOOD PLACE TO START
                      </Text>
                      <View style={s.prompts}>
                        {prompts.map((prompt) => (
                          <MotionPressable
                            key={prompt.title}
                            accessibilityRole="button"
                            accessibilityLabel={prompt.title}
                            onPress={() => starter(prompt.text)}
                            style={({ pressed }) => [
                              s.prompt,
                              {
                                backgroundColor: pressed
                                  ? theme.accentSoft
                                  : theme.surface,
                                borderColor: theme.border,
                              },
                            ]}
                          >
                            <Ionicons
                              name={prompt.icon}
                              size={22}
                              color={theme.accent}
                            />
                            <Text
                              style={[
                                s.promptTitle,
                                {
                                  color: theme.textPrimary,
                                },
                              ]}
                            >
                              {prompt.title}
                            </Text>
                            <Ionicons
                              name="arrow-up-outline"
                              size={16}
                              color={theme.accentSecondary}
                              style={{
                                alignSelf: "flex-end",
                                transform: [
                                  {
                                    rotate: "45deg",
                                  },
                                ],
                              }}
                            />
                          </MotionPressable>
                        ))}
                      </View>
                      <Text
                        style={[s.promptLabel, { color: theme.textSecondary }]}
                      >
                        CHAT HISTORY
                      </Text>
                      <MotionPressable
                        accessibilityRole="button"
                        onPress={() => setMode("history")}
                        style={[
                          s.prompt,
                          {
                            width: "100%",
                            backgroundColor: theme.surface,
                            borderColor: theme.border,
                          },
                        ]}
                      >
                        <Ionicons
                          name="time-outline"
                          size={22}
                          color={theme.accent}
                        />
                        <Text
                          style={[s.promptTitle, { color: theme.textPrimary }]}
                        >
                          Go through past conversations
                        </Text>
                      </MotionPressable>
                    </>
                  ) : (
                    <>
                      {!messages.length ? (
                        <View style={[s.welcome, { paddingTop: 24 }]}>
                          <View
                            style={[
                              s.welcomeIcon,
                              { backgroundColor: theme.accentSoft },
                            ]}
                          >
                            <Ionicons
                              name="chatbubble-ellipses-outline"
                              size={30}
                              color={theme.accent}
                            />
                          </View>
                          <Text style={[s.eyebrow, { color: theme.accent }]}>
                            NEW CONVERSATION
                          </Text>
                          <Text style={[s.hero, { color: theme.textPrimary }]}>
                            What would you like to work through?
                          </Text>
                          <Text
                            style={[s.intro, { color: theme.textSecondary }]}
                          >
                            Type below to start. Your conversation will appear
                            in chat history.
                          </Text>
                        </View>
                      ) : (
                        <Text
                          style={[
                            s.conversationLabel,
                            {
                              color: theme.textSecondary,
                            },
                          ]}
                        >
                          YOUR CONVERSATION
                        </Text>
                      )}
                      {messages.map((message) =>
                        message.sender === "user" ? (
                          <View
                            key={message.id}
                            style={[
                              s.userMessage,
                              {
                                backgroundColor: theme.accent,
                              },
                            ]}
                          >
                            <Text
                              selectable
                              style={[
                                s.messageText,
                                {
                                  color: onAccent,
                                },
                              ]}
                            >
                              {message.text}
                            </Text>
                          </View>
                        ) : (
                          <View key={message.id} style={s.coachMessage}>
                            <View style={s.coachLabel}>
                              <Ionicons
                                name="sparkles"
                                size={13}
                                color={theme.accent}
                              />
                              <Text
                                style={{
                                  color: theme.accent,
                                  fontSize: 10,
                                  fontWeight: "700",
                                  letterSpacing: 0.8,
                                }}
                              >
                                SMART COACH
                              </Text>
                            </View>
                            <Text
                              selectable
                              style={[
                                s.messageText,
                                {
                                  color: theme.textPrimary,
                                },
                              ]}
                            >
                              {message.text}
                            </Text>
                          </View>
                        ),
                      )}
                    </>
                  )}
                  {busy && (
                    <View
                      accessibilityLiveRegion="polite"
                      style={[
                        s.thinking,
                        {
                          backgroundColor: theme.surfaceSoft,
                        },
                      ]}
                    >
                      <ActivityIndicator size="small" color={theme.accent} />
                      <Text
                        style={{
                          color: theme.textSecondary,
                          fontSize: 12,
                        }}
                      >
                        Thinking it through…
                      </Text>
                    </View>
                  )}
                  {failure && (
                    <View
                      accessibilityLiveRegion="polite"
                      style={[
                        s.error,
                        {
                          backgroundColor: theme.surface,
                          borderColor: theme.border,
                        },
                      ]}
                    >
                      <Ionicons
                        name="cloud-offline-outline"
                        size={22}
                        color={theme.textSecondary}
                      />
                      <Text
                        style={{
                          color: theme.textSecondary,
                          flex: 1,
                          fontSize: 12,
                          lineHeight: 19,
                        }}
                      >
                        {failure.message}
                      </Text>
                      <MotionPressable
                        accessibilityRole="button"
                        accessibilityLabel={
                          failure.requiresSignIn
                            ? "Sign in to Smart Coach"
                            : "Retry last question"
                        }
                        onPress={() => {
                          if (failure.requiresSignIn) {
                            onClose();
                            router.push("/auth");
                          } else {
                            send(failure.question);
                          }
                        }}
                        style={{
                          padding: 8,
                        }}
                      >
                        <Text
                          style={{
                            color: theme.accent,
                            fontWeight: "700",
                            fontSize: 12,
                          }}
                        >
                          {failure.requiresSignIn ? "Sign in" : "Retry"}
                        </Text>
                      </MotionPressable>
                    </View>
                  )}
                </>
              )}
            </ScrollView>
            <View
              style={[
                s.composerArea,
                { display: mode === "chat" ? "flex" : "none" },
                {
                  borderColor: theme.border,
                },
              ]}
            >
              {!!messages.length && (
                <ScrollView
                  horizontal
                  keyboardShouldPersistTaps="handled"
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{
                    gap: 7,
                    paddingBottom: 10,
                  }}
                >
                  {[
                    "Make it simpler",
                    "Give me an example",
                    "What should I do first?",
                  ].map((text) => (
                    <MotionPressable
                      key={text}
                      accessibilityRole="button"
                      onPress={() => starter(text)}
                      style={[
                        s.followup,
                        {
                          backgroundColor: theme.surfaceSoft,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: theme.textSecondary,
                          fontSize: 11,
                        }}
                      >
                        {text}
                      </Text>
                    </MotionPressable>
                  ))}
                </ScrollView>
              )}
              <CoachAttachmentTray
                key={chat.id}
                files={attachments}
                onChange={setAttachments}
                open={attachmentMenu}
                onClose={() => setAttachmentMenu(false)}
                active={visible && mode === "chat" && attachmentMenu}
                theme={theme}
              />
              <View
                style={[
                  s.composer,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                  },
                ]}
              >
                <MotionPressable
                  accessibilityRole="button"
                  accessibilityLabel="Add attachments"
                  accessibilityState={{
                    expanded: attachmentMenu,
                    disabled: busy || !owner,
                  }}
                  disabled={busy || !owner}
                  onPress={() => {
                    Keyboard.dismiss();
                    setAttachmentMenu((value) => !value);
                  }}
                  style={{
                    width: 40,
                    height: 40,
                    alignItems: "center",
                    justifyContent: "center",
                    opacity: busy || !owner ? 0.4 : 1,
                  }}
                >
                  <Ionicons
                    name={attachmentMenu ? "close" : "add"}
                    size={26}
                    color={theme.textPrimary}
                  />
                </MotionPressable>
                <TextInput
                  ref={composer}
                  accessibilityLabel="Message Smart Coach"
                  placeholder="What's on your mind?"
                  placeholderTextColor={theme.textSecondary}
                  value={input}
                  onChangeText={setInput}
                  multiline
                  maxLength={2000}
                  style={[
                    s.input,
                    {
                      color: theme.textPrimary,
                    },
                  ]}
                />
                <MotionPressable
                  accessibilityRole="button"
                  accessibilityLabel="Send message"
                  accessibilityState={{
                    disabled:
                      busy ||
                      !input.trim() ||
                      !owner ||
                      !!attachments.length ||
                      attachmentMenu,
                  }}
                  disabled={
                    busy ||
                    !input.trim() ||
                    !owner ||
                    !!attachments.length ||
                    attachmentMenu
                  }
                  onPress={() => send()}
                  style={[
                    s.send,
                    {
                      backgroundColor: theme.accent,
                      opacity:
                        busy ||
                        !input.trim() ||
                        !owner ||
                        attachments.length ||
                        attachmentMenu
                          ? 0.4
                          : 1,
                    },
                  ]}
                >
                  <Ionicons name="arrow-up" size={22} color={onAccent} />
                </MotionPressable>
              </View>
              <Text
                style={[
                  s.note,
                  {
                    color: theme.textSecondary,
                  },
                ]}
              >
                Your space for everyday money questions.
              </Text>
            </View>
          </MotionReveal>
        </KeyboardAvoidingView>
      </MotionReveal>
    </Modal>
  );
}
const s = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(12,8,17,.48)",
  },
  keyboard: {
    flex: 1,
    justifyContent: "flex-end",
  },
  sheet: {
    height: "94%",
    width: "100%",
    maxWidth: 600,
    alignSelf: "center",
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    overflow: "hidden",
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 4,
    alignSelf: "center",
    marginTop: 10,
    marginBottom: 10,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 20,
    paddingBottom: 17,
    borderBottomWidth: 1,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontSize: 18,
    fontWeight: "800",
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 11,
    marginTop: 4,
  },
  close: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  feed: {
    padding: 22,
    paddingBottom: 24,
    gap: 18,
  },
  welcome: {
    alignItems: "center",
    paddingTop: 16,
    paddingBottom: 8,
  },
  welcomeIcon: {
    height: 76,
    width: 76,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 23,
  },
  eyebrow: {
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 1.5,
  },
  hero: {
    fontSize: 28,
    lineHeight: 35,
    letterSpacing: -0.8,
    fontWeight: "700",
    textAlign: "center",
    marginTop: 12,
  },
  intro: {
    fontSize: 12,
    lineHeight: 20,
    textAlign: "center",
    marginTop: 13,
  },
  promptLabel: {
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 1.2,
    marginTop: 10,
  },
  prompts: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  prompt: {
    width: "48%",
    flexGrow: 1,
    borderRadius: 20,
    borderWidth: 1,
    padding: 15,
    gap: 12,
  },
  promptTitle: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "600",
  },
  conversationLabel: {
    fontSize: 9,
    letterSpacing: 1,
    textAlign: "center",
    paddingVertical: 6,
  },
  userMessage: {
    alignSelf: "flex-end",
    maxWidth: "88%",
    borderRadius: 21,
    borderBottomRightRadius: 6,
    paddingVertical: 13,
    paddingHorizontal: 17,
  },
  coachMessage: {
    alignSelf: "flex-start",
    width: "94%",
    gap: 10,
    paddingVertical: 5,
  },
  coachLabel: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  messageText: {
    fontSize: 14,
    lineHeight: 23,
  },
  thinking: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 14,
    borderRadius: 18,
  },
  error: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderRadius: 18,
    padding: 12,
  },
  composerArea: {
    paddingHorizontal: 18,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    borderWidth: 1,
    borderRadius: 25,
    padding: 7,
    paddingLeft: 7,
  },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 114,
    fontSize: 14,
    lineHeight: 21,
    paddingVertical: 10,
  },
  send: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  followup: {
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  note: {
    fontSize: 9,
    textAlign: "center",
    marginTop: 10,
    lineHeight: 14,
  },
});
