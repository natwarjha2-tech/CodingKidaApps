import { useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, Linking, Image } from 'react-native';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { useCourses, useSupportContact } from '@/hooks';
import { apiClient } from '@/api';
import { LightColors as Colors, type Theme, useThemedStyles } from '@/theme';
import { LegalAgreeModal, type LegalDoc } from '@/components/common/LegalAgreeModal';

// Format a large count for display (e.g. 12345 → "12.3K+") — mirrors desktop _aboutFmtCount
function formatCount(n: number): string {
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'K+';
  return String(n) + '+';
}

// The version of the installed app ("version" in app.json, fixed into each build). It changes only
// when a new build is installed (a Play Store update), never by a code push alone.
const appVersion = Constants.expoConfig?.version ?? null;

export default function AboutUsScreen() {
  const styles = useThemedStyles(makeStyles);
  const support = useSupportContact(); // live support email (backend-configurable)
  // Terms / Privacy open inside the app (menu-free pages), never the full website.
  const [legalDoc, setLegalDoc] = useState<LegalDoc | null>(null);

  const contactSupport = () => {
    const subject = 'Help Request';
    const body = 'Hi CodingKida Support,\n\nI need help with:\n\n[Describe your issue here]\n\nThank you';
    Linking.openURL(`mailto:${support.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`).catch(() => {});
  };

  // Dynamic stats (never fabricated — fall back to "—")
  const { data: coursesData } = useCourses('All', '');
  const courses = coursesData?.courses ?? [];

  const { data: ratingData } = useQuery({
    queryKey: ['app-ratings'],
    queryFn: () =>
      apiClient
        .get<{ success: boolean; avgRating: number; totalReviews: number }>(
          '/api/feedback/lesson?lessonId=app_rating'
        )
        .then((r) => r.data),
    staleTime: 1000 * 60 * 5,
  });

  // Real number of students (each student counted once), same as the website home page.
  const { data: statsData } = useQuery({
    queryKey: ['public-stats'],
    queryFn: () =>
      apiClient.get<{ success: boolean; students: number }>('/api/public/stats').then((r) => r.data),
    staleTime: 1000 * 60 * 5,
  });

  const coursesStat = courses.length > 0 ? `${courses.length}+` : '—';
  const studentsStat = typeof statsData?.students === 'number' ? formatCount(statsData.students) : '—';
  const avgRating = ratingData?.avgRating ?? 0;
  const totalReviews = ratingData?.totalReviews ?? 0;
  const ratingStat = avgRating > 0 ? Number(avgRating).toFixed(1) : '—';
  const ratingSub = avgRating > 0
    ? `Based on ${totalReviews} review${totalReviews === 1 ? '' : 's'}`
    : 'No ratings yet';

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.backBtn}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>💜 About Us</Text>
        <View style={{ width: 50 }} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        {/* App Info Card: logo, name, what the app offers, and the installed app version */}
        <View style={styles.appCard}>
          <View style={[styles.glow, styles.glowA]} />
          <View style={[styles.glow, styles.glowB]} />
          <View style={styles.logoRing}>
            <Image source={require('../assets/icon.png')} style={styles.logo} resizeMode="contain" accessibilityLabel="CodingKida logo" />
          </View>
          <Text style={styles.appName}>CodingKida</Text>
          <Text style={styles.appTagline}>Learn to Code, Build the Future</Text>
          <View style={styles.featureRow}>
            <Text style={styles.featureChip}>🎬 Video lessons</Text>
            <Text style={styles.featureChip}>💻 Code Arena</Text>
            <Text style={styles.featureChip}>🤖 Codo AI</Text>
          </View>
          {!!appVersion && (
            <View style={styles.versionPill}>
              <Text style={styles.versionText}>App Version {appVersion}</Text>
            </View>
          )}
        </View>

        {/* Dynamic Stats (courses / students / rating) — mirrors desktop */}
        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>{coursesStat}</Text>
            <Text style={styles.statLabel}>Courses</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>{studentsStat}</Text>
            <Text style={styles.statLabel}>Students</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>{ratingStat}</Text>
            <Text style={styles.statLabel}>Rating</Text>
            <Text style={styles.statSub}>{ratingSub}</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={[styles.statValue, styles.statValueSupport]}>🎧 24/7</Text>
            <Text style={styles.statLabel}>Support</Text>
            <Text style={styles.statSub}>We're here to help you anytime</Text>
          </View>
        </View>

        {/* About App */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>📱 About App</Text>
          <Text style={styles.sectionText}>
            CodingKida is an educational platform designed to make coding accessible and fun for young learners. Our mission is to empower the next generation of developers with quality programming education.
          </Text>
          <Text style={styles.sectionText}>
            Features include interactive video lessons, hands-on coding exercises, quizzes, AI mentoring, achievement system, weekly streaks, and much more.
          </Text>
        </View>

        {/* No "Visit Website" link: the website sells courses (Play Payments policy, section 4). */}

        {/* Legal: the one place for Terms and Privacy (also agreed to at sign-up) */}
        <Text style={styles.linksTitle}>Legal</Text>

        <TouchableOpacity style={styles.linkItem} onPress={() => setLegalDoc('terms')}>
          <Text style={styles.linkEmoji}>📄</Text>
          <Text style={styles.linkText}>Terms & Conditions</Text>
          <Text style={styles.linkArrow}>›</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.linkItem} onPress={() => setLegalDoc('privacy')}>
          <Text style={styles.linkEmoji}>🔒</Text>
          <Text style={styles.linkText}>Privacy Policy</Text>
          <Text style={styles.linkArrow}>›</Text>
        </TouchableOpacity>

        {/* Contact support — live email (backend-configurable), mirrors desktop */}
        <TouchableOpacity style={styles.linkItem} onPress={contactSupport}>
          <Text style={styles.linkEmoji}>📧</Text>
          <Text style={styles.linkText} numberOfLines={1}>Contact: {support.email}</Text>
          <Text style={styles.linkArrow}>›</Text>
        </TouchableOpacity>

        {/* Footer */}
        <View style={styles.footer}>
          <Text style={styles.footerText}>Made with ❤️ in India</Text>
          <Text style={styles.footerCopyright}>© 2024-2026 CodingKida. All rights reserved.</Text>
        </View>

        <View style={{ height: 32 }} />
      </ScrollView>

      <LegalAgreeModal
        visible={!!legalDoc}
        initial={legalDoc ?? 'terms'}
        onClose={() => setLegalDoc(null)}
      />
    </SafeAreaView>
  );
}

const makeStyles = (t: Theme) => {
  const Colors = t.colors;
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: t.bg('#FFFFFF'),
  },
  backBtn: { color: t.fg('#1E2233'), fontSize: 24, fontWeight: '600', paddingRight: 12, minWidth: 32 },
  headerTitle: { color: t.fg('#1E2233'), fontSize: 18, fontWeight: '800' },
  content: { padding: 16 },
  appCard: {
    backgroundColor: t.bg('rgba(108,71,255,0.14)'), borderRadius: 24, paddingVertical: 28, paddingHorizontal: 20,
    alignItems: 'center', marginBottom: 20, overflow: 'hidden',
    borderWidth: 1, borderColor: t.line('rgba(167,139,250,0.35)'),
  },
  // Soft decorative circles behind the logo (no image or gradient library needed).
  glow: { position: 'absolute', borderRadius: 999 },
  glowA: { width: 220, height: 220, top: -110, right: -60, backgroundColor: t.bg('rgba(167,139,250,0.18)') },
  glowB: { width: 160, height: 160, bottom: -80, left: -50, backgroundColor: t.bg('rgba(236,72,153,0.12)') },
  logoRing: {
    width: 96, height: 96, borderRadius: 48, backgroundColor: t.bg('#fff'), alignItems: 'center', justifyContent: 'center',
    borderWidth: 3, borderColor: t.line('rgba(167,139,250,0.7)'), marginBottom: 14,
    shadowColor: '#7c3aed', shadowOpacity: 0.45, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 8,
  },
  logo: { width: 80, height: 80, borderRadius: 40 },
  appName: { fontSize: 26, fontWeight: '900', color: t.fg('#1E2233'), letterSpacing: 0.3, marginBottom: 4 },
  appTagline: { fontSize: 14, color: t.fg('#6D28D9'), fontWeight: '600', marginBottom: 14, textAlign: 'center' },
  featureRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, marginBottom: 14 },
  featureChip: {
    color: t.fg('#5B21B6'), fontSize: 12.5, fontWeight: '700', backgroundColor: t.bg('rgba(122,59,255,0.10)'),
    borderRadius: 12, paddingHorizontal: 10, paddingVertical: 5, overflow: 'hidden',
  },
  versionPill: {
    backgroundColor: t.bg('rgba(122,59,255,0.10)'), borderWidth: 1, borderColor: t.line('rgba(167,139,250,0.4)'),
    borderRadius: 20, paddingHorizontal: 12, paddingVertical: 5,
  },
  versionText: { fontSize: 13, color: t.fg('#5B21B6'), fontWeight: '700' },

  // Dynamic stats row (2×2 grid — wraps cleanly on all screen sizes)
  statsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 20 },
  statCard: {
    width: '47%', flexGrow: 1, backgroundColor: Colors.card2, borderRadius: 14, padding: 14,
    alignItems: 'center', borderWidth: 1, borderColor: Colors.border,
  },
  statValue: { color: Colors.primary, fontSize: 20, fontWeight: '800', marginBottom: 2 },
  statValueSupport: { color: t.fg('#0E7490') },
  statLabel: { color: t.fg('#1E2233'), fontSize: 13, fontWeight: '600' },
  statSub: { color: Colors.muted, fontSize: 11, marginTop: 3, textAlign: 'center' },
  sectionCard: {
    backgroundColor: Colors.card2, borderRadius: 16, padding: 18,
    marginBottom: 20, borderWidth: 1, borderColor: Colors.border,
  },
  sectionTitle: { color: t.fg('#1E2233'), fontSize: 15, fontWeight: '700', marginBottom: 10 },
  sectionText: { color: Colors.muted, fontSize: 14, lineHeight: 21, marginBottom: 8 },
  linksTitle: { color: t.fg('#1E2233'), fontSize: 15, fontWeight: '700', marginBottom: 12 },
  linkItem: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: Colors.card2, borderRadius: 14, padding: 16,
    marginBottom: 8, borderWidth: 1, borderColor: Colors.border,
  },
  linkEmoji: { fontSize: 18 },
  linkText: { flex: 1, color: t.fg('#1E2233'), fontSize: 15, fontWeight: '600' },
  linkArrow: { color: Colors.muted, fontSize: 20 },
  footer: { alignItems: 'center', marginTop: 24, padding: 16 },
  footerText: { color: Colors.muted, fontSize: 14, marginBottom: 4 },
  footerCopyright: { color: t.fg('rgba(30,34,51,0.3)'), fontSize: 12 },
});
};
