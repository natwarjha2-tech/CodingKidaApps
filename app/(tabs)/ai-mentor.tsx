import { useState, useRef, useCallback } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  FlatList, StyleSheet, KeyboardAvoidingView, Platform,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { aiMentorApi, sparksApi, type AiSource, type SparksStatus } from '@/api';
import { Colors, Spacing, Typography, FontWeight, Radius } from '@/theme';
import { CodoAnswerCard } from '@/components/lesson/CodoHelp';
import { codoErrorText } from '@/utils/apiErrors';
import { sparksExhaustedText } from '@/utils/accessMessages';
import { PdfViewer } from '@/components/lesson/PdfViewer';
import { usePlaybackActive } from '@/hooks';

// Codo remembers the chat: the last few messages go with each question (same limit as
// the website and the server), so a short follow-up like "yes" continues the topic.
const HISTORY_TURNS = 8;

// Same starter questions as the website's Codo page.
const QUICK_QUESTIONS = [
  'What is a for loop?',
  'How does recursion work?',
  'What is an array?',
  'Explain OOP in simple words',
  'What is Big-O notation?',
  "What's the difference between Python and Java?",
];

const GREETING: Message = {
  id: '0', role: 'ai', text: "Hi, I'm Codo 🤖 — CodingKida's AI assistant. Ask me anything about coding!",
};

interface Message {
  id: string;
  role: 'user' | 'ai';
  text: string;
  // AI-answer extras so the Codo card can show sources + play voice (mirrors
  // desktop sendAI). `thinking` marks the transient placeholder bubble.
  source?: string;
  sources?: AiSource[];
  audio?: string | null;
  thinking?: boolean;
  // Codo Sparks: this reply is the "out of sparks" message (no voice, not kept in the chat memory).
  sparksExhausted?: boolean;
  // This reply is an error message (not a real answer): kept out of the chat memory.
  failed?: boolean;
}

export default function AiMentorScreen() {
  const [messages, setMessages] = useState<Message[]>([GREETING]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const listRef = useRef<FlatList>(null);
  // In-app PDF viewer for source documents (so taps stay inside the app).
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const openPdf = (url: string) => setPdfUrl(url);
  // Codo's voice stops as soon as the student leaves this tab.
  usePlaybackActive();

  // Codo Sparks: the counter in the header. Refreshed whenever this tab opens
  // (e.g. after buying sparks); a failure just leaves the old number.
  const [sparks, setSparks] = useState<SparksStatus | null>(null);
  useFocusEffect(useCallback(() => {
    sparksApi.get().then(setSparks).catch(() => {});
  }, []));

  // Scroll so a given message's TOP is visible (used for the AI answer so the
  // user reads it from the start, not auto-scrolled past the top).
  const scrollToMsgTop = (index: number) => {
    if (index < 0) return;
    requestAnimationFrame(() => {
      try {
        listRef.current?.scrollToIndex({ index, viewPosition: 0, animated: true });
      } catch {
        // ignore — onScrollToIndexFailed handles out-of-range
      }
    });
  };

  // Only the greeting is shown: a fresh chat (starter questions visible, no "New chat" needed).
  const isFreshChat = messages.length === 1;

  // "New chat": Codo forgets this conversation. Not while an answer is on its way.
  const newChat = () => {
    if (loading) return;
    setMessages([GREETING]);
    setInput('');
  };

  // `question` is given by a starter-question tap; otherwise the typed text is sent.
  const send = async (question?: string) => {
    const text = (question ?? input).trim();
    if (!text || loading) return;
    // Chat memory for Codo: recent real messages only (no greeting, placeholder, errors or
    // "out of sparks" notices).
    const history = messages
      .filter((m) => m.id !== GREETING.id && !m.thinking && !m.failed && !m.sparksExhausted)
      .slice(-HISTORY_TURNS)
      .map((m) => ({ role: m.role === 'user' ? 'user' as const : 'codo' as const, text: m.text }));
    setInput('');
    const userMsg: Message = { id: Date.now().toString(), role: 'user', text };
    const thinkingMsg: Message = { id: 'thinking', role: 'ai', text: 'Codo is thinking…', thinking: true };
    setMessages((prev) => [...prev, userMsg, thinkingMsg]);
    setLoading(true);
    // 1a + 1b: show the user's full message immediately — scroll to the end right
    // after it's added, without waiting for the AI response.
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 60);

    // Pre-assign the answer message its final id so we can locate it reliably
    // (no text-matching guesswork) to scroll its top into view (1c).
    const answerId = `ai-${Date.now()}`;
    const finish = (patch: Partial<Message>) => {
      let answerIndex = -1;
      setMessages((prev) => {
        const next = prev.map((m) =>
          m.id === 'thinking' ? { ...m, id: answerId, thinking: false, ...patch } : m
        );
        answerIndex = next.findIndex((m) => m.id === answerId);
        return next;
      });
      // 1c: bring the AI answer's TOP into view (read from the start).
      scrollToMsgTop(answerIndex);
    };

    try {
      const res = await aiMentorApi.ask(text, undefined, 'general', history);
      if (res.sparks) setSparks(res.sparks);
      finish({
        // Out of sparks: the app shows its own wording (the server's text points to the website).
        text: res.sparksExhausted
          ? sparksExhaustedText(res.code, res.sparks?.dailyFree)
          : res.answer ?? 'No response.',
        source: res.source,
        sources: res.sources,
        sparksExhausted: !!res.sparksExhausted,
      });
    } catch (e) {
      // Same wording as the website: Codo's own message (busy / slow / technical
      // problem), or "no connection" when the server could not be reached.
      // A failed answer is not charged; the server sends the wallet back.
      const wallet = (e as { data?: { sparks?: SparksStatus } })?.data?.sparks;
      if (wallet) setSparks(wallet);
      finish({ text: codoErrorText(e), failed: true });
    } finally {
      setLoading(false);
    }
  };

  return (
    // The tab bar already keeps clear of the phone's bottom bar, so only the top edge needs a safe area.
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.titleRow}>
        <Text style={styles.title} numberOfLines={1}>🤖 Codo — AI Mentor</Text>
        <View style={styles.titleActions}>
          {sparks && (
            <TouchableOpacity style={styles.sparksPill} onPress={() => router.push('/sparks' as any)}>
              <Text style={styles.sparksPillText} numberOfLines={1}>🎁 {sparks.freeLeftToday} free · ⚡ {sparks.balance}</Text>
            </TouchableOpacity>
          )}
          {!isFreshChat && (
            <TouchableOpacity style={[styles.newChatBtn, loading && styles.sendBtnDisabled]} onPress={newChat} disabled={loading}>
              <Text style={styles.newChatText}>✨ New chat</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
      {/* Android already resizes the screen for the keyboard (app.json softwareKeyboardLayoutMode
          "resize") and the tab bar hides while typing, so moving the view again there pushed the
          input box under the tab bar. Only iOS needs the keyboard padding. */}
      <KeyboardAvoidingView
        enabled={Platform.OS === 'ios'}
        behavior="padding"
        style={{ flex: 1 }}
        keyboardVerticalOffset={90}
      >
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={styles.messages}
          showsVerticalScrollIndicator={false}
          ListFooterComponent={isFreshChat ? (
            <View style={styles.quickWrap}>
              {QUICK_QUESTIONS.map((q) => (
                <TouchableOpacity key={q} style={styles.quickChip} onPress={() => send(q)} disabled={loading}>
                  <Text style={styles.quickText}>→ {q}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
          onScrollToIndexFailed={(info) => {
            // Item not measured yet — wait a tick, then retry (best-effort).
            setTimeout(() => {
              try {
                listRef.current?.scrollToIndex({ index: info.index, viewPosition: 0, animated: true });
              } catch {
                listRef.current?.scrollToEnd({ animated: true });
              }
            }, 120);
          }}
          renderItem={({ item }) => {
            // Finished Codo answer → rich card (markdown, sources, voice).
            if (item.role === 'ai' && !item.thinking) {
              return (
                <View style={styles.aiCardWrap}>
                  <CodoAnswerCard
                    text={item.text}
                    source={item.source}
                    sources={item.sources}
                    audio={item.audio}
                    autoPlay={!item.sparksExhausted /* like the website: no voice for the "out of sparks" notice */}
                    onOpenPdf={openPdf}
                  />
                </View>
              );
            }
            // User message or the transient "Codo is thinking…" placeholder.
            return (
              <View style={[styles.bubble, item.role === 'user' ? styles.userBubble : styles.aiBubble]}>
                <Text style={styles.bubbleLabel}>{item.role === 'user' ? 'You' : '🤖 Codo'}</Text>
                <Text style={styles.bubbleText}>{item.text}</Text>
              </View>
            );
          }}
        />
        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            placeholder="Ask a coding question..."
            placeholderTextColor={Colors.muted}
            value={input}
            onChangeText={setInput}
            multiline
            onSubmitEditing={() => send()}
          />
          <TouchableOpacity style={[styles.sendBtn, loading && styles.sendBtnDisabled]} onPress={() => send()} disabled={loading}>
            <Text style={styles.sendText}>Send</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      {/* In-app PDF viewer for Codo's source documents (stays inside the app). */}
      <PdfViewer
        visible={!!pdfUrl}
        pdfUrl={pdfUrl ?? ''}
        onClose={() => setPdfUrl(null)}
      />
    </SafeAreaView>
  );
}

// Dark theme to match the desktop Codo chat (and the rest of the app). The
// previous light palette made some text invisible against the Codo card.
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  // Title and buttons wrap onto two lines on a narrow phone instead of squeezing each other.
  titleRow: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between',
    gap: Spacing.sm, paddingHorizontal: Spacing.xl, paddingTop: Spacing.lg, paddingBottom: Spacing.md,
  },
  title: { flexShrink: 1, color: Colors.white, fontSize: Typography.xl, fontWeight: FontWeight.extrabold },
  titleActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginLeft: 'auto' },
  sparksPill: {
    backgroundColor: 'rgba(251,191,36,0.12)', borderWidth: 1, borderColor: 'rgba(251,191,36,0.4)',
    borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: 6,
  },
  sparksPillText: { color: '#fcd34d', fontSize: Typography.xs, fontWeight: FontWeight.bold },
  newChatBtn: {
    backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: Colors.border,
    borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: 6,
  },
  newChatText: { color: Colors.text, fontSize: Typography.xs, fontWeight: FontWeight.bold },
  quickWrap: { gap: Spacing.sm, marginTop: Spacing.lg },
  quickChip: {
    backgroundColor: 'rgba(108,71,255,0.12)', borderWidth: 1, borderColor: 'rgba(108,71,255,0.35)',
    borderRadius: Radius.md, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md,
  },
  quickText: { color: Colors.text, fontSize: Typography.sm, fontWeight: FontWeight.medium },
  messages: { padding: Spacing.xl, gap: Spacing.md, paddingBottom: Spacing.xxxl },
  aiCardWrap: { maxWidth: '92%', alignSelf: 'flex-start' },
  bubble: { maxWidth: '85%', borderRadius: Radius.md, padding: Spacing.md, borderWidth: 1 },
  userBubble: { alignSelf: 'flex-end', backgroundColor: 'rgba(108,71,255,0.18)', borderColor: Colors.primary },
  aiBubble: { alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.04)', borderColor: Colors.border },
  bubbleLabel: { color: Colors.muted, fontSize: Typography.xs, fontWeight: FontWeight.bold, marginBottom: 4 },
  bubbleText: { color: Colors.text, fontSize: Typography.sm, lineHeight: 20 },
  inputRow: {
    flexDirection: 'row', gap: Spacing.sm,
    padding: Spacing.lg, borderTopWidth: 1, borderTopColor: Colors.border,
    backgroundColor: Colors.bg,
  },
  input: {
    flex: 1, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: Colors.border,
    borderRadius: Radius.md, padding: Spacing.md, color: Colors.white,
    fontSize: Typography.sm, minHeight: 44, maxHeight: 140, textAlignVertical: 'top',
  },
  sendBtn: {
    backgroundColor: Colors.primary, borderRadius: Radius.md,
    paddingHorizontal: Spacing.lg, justifyContent: 'center',
  },
  sendBtnDisabled: { opacity: 0.5 },
  sendText: { color: Colors.white, fontWeight: FontWeight.bold, fontSize: Typography.sm },
});
