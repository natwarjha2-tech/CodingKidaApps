import { useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, Linking } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSupportContact } from '@/hooks';
import { SupportService } from '@/services';
import { LightColors as Colors, type Theme, useAppTheme, useThemedStyles } from '@/theme';

// Support handlers use the LIVE contact (backend-configurable, cached, fallback)
// — mirror desktop helpOpenWhatsApp / helpOpenEmail.
function openWhatsApp(prefill?: string) {
  const msg = prefill || 'Hi CodingKida Support! I need help with the app.';
  Linking.openURL(`https://wa.me/${SupportService.get().whatsapp}?text=${encodeURIComponent(msg)}`).catch(() => {});
}
function openEmail() {
  const subject = 'Help Request';
  const body = 'Hi CodingKida Support,\n\nI need help with:\n\n[Describe your issue here]\n\nThank you';
  Linking.openURL(`mailto:${SupportService.get().email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`).catch(() => {});
}
// Open the phone dialer with the support number pre-filled (dial-ready). Uses
// the same live support number as WhatsApp; does NOT open WhatsApp.
function openPhone() {
  const number = SupportService.get().whatsapp;
  Linking.openURL(`tel:${number}`).catch(() => {});
}

interface FAQItem { question: string; answer: string }

// Answers follow the app's real rules (coins, XP, downloads...). Keep them in step when a rule changes.
const faqItems: FAQItem[] = [
  // ── Code Editor (most asked) ──
  { question: '⌨️ How does input work in the Code Editor?', answer: 'Input is not typed while the program runs. Give all the input BEFORE you tap Run:\n\n1. Open "Custom Input" (above the output).\n2. Type every value your program reads, in the same order, one value per line. Example: for a program that reads two numbers, type\n   5\n   7\n3. Tap ▶ Run. The program reads the values from the box.\n\nIf your program asks for input and the box is empty, it gets nothing and may show an error or a wrong answer. "Use Sample" fills the box with the sample input of the problem.\n\nOn Submit your own input is not used: your code is checked with the problem\'s test cases (some are hidden).' },
  { question: '▶ What is the difference between Run and Submit?', answer: 'Run: runs your code once with the input in the Custom Input box and shows the output. Nothing is saved and no reward is given.\n\nSubmit: checks your code against every test case of the problem. If all pass, the problem is solved and (the first time) you get coins and XP.' },
  { question: '⏱ What are "Execution Time" and "Memory Used"?', answer: 'They show how long your program took and how much memory it used in that run, measured by the server that runs the code. On Submit they show the slowest test case and the highest memory of that submit (they are never added up). They can change a little on every run, even for the same code.' },
  { question: '❌ Why does my code fail when the output looks right?', answer: 'The output must match exactly: same numbers, words, spaces and new lines. Check for extra spaces, missing new lines, or extra text like "Enter a number:". Also check the hidden test cases: try small, large and edge values.' },
  { question: '💾 Is my code saved?', answer: 'Yes. Your code is saved on this phone for each problem and language while you type, and it comes back when you open the problem again.' },

  // ── Code Arena and coins ──
  { question: '🚀 What is Code Arena?', answer: 'Code Arena is the practice zone: coding challenges you can solve any time (Challenges tab), your own practice problems (My Own tab), and your coding coins and solved problems (Scoreboard tab). Tap a solved problem there to practise it again.' },
  { question: '🪙 How many coins does a coding problem give?', answer: 'Every coding problem you solve for the first time gives coins by difficulty:\n\n🟢 Easy → 4 coins\n🟡 Medium → 8 coins\n🔴 Hard → 16 coins\n\nThis is the same for Code Arena challenges and for coding exercises in lessons. Each problem counts once. Your coins are saved on our server, so they are the same on every phone and on the website.' },
  { question: '🪙 How do I earn coins?', answer: '💻 Coding (Code Arena and lesson coding exercises): first solve of a problem → Easy 4 · Medium 8 · Hard 16 coins.\n\n🧠 Lesson quizzes (by rank, first attempt):\n• Rank #1 → 🥇 Quiz Gold + 10 coins\n• Rank #2 → 🥈 Quiz Silver + 7 coins\n• Rank #3–10 → 🥉 Quiz Bronze + 5 coins\n\n💻 Lesson exercises (by rank, once per lesson):\n• Rank #1 → 🥇 Exercise Gold + 10 coins\n• Rank #2 → 🥈 Exercise Silver + 7 coins\n• Rank #3–10 → 🥉 Exercise Bronze + 5 coins\n\n🔥 Weekly Coding Challenge (once a week):\n• 1st to solve → 15 coins\n• 2nd–3rd to solve → 10 coins\n• Everyone else who solves it → 5 coins\n\n🎁 Refer & Earn: your friend gets 50 coins when they apply your referral code, and you get 50 coins once their first course is added to their account.\n\n💡 Use your coins in CK Mall.' },
  { question: '⭐ Do "My Own" problems give coins?', answer: 'No. Problems you create yourself are only on your phone, so they are for practice and give no coins or rank.' },
  { question: '📜 Where can I see my coins?', answer: 'Tap the 🪙 coin pill at the top of Home, Courses or Profile. "Recent Rewards" lists every coin you earned or used, with where it came from. Tap "Load more" to see older rewards.' },

  // ── Weekly challenge and achievements ──
  { question: '🔥 What is the Weekly Coding Challenge?', answer: 'One coding problem for everyone each week (Monday to Sunday, India time). Solve it once to get coins and 50 XP. The earlier you solve it, the better your rank and the more coins you get. A new challenge starts every Monday.' },
  { question: '🏅 What are achievements?', answer: 'Badges you win: 🥇 Gold, 🥈 Silver or 🥉 Bronze for lesson quizzes and for lesson exercises, and 🔥 Weekly Challenge for the weekly coding challenge (with your rank, the week number and the date you solved it). See them all in My Achievements.' },
  { question: '💻 How do I win Exercise medals?', answer: 'Every lesson with exercises has its own exercise ranking, like the lesson quiz.\n\n1. Try every exercise of the lesson at least once.\n2. Each exercise gets a score from your best try (for coding: the % of test cases you passed). Your lesson score is the average of all its exercises.\n3. You need a lesson score of 60% or more to be ranked.\n\nThe best scores win:\n• Rank #1 → 🥇 Exercise Gold + 10 coins\n• Rank #2 → 🥈 Exercise Silver + 7 coins\n• Rank #3–10 → 🥉 Exercise Bronze + 5 coins\n\nIf scores are equal, the student with fewer tries ranks higher. Coins are paid once per lesson. If another student passes you, your medal can change, but the coins you already earned stay with you. Improve your answers to climb back up. See your medals in My Achievements.' },
  { question: '🏆 How does the leaderboard work?', answer: 'Course leaderboard: students of a course are ranked by their learning score (quiz accuracy, coding exercises passed and lessons watched). Weekly leaderboard: students who solved this week\'s challenge, first solver first. Names show as first name + last initial.' },

  // ── XP and progress ──
  { question: '⚡ What is XP and how do levels work?', answer: 'XP are learning points. You earn them by learning:\n\n🎬 Watch a lesson video to the end → +10 XP\n✅ Answer a quiz question correctly → +5 XP\n🧠 Finish a lesson quiz → +20 XP\n💻 Solve a coding exercise → +30 XP\n🔥 Solve the weekly challenge → +50 XP\n\nEvery 100 XP = 1 level up: Starter → Explorer → Builder → Coder → Pro Coder → Champion → Master → Legend.\nEach thing counts once, so watching the same video again does not add XP.' },
  { question: '📈 How do I track my progress?', answer: 'Open My Report or Student Progress from your Profile. You see your learning score, lessons completed, quiz accuracy, exercises passed and your learning time.' },

  // ── Courses and lessons ──
  { question: '📚 Where can I see my courses?', answer: 'Open your dashboard and tap Enrolled Courses. Your courses and the date your access ends are listed there. If a course is missing, write to us from Help & Support.' },
  { question: '🔒 Why is a lesson locked?', answer: 'Free lessons are open for everyone. The other lessons open when the course is on your account. If you think a course should be on your account, write to us from Help & Support.' },
  { question: '📖 How do I get a full course?', answer: 'Visit www.codingkida.com → Courses, then log in to this app with the same email and the full course opens automatically.' },
  { question: '📥 Can I download lessons for offline use?', answer: 'Yes. Open a lesson and tap Download. You can download up to 3 videos a day, and a download stays on your phone for 30 days.' },
  { question: '🎓 How do I get a certificate?', answer: 'Finish all the lessons of a course, then pass its final test. Your certificate is ready right away, and you can view, download or share it.' },
  { question: '📹 How do live classes work?', answer: 'Open Live Classes to see the classes of your courses. Join when a class starts. You can keep your camera off. Classes may be recorded for the students of that course.' },

  // ── Codo AI ──
  { question: '🤖 What is Codo?', answer: 'Codo is CodingKida\'s AI helper. Ask it about coding or your lesson in the AI tab. It remembers the last few messages of the chat, so you can ask follow-up questions. Tap "New chat" to start fresh. AI answers can be wrong, so check with your lessons too.' },
  { question: '⚡ What are Codo Sparks?', answer: 'Every day you get some free questions for Codo. After them, each question uses 1 spark. Free questions come back every night at 12 (India time). See your sparks and history on the Codo Sparks screen.' },

  // ── Chat safety ──
  { question: '💬 What are the chat rules?', answer: 'Be kind to everyone. Never share your phone number, address, photos or social media, and never ask anyone for theirs. Our team can turn off chat for students who break these rules.' },
  { question: '🚩 How do I report or hide a message?', answer: 'Tap ⋮ next to the message. "Report" sends it to our team with a reason; we review every report within 24 hours. "Hide" hides that student\'s messages only for you; they are not told. You can show them again from Profile → Hidden users.' },

  // ── Account ──
  { question: '🔑 I forgot my password. What do I do?', answer: 'On the login screen tap "Forgot password" and follow the steps. A code is sent to your email.' },
  { question: '👨‍👩‍👧 Why does my parent need to verify?', answer: 'If you are under 18, a parent or guardian confirms your account with a code. Parents can also switch chat off and get weekly progress reports.' },
  { question: '🗑 How do I delete my account?', answer: 'Profile → Delete Account. Your account is deleted after 30 days; sign in again before then to keep it. You can also download a copy of your data first.' },
];

// 3 quick-help cards (mirror desktop) — each opens WhatsApp with a topic prefill.
const QUICK_HELP = [
  { emoji: '📘', title: 'Course Help', sub: 'Enrollment & learning', tint: 'rgba(139,92,246,0.12)', border: 'rgba(139,92,246,0.25)', topic: 'I need help with a course (enrollment / learning).' },
  { emoji: '👤', title: 'Account Help', sub: 'Login & course access', tint: 'rgba(236,72,153,0.12)', border: 'rgba(236,72,153,0.25)', topic: 'I need help with my account / course access.' },
  { emoji: '🔧', title: 'Technical Help', sub: 'App & technical issues', tint: 'rgba(245,158,11,0.12)', border: 'rgba(245,158,11,0.25)', topic: 'I have a technical / app issue.' },
];

export default function HelpSupportScreen() {
  const TH = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);
  const support = useSupportContact(); // live WhatsApp/email

  const toggleFAQ = (index: number) => setExpandedIndex(expandedIndex === index ? null : index);

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.backBtn}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>🛟 Help & Support</Text>
        <View style={{ width: 50 }} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        {/* 24/7 Hero */}
        <View style={styles.hero}>
          <View style={styles.heroLeft}>
            <View style={styles.heroIcon}><Text style={{ fontSize: 18 }}>❤️</Text></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroTitle}>24/7 Help & Support</Text>
              <Text style={styles.heroSub}>We're always here for you — anytime, anywhere</Text>
            </View>
          </View>
          <View style={styles.herePill}>
            <View style={styles.hereDot} />
            <Text style={styles.herePillText}>We're here</Text>
          </View>
        </View>

        {/* Chat with Support Team */}
        <View style={styles.chatCard}>
          <View style={styles.cardHead}>
            <View style={[styles.cardHeadIcon, { backgroundColor: TH.bg('rgba(139,92,246,0.12)') }]}><Text style={{ fontSize: 16 }}>💬</Text></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardHeadTitle}>Chat with Support Team</Text>
              <Text style={styles.cardHeadSub}>Get help from our experts</Text>
            </View>
          </View>
          <Text style={styles.chatDesc}>
            Need help with courses, your account, or technical issues? Our support team is ready to assist you on WhatsApp.
          </Text>
          <TouchableOpacity style={styles.chatBtn} onPress={() => openWhatsApp()} activeOpacity={0.85}>
            <Text style={styles.chatBtnText}>💬 Chat with Us</Text>
          </TouchableOpacity>
          <Text style={styles.chatNumber}>WhatsApp: <Text style={styles.chatNumberVal}>{support.whatsappPretty}</Text></Text>
        </View>

        {/* FAQ */}
        <View style={styles.faqSection}>
          <View style={styles.cardHead}>
            <View style={[styles.cardHeadIcon, { backgroundColor: TH.bg('rgba(251,191,36,0.12)') }]}><Text style={{ fontSize: 16 }}>❓</Text></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardHeadTitle}>Frequently Asked Questions</Text>
              <Text style={styles.cardHeadSub}>Quick answers to common questions</Text>
            </View>
          </View>
          {faqItems.map((item, index) => (
            <TouchableOpacity key={index} style={styles.faqCard} onPress={() => toggleFAQ(index)} activeOpacity={0.7}>
              <View style={styles.faqHeader}>
                <Text style={styles.faqQuestion}>{item.question}</Text>
                <Text style={styles.faqToggle}>{expandedIndex === index ? '⌄' : '›'}</Text>
              </View>
              {expandedIndex === index && (
                <View style={styles.faqAnswerWrap}><Text style={styles.faqAnswer}>{item.answer}</Text></View>
              )}
            </TouchableOpacity>
          ))}
        </View>

        {/* 3 Quick Help cards */}
        <View style={styles.quickRow}>
          {QUICK_HELP.map((q) => (
            <TouchableOpacity key={q.title} style={[styles.quickCard, { borderColor: q.border }]} onPress={() => openWhatsApp(q.topic)} activeOpacity={0.85}>
              <View style={[styles.quickIcon, { backgroundColor: q.tint }]}><Text style={{ fontSize: 15 }}>{q.emoji}</Text></View>
              <Text style={styles.quickTitle}>{q.title}</Text>
              <Text style={styles.quickSub}>{q.sub}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Contact Us */}
        <Text style={styles.contactHeading}>🎧 Contact Us</Text>
        <View style={styles.contactGrid}>
          {/* WhatsApp */}
          <TouchableOpacity style={[styles.contactCard, { borderColor: TH.line('rgba(37,211,102,0.25)') }]} onPress={() => openWhatsApp()} activeOpacity={0.85}>
            <View style={[styles.contactIcon, { backgroundColor: TH.bg('rgba(37,211,102,0.12)') }]}><Text style={{ fontSize: 16 }}>💬</Text></View>
            <Text style={[styles.contactTitle, { color: TH.fg('#25D366') }]}>WhatsApp</Text>
            <Text style={styles.contactMeta}>Chat with our team</Text>
            <Text style={[styles.contactValue, { color: TH.fg('#25D366') }]}>{support.whatsappPretty}</Text>
            <Text style={[styles.contactCta, { color: TH.fg('#25D366') }]}>Open WhatsApp →</Text>
          </TouchableOpacity>

          {/* Email */}
          <TouchableOpacity style={[styles.contactCard, { borderColor: TH.line('rgba(96,165,250,0.25)') }]} onPress={openEmail} activeOpacity={0.85}>
            <View style={[styles.contactIcon, { backgroundColor: TH.bg('rgba(96,165,250,0.12)') }]}><Text style={{ fontSize: 16 }}>✉️</Text></View>
            <Text style={[styles.contactTitle, { color: TH.fg('#2563EB') }]}>Email Support</Text>
            <Text style={styles.contactMeta} numberOfLines={1}>{support.email}</Text>
            <Text style={[styles.contactCta, { color: TH.fg('#2563EB') }]}>Contact Support →</Text>
          </TouchableOpacity>

          {/* Available 24/7 — taps open the phone dialer (dial-ready), not WhatsApp */}
          <TouchableOpacity style={[styles.contactCard, { borderColor: TH.line('rgba(168,85,247,0.25)') }]} onPress={openPhone} activeOpacity={0.85}>
            <View style={[styles.contactIcon, { backgroundColor: TH.bg('rgba(168,85,247,0.12)') }]}><Text style={{ fontSize: 16 }}>🕐</Text></View>
            <Text style={[styles.contactTitle, { color: TH.fg('#A855F7') }]}>Available 24/7</Text>
            <Text style={styles.contactMeta}>Monday – Sunday</Text>
            <Text style={[styles.contactValue, { color: TH.fg('#A855F7') }]}>{support.whatsappPretty}</Text>
            <Text style={[styles.contactCta, { color: TH.fg('#A855F7') }]}>Call now →</Text>
          </TouchableOpacity>
        </View>

        <View style={{ height: 32 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (t: Theme) => {
  const Colors = t.colors;
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: t.bg('#FFFFFF'),
  },
  backBtn: { color: t.fg('#1E2233'), fontSize: 24, fontWeight: '600', paddingRight: 12, minWidth: 32 },
  headerTitle: { color: t.fg('#1E2233'), fontSize: 18, fontWeight: '800' },
  content: { padding: 16 },

  // 24/7 Hero
  hero: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: Colors.card2, borderRadius: 18, padding: 18, marginBottom: 16,
    borderWidth: 1, borderColor: t.line('rgba(236,72,153,0.15)'),
  },
  heroLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  heroIcon: { width: 42, height: 42, borderRadius: 13, backgroundColor: t.bg('rgba(236,72,153,0.12)'), alignItems: 'center', justifyContent: 'center' },
  heroTitle: { color: t.fg('#1E2233'), fontSize: 16, fontWeight: '800' },
  heroSub: { color: Colors.muted, fontSize: 12.5, marginTop: 2 },
  herePill: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: t.bg('rgba(16,185,129,0.1)'), borderWidth: 1, borderColor: t.line('rgba(16,185,129,0.25)'), borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5 },
  hereDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: t.bg('#22c55e') },
  herePillText: { color: t.fg('#15803D'), fontSize: 12, fontWeight: '700' },

  // Card head (shared)
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  cardHeadIcon: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  cardHeadTitle: { color: t.fg('#1E2233'), fontSize: 14.5, fontWeight: '700' },
  cardHeadSub: { color: Colors.muted, fontSize: 12, marginTop: 1 },

  // Chat card
  chatCard: { backgroundColor: Colors.card2, borderRadius: 18, padding: 18, marginBottom: 16, borderWidth: 1, borderColor: t.line('rgba(139,92,246,0.12)') },
  chatDesc: { color: t.fg('#6B7285'), fontSize: 13.5, lineHeight: 20, marginBottom: 14 },
  chatBtn: { backgroundColor: t.bg('rgba(37,211,102,0.15)'), borderWidth: 1, borderColor: t.line('rgba(37,211,102,0.35)'), borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  chatBtnText: { color: t.fg('#25D366'), fontSize: 14, fontWeight: '800' },
  chatNumber: { color: Colors.muted, fontSize: 12.5, textAlign: 'center', marginTop: 10 },
  chatNumberVal: { color: t.fg('#25D366'), fontWeight: '700' },

  // FAQ
  faqSection: { backgroundColor: Colors.card2, borderRadius: 18, padding: 18, marginBottom: 16, borderWidth: 1, borderColor: t.line('rgba(251,191,36,0.12)') },
  faqCard: { backgroundColor: t.bg('rgba(15,23,42,0.036)'), borderRadius: 12, padding: 14, marginBottom: 8, borderWidth: 1, borderColor: Colors.border },
  faqHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  faqQuestion: { color: t.fg('#1E2233'), fontSize: 14, fontWeight: '600', flex: 1, marginRight: 12 },
  faqToggle: { color: Colors.muted, fontSize: 18, fontWeight: '700' },
  faqAnswerWrap: { marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: Colors.border },
  faqAnswer: { color: Colors.muted, fontSize: 13.5, lineHeight: 20 },

  // 3 quick help cards
  quickRow: { flexDirection: 'row', gap: 10, marginBottom: 20 },
  quickCard: { flex: 1, backgroundColor: Colors.card2, borderRadius: 16, padding: 14, alignItems: 'center', borderWidth: 1 },
  quickIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  quickTitle: { color: t.fg('#1E2233'), fontSize: 13, fontWeight: '800', textAlign: 'center' },
  quickSub: { color: Colors.muted, fontSize: 11, textAlign: 'center', marginTop: 3 },

  // Contact Us
  contactHeading: { color: t.fg('#1E2233'), fontSize: 15, fontWeight: '800', marginBottom: 12 },
  contactGrid: { gap: 10 },
  contactCard: { backgroundColor: Colors.card2, borderRadius: 16, padding: 18, alignItems: 'center', borderWidth: 1 },
  contactIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  contactTitle: { fontSize: 15, fontWeight: '800', marginBottom: 4 },
  contactMeta: { color: Colors.muted, fontSize: 12, marginBottom: 4 },
  contactValue: { fontSize: 13.5, fontWeight: '700', marginBottom: 8 },
  contactCta: { fontSize: 12.5, fontWeight: '700' },
});
};
