import { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, ActivityIndicator, RefreshControl } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { sparksApi, type SparksStatus } from '@/api';
import { serverMessage } from '@/utils/apiErrors';
import { LightColors as Colors, type Theme, useAppTheme, useThemedStyles } from '@/theme';

const TX_ICON: Record<string, string> = { PURCHASE: '➕', BONUS: '🎁', REFUND: '↩️' };

// Sparks bought on the website are saved as "Bought N sparks (price)". The app sells nothing
// (Google Play Payments policy), so it shows only how many sparks were added.
const txText = (t: { type: string; sparks: number; reason: string }) =>
  t.type === 'PURCHASE' ? `${t.sparks} sparks added` : t.reason;

const formatWhen = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

/**
 * Codo Sparks ⚡: how many questions the student can still ask Codo, and the history.
 * Read-only: the app does not sell sparks (Play Store launch without in-app payment).
 */
export default function SparksScreen() {
  const TH = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const Colors = TH.colors;
  const [s, setS] = useState<SparksStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);

  const load = useCallback(async () => {
    try {
      const d = await sparksApi.get(true);
      if (alive.current) { setS(d); setError(null); }
    } catch (e) {
      if (alive.current) setError(serverMessage(e, 'Could not load your Codo Sparks.'));
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    load().finally(() => { if (alive.current) setLoading(false); });
    return () => { alive.current = false; };
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    if (alive.current) setRefreshing(false);
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.backBtn}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>⚡ Codo Sparks</Text>
        <View style={{ width: 50 }} />
      </View>

      {loading ? (
        <View style={styles.center}><ActivityIndicator color={Colors.primary} /></View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
        >
          <Text style={styles.sub}>Sparks let you ask Codo, your AI coding buddy.</Text>

          {error && (
            <View style={styles.notice}><Text style={styles.noticeText}>{error}</Text></View>
          )}

          <View style={[styles.card, styles.sparkCard]}>
            <Text style={styles.cardLabel}>Your sparks</Text>
            <Text style={styles.bigAmber}>{s ? s.balance : '–'} ⚡</Text>
            <Text style={styles.note}>1 spark = 1 question to Codo</Text>
          </View>

          <View style={[styles.card, styles.freeCard]}>
            <Text style={styles.cardLabel}>Free questions today</Text>
            <Text style={styles.bigViolet}>
              {s ? s.freeLeftToday : '–'}<Text style={styles.bigVioletSmall}> / {s?.dailyFree ?? 0}</Text>
            </Text>
            <Text style={styles.note}>
              {s?.guest
                ? "Guests don't get daily free questions."
                : 'Used first, before your sparks. Refills every night at 12 (India time).'}
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>How it works</Text>
            <Text style={styles.note}>
              Every question to Codo uses a free question first, then 1 spark. Sparks never expire. They can only be used to ask Codo and are separate from your CK coins.
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>🧾 Spark history</Text>
            {!s?.history?.length ? (
              <Text style={styles.note}>No spark activity yet.</Text>
            ) : (
              s.history.map((t) => (
                <View key={t.id} style={styles.txRow}>
                  <Text style={styles.txIcon}>{TX_ICON[t.type] ?? '💬'}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.txReason} numberOfLines={1}>{txText(t)}</Text>
                    <Text style={styles.txDate}>{formatWhen(t.createdAt)}</Text>
                  </View>
                  <Text style={[styles.txAmount, t.sparks > 0 && styles.txPlus]}>
                    {t.sparks > 0 ? `+${t.sparks}` : t.sparks} ⚡
                  </Text>
                </View>
              ))
            )}
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const makeStyles = (t: Theme) => {
  const Colors = t.colors;
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: t.bg('#FFFFFF'),
  },
  backBtn: { color: t.fg('#1E2233'), fontSize: 24, fontWeight: '600', paddingRight: 12, minWidth: 32 },
  headerTitle: { color: t.fg('#1E2233'), fontSize: 18, fontWeight: '800' },
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  sub: { color: t.fg('#3F4659'), fontSize: 14 },
  notice: { borderRadius: 12, borderWidth: 1, padding: 12, backgroundColor: t.bg('rgba(245,158,11,0.1)'), borderColor: t.line('rgba(245,158,11,0.4)') },
  noticeText: { fontSize: 14, fontWeight: '600', lineHeight: 20, color: t.fg('#B45309') },
  card: { backgroundColor: Colors.card2, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: Colors.border },
  sparkCard: { borderColor: t.line('rgba(251,191,36,0.3)') },
  freeCard: { borderColor: t.line('rgba(139,92,246,0.35)') },
  cardLabel: { color: Colors.muted, fontSize: 14, fontWeight: '700' },
  bigAmber: { color: t.fg('#B45309'), fontSize: 40, fontWeight: '900', marginTop: 4 },
  bigViolet: { color: t.fg('#6D28D9'), fontSize: 40, fontWeight: '900', marginTop: 4 },
  bigVioletSmall: { color: t.fg('#6D28D9'), fontSize: 22, fontWeight: '700' },
  note: { color: Colors.muted, fontSize: 13, lineHeight: 19, marginTop: 6 },
  sectionTitle: { color: t.fg('#1E2233'), fontSize: 15, fontWeight: '700', marginBottom: 8 },
  txRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: t.line('rgba(15,23,42,0.072)') },
  txIcon: { fontSize: 18 },
  txReason: { color: t.fg('#1E2233'), fontSize: 14, fontWeight: '600' },
  txDate: { color: Colors.muted, fontSize: 12, marginTop: 2 },
  txAmount: { color: t.fg('#3F4659'), fontSize: 14, fontWeight: '900' },
  txPlus: { color: t.fg('#15803D') },
});
};
