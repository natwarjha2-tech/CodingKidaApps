/**
 * The ONE card for everything a student earned or did: coins history, Code Arena
 * scoreboard, achievements and My Report.
 *
 *   [ 🥇 ]  Exercise Gold                          [ +8 🪙 ]
 *           EXERCISES · RANK #1
 *   ┌───────────────────────────────────────────────┐
 *   │ 📚  Course      Python Basics                   │
 *   │ 📦  Module      Loops                           │
 *   │ 🎬  Lesson      For Loop                        │
 *   │ 👤  Awarded to  Aman                            │
 *   └───────────────────────────────────────────────┘
 *   📅 Earned on 17 Dec 2026                   ▶ Practise
 *
 * The card data comes from the server (app/lib/activity-card.ts), so the words and the
 * Course › Module › Lesson path are the same on the phone, the website and the desktop.
 * Only the layout lives here: each step / detail is one tidy, labelled row.
 */
import type { ReactNode } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import type { ActivityCardData, ActivityKind } from '@/types';
import { useThemedStyles, useAppTheme, type Theme } from '@/theme';

/** Colours per kind (icon tile, tag) — same palette on every platform. */
const KIND_COLORS: Record<ActivityKind, { avatar: string; avatarBorder: string; tagBg: string; tagText: string }> = {
  exercise: { avatar: '#047857', avatarBorder: '#10b981', tagBg: 'rgba(16,185,129,0.14)', tagText: '#047857' },
  arena:    { avatar: '#9d174d', avatarBorder: '#ec4899', tagBg: 'rgba(236,72,153,0.12)', tagText: '#BE185D' },
  quiz:     { avatar: '#1e40af', avatarBorder: '#3b82f6', tagBg: 'rgba(59,130,246,0.12)', tagText: '#1D4ED8' },
  weekly:   { avatar: '#92400e', avatarBorder: '#f59e0b', tagBg: 'rgba(245,158,11,0.14)', tagText: '#B45309' },
  referral: { avatar: '#5b21b6', avatarBorder: '#8b5cf6', tagBg: 'rgba(139,92,246,0.12)', tagText: '#6D28D9' },
  mall:     { avatar: '#334155', avatarBorder: '#5C6478', tagBg: 'rgba(100,116,139,0.14)', tagText: '#3F4659' },
  reward:   { avatar: '#78350f', avatarBorder: '#fbbf24', tagBg: 'rgba(251,191,36,0.18)', tagText: '#92400E' },
};

/** A name for each step of the path, from its icon (the server sends icon + value only). */
const STEP_NAMES: Record<string, string> = {
  '📚': 'Course', '📦': 'Module', '🎬': 'Lesson',
  '🔥': 'Challenge', '📅': 'Week', '🧩': 'Problem',
  '🏟️': 'Place', '🎯': 'Level',
};
const DETAIL_ICONS: Record<string, string> = {
  'Awarded to': '👤', Instructor: '🧑‍🏫', 'Quiz score': '📝', Score: '📝', Rank: '🏆',
};

export function ActivityCard({ card, when, onPress, footer }: {
  card: ActivityCardData;
  /** Date / time text shown in the footer. */
  when?: string;
  /** Makes the whole card tappable (e.g. practise a solved problem again). */
  onPress?: () => void;
  /** Extra footer content (e.g. a 🏆 Rank button). */
  footer?: ReactNode;
}) {
  const styles = useThemedStyles(makeStyles);
  const theme = useAppTheme();
  const c = KIND_COLORS[card.kind] ?? KIND_COLORS.reward;
  const coins = card.coins > 0 ? `+${card.coins}` : card.coins < 0 ? `−${Math.abs(card.coins)}` : '';
  const rows = [
    ...card.path.map((s) => ({ icon: s.icon, label: STEP_NAMES[s.icon] ?? '', value: s.label })),
    ...(card.details ?? []).map((d) => ({ icon: DETAIL_ICONS[d.label] ?? '✨', label: d.label, value: d.value })),
  ];
  return (
    <TouchableOpacity
      style={styles.card}
      onPress={onPress}
      disabled={!onPress}
      activeOpacity={0.85}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={[card.title, card.tag, coins && `${coins} coins`].filter(Boolean).join(', ')}
    >
      {/* Header: icon tile · title + tag · coins */}
      <View style={styles.head}>
        <View style={[styles.avatar, { backgroundColor: c.avatar, borderColor: c.avatarBorder }]}>
          <Text style={styles.avatarEmoji}>{card.icon}</Text>
        </View>
        <View style={styles.headText}>
          <Text style={styles.title}>{card.title}</Text>
          {!!card.tag && (
            <View style={[styles.tag, { backgroundColor: theme.bg(c.tagBg) }]}>
              <Text style={[styles.tagText, { color: theme.fg(c.tagText) }]}>{card.tag}</Text>
            </View>
          )}
        </View>
        {!!coins && (
          <View style={[styles.coins, card.coins < 0 && styles.coinsSpent]}>
            <Text style={styles.coinsIcon}>🪙</Text>
            <Text style={[styles.coinsText, card.coins < 0 && styles.coinsTextSpent]}>{coins}</Text>
          </View>
        )}
      </View>

      {/* Where it happened + extra details, one labelled row each */}
      {rows.length > 0 && (
        <View style={styles.table}>
          {rows.map((r, i) => (
            <View key={`${i}-${r.label}-${r.value}`} style={[styles.row, i > 0 && styles.rowDivider]}>
              <Text style={styles.rowIcon}>{r.icon}</Text>
              {!!r.label && <Text style={styles.rowLabel}>{r.label}</Text>}
              <Text style={styles.rowValue}>{r.value}</Text>
            </View>
          ))}
        </View>
      )}

      {(!!footer || !!when || !!onPress) && (
        <View style={styles.foot}>
          {!!when && <Text style={styles.when}>📅 {when}</Text>}
          <View style={styles.footRight}>
            {footer}
            {!!onPress && (
              <View style={styles.play}><Text style={styles.playText}>▶ Practise</Text></View>
            )}
          </View>
        </View>
      )}
    </TouchableOpacity>
  );
}

/** "17 Dec 2026, 3:16 PM" — the date/time text used under every card. */
export function activityWhen(iso: string | Date | null | undefined, withTime = true): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const date = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  if (!withTime) return date;
  return `${date}, ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true })}`;
}

const makeStyles = (t: Theme) => StyleSheet.create({
  card: {
    marginTop: 12, marginBottom: 2, padding: 14,
    borderRadius: 20, backgroundColor: t.bg('#FFFFFF'), borderWidth: 1, borderColor: t.line('#E6E8F0'),
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 52, height: 52, borderRadius: 16, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  avatarEmoji: { fontSize: 28 },
  headText: { flex: 1, minWidth: 0, gap: 6 },
  title: { color: t.fg('#1E2233'), fontSize: 16, fontWeight: '900', lineHeight: 21 },
  tag: { alignSelf: 'flex-start', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, maxWidth: '100%' },
  tagText: { fontSize: 11.5, fontWeight: '900', letterSpacing: 0.5 },

  // Coins badge — sits in the header row, lined up with the title
  coins: {
    flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start',
    backgroundColor: '#FBBF24', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6,
    borderBottomWidth: 3, borderBottomColor: '#D99A06',
  },
  coinsSpent: { backgroundColor: '#64748B', borderBottomColor: '#475569' },
  coinsIcon: { fontSize: 14 },
  coinsText: { color: '#3B2300', fontSize: 15, fontWeight: '900' },
  coinsTextSpent: { color: '#FFFFFF' },

  // Labelled rows
  table: {
    marginTop: 12, borderRadius: 14, backgroundColor: t.bg('#F6F7FB'),
    borderWidth: 1, borderColor: t.line('#EDEFF5'), paddingHorizontal: 12,
  },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 8 },
  rowDivider: { borderTopWidth: 1, borderTopColor: t.line('#E8EAF1') },
  rowIcon: { width: 20, fontSize: 14, lineHeight: 20, textAlign: 'center', color: t.fg('#5C6478') },
  rowLabel: { width: 84, color: t.fg('#6B7285'), fontSize: 13, fontWeight: '700', lineHeight: 20 },
  rowValue: { flex: 1, color: t.fg('#1E2233'), fontSize: 14, fontWeight: '800', lineHeight: 20 },

  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 12 },
  when: { flexShrink: 1, color: t.fg('#6B7285'), fontSize: 12.5, fontWeight: '700' },
  footRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  play: { backgroundColor: t.bg('#E8F8EE'), borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5 },
  playText: { color: t.fg('#15803D'), fontSize: 12.5, fontWeight: '900' },
});
