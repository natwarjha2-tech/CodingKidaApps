import { View, Text, StyleSheet } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { studentApi } from '@/api';
import { LightColors as Colors, type Theme, useThemedStyles } from '@/theme';

const fmt = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * "Current plan" card: same facts and wording as the website's Subscription
 * page. Shows nothing while loading or if the request fails, so the screen it
 * sits on never breaks because of it.
 */
export function MyPlanCard() {
  const styles = useThemedStyles(makeStyles);
  const { data: s } = useQuery({
    queryKey: ['my-subscription'],
    queryFn: studentApi.getSubscription,
    staleTime: 1000 * 60 * 5,
  });
  if (!s) return null;

  const active = s.status === 'active';
  const now = Date.now();

  return (
    <View style={styles.wrap}>
      <View style={[styles.card, active ? styles.cardActive : styles.cardInactive]}>
        {/* No payment dates or "plan" wording: the app sells nothing (Google Play Payments policy). */}
        <Text style={styles.kicker}>MY ACCESS</Text>
        <Text style={styles.title}>{active ? '✅ Active' : 'No active courses'}</Text>
        <Text style={styles.meta}>
          {s.coursesEnrolled} course{s.coursesEnrolled === 1 ? '' : 's'}
          {s.memberSince ? ` · member since ${fmt(s.memberSince)}` : ''}
        </Text>
      </View>

      {s.enrolledCourses.length > 0 && (
        <View style={styles.list}>
          <Text style={styles.listTitle}>My courses</Text>
          {s.enrolledCourses.map((e) => {
            const expired = !!e.accessEndsAt && new Date(e.accessEndsAt).getTime() <= now;
            return (
              <View key={e.courseId} style={styles.row}>
                <Text style={styles.rowTitle} numberOfLines={1}>{e.title}</Text>
                <Text style={[styles.rowStatus, expired ? styles.ended : styles.ok]}>
                  {expired
                    ? `Ended ${fmt(e.accessEndsAt!)}`
                    : e.accessEndsAt ? `Active until ${fmt(e.accessEndsAt)}` : 'Active (no end date)'}
                </Text>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const makeStyles = (t: Theme) => {
  const Colors = t.colors;
  return StyleSheet.create({
  wrap: { marginBottom: 16, gap: 12 },
  card: { borderRadius: 16, borderWidth: 1, padding: 16 },
  cardActive: { backgroundColor: t.bg('rgba(16,185,129,0.08)'), borderColor: t.line('rgba(52,211,153,0.35)') },
  cardInactive: { backgroundColor: t.bg('rgba(245,158,11,0.08)'), borderColor: t.line('rgba(245,158,11,0.4)') },
  kicker: { color: Colors.muted, fontSize: 12, fontWeight: '800', letterSpacing: 1 },
  title: { color: t.fg('#1E2233'), fontSize: 22, fontWeight: '800', marginTop: 4 },
  meta: { color: t.fg('#3F4659'), fontSize: 14, lineHeight: 20, marginTop: 6 },
  list: { backgroundColor: Colors.card2, borderRadius: 16, borderWidth: 1, borderColor: Colors.border, padding: 16 },
  listTitle: { color: t.fg('#1E2233'), fontSize: 15, fontWeight: '700', marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingVertical: 8, borderTopWidth: 1, borderTopColor: t.line('rgba(15,23,42,0.072)') },
  rowTitle: { flex: 1, color: t.fg('#1E2233'), fontSize: 14, fontWeight: '700' },
  rowStatus: { fontSize: 13, fontWeight: '700' },
  ok: { color: t.fg('#15803D') },
  ended: { color: t.fg('#fda4af') },
});
};
