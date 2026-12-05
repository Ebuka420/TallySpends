import BackButton from "../components/BackButton";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { useThemeTokens } from "../src/ThemeExperience";
import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Keyboard,
  Alert,
  Linking,
  LayoutAnimation,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  UIManager,
  View,
} from "react-native";
import type { ScrollViewInstance } from "react-native";
import { careGreeting, helpTopics, supportEmail, supportMailUrl } from "../src/support/care";
import { requestHelpReply } from "../src/support/api";
import { useApi } from "../src/useApi";

// Enable smooth layout animations for Android devices
if (
  Platform.OS === "android" &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

interface FAQItem {
  id: number;
  question: string;
  answer: string;
  category: string;
}

interface ChatMessage {
  id: string;
  sender: "user" | "support";
  text: string;
  time: string;
}

export default function CustomerServiceScreen() {
  const api = useApi();
  const theme = useThemeTokens();
  const styles = useMemo(() => getStyles(theme), [theme]);

  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [showChatModal, setShowChatModal] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const chatScrollRef = useRef<ScrollViewInstance | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "msg-1",
      sender: "support",
      text: careGreeting,
      time: "Just now",
    },
  ]);

  const faqs: FAQItem[] = helpTopics;
  const epoch = useRef(0);
  const [replyError, setReplyError] = useState<string | null>(null);
  const replyLock = useRef(false);
  const emailLock = useRef(false);
  useEffect(() => {
    epoch.current++;
    replyLock.current = false; setIsTyping(false); setReplyError(null);
    setMessages([{ id: "care-greeting", sender: "support", text: careGreeting, time: "Just now" }]);
    setChatInput("");
    return () => { epoch.current++; };
  }, [api.owner]);
  const handleEmailSupport = async () => {
    if (emailLock.current) return;
    emailLock.current = true;
    try { await Linking.openURL(supportMailUrl()); }
    catch { Alert.alert("Email Support", `An email app couldn't be opened. Contact ${supportEmail} from your preferred email app. No email has been sent.`); }
    finally { emailLock.current = false; }
  };
  const toggleAccordion = (id: number) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpandedId(expandedId === id ? null : id);
  };

  const handleOpenChatWithPrompt = (promptText?: string) => {
    setShowChatModal(true);
    if (promptText) {
      handleSendMessage(promptText);
    }
  };

  const handleCloseChat = () => {
    Keyboard.dismiss();
    setShowChatModal(false);
  };

  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || chatInput).trim();
    if (!text || replyLock.current) return;
    replyLock.current = true;
    const started = epoch.current;
    setReplyError(null);

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      sender: "user",
      text,
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };

    setMessages((prev) => [...prev, userMsg]);
    if (!textToSend) setChatInput("");

    setIsTyping(true);

    try {
      const reply = await api.run(request => requestHelpReply(text, request));
      if (started !== epoch.current) return;
      const supportMsg: ChatMessage = {
        id: `supp-${Date.now()}`,
        sender: "support",
        text: reply,
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };

      setMessages((prev) => [...prev, supportMsg]);
    } catch (error) {
      if (started !== epoch.current) return;
      setReplyError(error instanceof Error ? error.message : 'Could not get a reply. Please try again.');
      setChatInput(text);
    } finally {
      if (started === epoch.current) { setIsTyping(false); replyLock.current = false; }
    }
  };

  useEffect(() => {
    if (showChatModal) {
      const timer = setTimeout(() => {
        chatScrollRef.current?.scrollToEnd({ animated: true });
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [messages, showChatModal, isTyping]);

  return (
    <SafeAreaView style={styles.container}>
      {/* HEADER */}
      <View style={styles.header}>
        <BackButton color={theme.textPrimary} />
        <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>
          Customer service
        </Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContainer}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.contactOptions}>
          <TouchableOpacity accessibilityRole="button" onPress={handleEmailSupport} style={styles.contactOption}>
            <Ionicons name="mail-outline" size={22} color={theme.accent} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={{ color: theme.textPrimary, fontWeight: "600", fontSize: 14 }}>Email support</Text>
              <Text style={{ color: theme.textSecondary, fontSize: 12 }}>Account and payment enquiries</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" onPress={() => handleOpenChatWithPrompt()} style={[styles.contactOption, { borderTopWidth: 1, borderColor: theme.border }]}>
            <Ionicons name="chatbubble-outline" size={22} color={theme.accent} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={{ color: theme.textPrimary, fontWeight: "600", fontSize: 14 }}>Ask Smart Coach</Text>
              <Text style={{ color: theme.textSecondary, fontSize: 12 }}>Automated help</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
          </TouchableOpacity>
        </View>

        {/* FAQ ACCORDION LIST */}
        <Text style={[styles.sectionHeading, { marginTop: 18 }]}>Frequently Asked Questions</Text>
        {faqs.map((item) => {
          const isExpanded = expandedId === item.id;
          return (
            <View
              key={item.id}
              style={[styles.faqCard, isExpanded && styles.faqCardExpanded]}
            >
              <TouchableOpacity
                style={styles.faqHeaderTrigger}
                onPress={() => toggleAccordion(item.id)}
                activeOpacity={0.7}
              >
                <Text
                  style={[
                    styles.faqQuestionText,
                    isExpanded && styles.faqQuestionTextActive,
                  ]}
                >
                  {item.question}
                </Text>
                <Ionicons
                  name={isExpanded ? "chevron-up" : "chevron-down"}
                  size={18}
                  color={isExpanded ? theme.accent : theme.textSecondary}
                />
              </TouchableOpacity>

              {isExpanded && (
                <View style={styles.faqAnswerContentBlock}>
                  <View style={styles.dividerLine} />
                  <Text style={styles.faqAnswerText}>{item.answer}</Text>
                  <TouchableOpacity
                    style={styles.faqAskMoreBtn}
                    onPress={() => handleOpenChatWithPrompt(item.question)}
                    activeOpacity={0.7}
                  >
                    <Ionicons name="chatbubbles-outline" size={14} color={theme.accent} />
                    <Text style={[styles.faqAskMoreText, { color: theme.accent }]}>
                      Ask Smart Coach about this
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          );
        })}

        {/* Live Support Trigger Footer Option */}

      </ScrollView>

      {/* LIVE CHAT MODAL */}
      <Modal visible={showChatModal} animationType="slide" presentationStyle="fullScreen"
        statusBarTranslucent navigationBarTranslucent onRequestClose={handleCloseChat}>
        <SafeAreaProvider>
        <SafeAreaView style={styles.chatModalOverlay}>
            {/* Chat Modal Header */}
            <View style={[styles.chatModalHeader, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <BackButton color={theme.textPrimary} onPress={handleCloseChat} />
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}>
                <View style={styles.agentAvatar}>
                  <Ionicons name="headset" size={18} color="#FFFFFF" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.agentName, { color: theme.textPrimary }]}>Smart Coach</Text>
                  <Text style={styles.agentOnlineStatus}>AI assistant · Messages saved to coach history</Text>
                </View>
              </View>
            </View>

          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            style={styles.chatModalContainer}
          >

            <TouchableOpacity onPress={handleEmailSupport} accessibilityRole="button" style={[styles.faqAskMoreBtn, { marginHorizontal: 16 }]}>
              <Ionicons name="mail-outline" size={14} color={theme.accent} />
              <Text style={[styles.faqAskMoreText, { color: theme.accent }]}>Email Support</Text>
            </TouchableOpacity>

            {/* Chat Messages */}
            <ScrollView
              ref={chatScrollRef}
              style={styles.chatMessagesArea}
              contentContainerStyle={{ padding: 16, paddingBottom: 24, gap: 12 }}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              onContentSizeChange={() => chatScrollRef.current?.scrollToEnd({ animated: true })}
              onLayout={() => chatScrollRef.current?.scrollToEnd({ animated: true })}
            >
              {messages.map((m) => {
                const isUser = m.sender === "user";
                return (
                  <View
                    key={m.id}
                    style={[
                      styles.messageBubbleWrapper,
                      isUser ? styles.msgWrapperUser : styles.msgWrapperSupport,
                    ]}
                  >
                    <View
                      style={[
                        styles.messageBubble,
                        isUser
                          ? [styles.userBubble, { backgroundColor: theme.accent }]
                          : [styles.supportBubble, { backgroundColor: theme.surface, borderColor: theme.border }],
                      ]}
                    >
                      <Text
                        style={[
                          styles.messageText,
                          { color: isUser ? "#FFFFFF" : theme.textPrimary },
                        ]}
                      >
                        {m.text}
                      </Text>
                      <Text
                        style={[
                          styles.messageTime,
                          { color: isUser ? "rgba(255,255,255,0.7)" : theme.textSecondary },
                        ]}
                      >
                        {m.time}
                      </Text>
                    </View>
                  </View>
                );
              })}

              {isTyping && (
                <View style={[styles.typingBubble, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <Text style={[styles.typingText, { color: theme.textSecondary }]}>Waiting for Smart Coach...</Text>
                </View>
              )}
            </ScrollView>

            {/* Chat Input Bar */}
            {!!replyError && <Text accessibilityLiveRegion="polite" style={{ color: theme.danger, padding: 16 }}>{replyError} Your question is ready to resend below.</Text>}
            <View style={[styles.chatInputBar, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <TextInput
                accessibilityLabel="Message Smart Coach"
                style={[
                  styles.chatTextInput,
                  {
                    backgroundColor: theme.surfaceSoft,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                  },
                ]}
                value={chatInput}
                onChangeText={setChatInput}
                placeholder="Type your message..."
                placeholderTextColor={theme.textSecondary}
                onSubmitEditing={() => handleSendMessage()}
                maxLength={1000}
              />
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Send message"
                style={[styles.sendBtn, { backgroundColor: theme.accent }]}
                onPress={() => handleSendMessage()}
                disabled={isTyping}
                activeOpacity={0.8}
              >
                <Ionicons name="send" size={16} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
        </SafeAreaView>
        </SafeAreaProvider>
      </Modal>
    </SafeAreaView>
  );
}

const getStyles = (theme: any) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
    scrollContainer: {
      paddingBottom: 40,
      paddingHorizontal: 16,
    },
    header: {
      minHeight: 60,
      paddingVertical: 8,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      backgroundColor: theme.surface,
      borderBottomWidth: 1,
      borderColor: theme.border,
    },
    headerTitle: { flexShrink: 1, textAlign: "center",
      fontSize: 17,
      fontWeight: "700",
    },
    contactOptions: { marginTop: 16, marginBottom: 8, borderRadius: 16, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border },
    contactOption: { flexDirection: "row", alignItems: "center", gap: 14, padding: 16, minHeight: 72 },
    sectionHeading: {
      fontSize: 15,
      fontWeight: "700",
      color: theme.textPrimary,
      marginBottom: 10,
      paddingLeft: 2,
    },
    faqCard: {
      backgroundColor: theme.surface,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: theme.border,
      marginBottom: 10,
      overflow: "hidden",
    },
    faqCardExpanded: {
      borderColor: theme.accent,
    },
    faqHeaderTrigger: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingVertical: 16,
      paddingHorizontal: 16,
    },
    faqQuestionText: {
      fontSize: 13.5,
      fontWeight: "600",
      color: theme.textPrimary,
      flex: 1,
      paddingRight: 12,
      lineHeight: 19,
    },
    faqQuestionTextActive: {
      color: theme.accent,
      fontWeight: "700",
    },
    faqAnswerContentBlock: {
      paddingHorizontal: 16,
      paddingBottom: 16,
    },
    dividerLine: {
      height: 1,
      backgroundColor: theme.border,
      marginBottom: 12,
    },
    faqAnswerText: {
      fontSize: 12.5,
      color: theme.textSecondary,
      lineHeight: 19,
    },
    faqAskMoreBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      marginTop: 10,
    },
    faqAskMoreText: {
      fontSize: 11.5,
      fontWeight: "700",
    },
    chatModalOverlay: {
      flex: 1,
      backgroundColor: theme.background,
    },
    chatModalContainer: {
      flex: 1,
    },
    chatModalHeader: {
      minHeight: 64,
      flexShrink: 0,
      paddingVertical: 10,
      gap: 8,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      borderBottomWidth: 1,
    },
    agentAvatar: {
      flexShrink: 0,
      width: 36,
      height: 36,
      borderRadius: 12,
      backgroundColor: theme.accent,
      alignItems: "center",
      justifyContent: "center",
    },
    agentName: {
      fontSize: 15,
      fontWeight: "800",
    },
    agentOnlineStatus: {
      fontSize: 10.5,
      fontWeight: "600",
      color: "#22C55E",
      marginTop: 1,
    },
    chatMessagesArea: {
      flex: 1,
    },
    messageBubbleWrapper: {
      flexDirection: "row",
      width: "100%",
    },
    msgWrapperUser: {
      justifyContent: "flex-end",
    },
    msgWrapperSupport: {
      justifyContent: "flex-start",
    },
    messageBubble: {
      maxWidth: "80%",
      padding: 12,
      borderRadius: 16,
    },
    userBubble: {
      borderBottomRightRadius: 4,
    },
    supportBubble: {
      borderWidth: 1,
      borderBottomLeftRadius: 4,
    },
    messageText: {
      fontSize: 13,
      lineHeight: 19,
    },
    messageTime: {
      fontSize: 9.5,
      marginTop: 4,
      alignSelf: "flex-end",
    },
    typingBubble: {
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 12,
      borderWidth: 1,
      alignSelf: "flex-start",
    },
    typingText: {
      fontSize: 11,
      fontStyle: "italic",
    },
    chatInputBar: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderTopWidth: 1,
      gap: 8,
    },
    chatTextInput: {
      flex: 1,
      height: 44,
      borderRadius: 22,
      borderWidth: 1,
      paddingHorizontal: 16,
      fontSize: 13.5,
    },
    sendBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: "center",
      justifyContent: "center",
    },
  });


