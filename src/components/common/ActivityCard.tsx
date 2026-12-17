/**
 * Model D "game sticker" card — the ONE look for everything a student earned or did:
 * coins history, Code Arena scoreboard, achievements and My Report.
 *
 *   [ big emoji ]  Title                         ( +8 🪙 sticker )
 *                  EXERCISE · MEDIUM
 *   📚 Python Basics › 📦 Loops › 🎬 For Loop
 *   Awarded to: Aman   (details, e.g. achievements)
 *   (footer)                                           17 Dec · 3:16 PM
 *
 * The card data comes from the server (app/lib/activity-card.ts), so the words and the
 * Course › Module › Lesson path are the same on the phone, the website and the desktop.
 */
import type { ReactNode } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import type { ActivityCardData, ActivityKind } from '@/types';
import { Colors } from '@/theme';

/** Colours per kind (avatar, tag) — same palette on every platform. */
const KIND_COLORS: Record<ActivityKind, { avatar: string; avatarBorder: string; tagBg: string; tagText: string }> = {
  exercise: { avatar: '#047857', avatarBorder: '#10b981', tagBg: 'rgba(16,185,129,0.2)', tagText: '#6ee7b7' },
  arena:    { avatar: '#9d174d', avatarBorder: '#ec4899', tagBg: 'rgba(236,72,153,0.2)', tagText: '#f9a8d4' },
  quiz:     { avatar: '#1e40af', avatarBorder: '#3b82f6', tagBg: 'rgba(59,130,246,0.2)', tagText: '#93c5fd' },
  weekly:   { avatar: '#92400e', avatarBorder: '#f59e0b', tagBg: 'rgba(245,158,11,0.2)', tagText: '#fcd34d' },
  referral: { avatar: '#5b21b6', avatarBorder: '#8b5cf6', tagBg: 'rgba(139,92,246,0.2)', tagText: '#c4b5fd' },
  mall:     { avatar: '#334155', avatarBorder: '#64748b', tagBg: 'rgba(100,116,139,0.25)', tagText: '#cbd5e1' },
  reward:   { avatar: '#78350f', avatarBorder: '#fbbf24', tagBg: 'rgba(251,191,36,0.18)', tagText: '#fde68a' },
};

export function ActivityCard({ card, when, onPress, footer }: {
  card: ActivityCardData;
  /** Date / time text shown bottom-right. */
  when?: string;
  /** Makes the whole card tappable (e.g. practise a solved problem again). */
  onPress?: () => void;
  /** Extra bottom-left content (e.g. a 🏆 Rank button). */
  footer?: ReactNode;
}) {
  const c = KIND_COLORS[card.kind] ?? KIND_COLORS.reward;
  const sticker = card.coins > 0 ? `+${card.coins} 🪙` : card.coins < 0 ? `−${Math.abs(card.coins)} 🪙` : '';
  return (
    <TouchableOpacity
      style={styles.card}
      onPress={onPress}
      disabled={!onPress}
      activeOpacity={0.85}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={[card.title, card.tag, sticker].filter(Boolean).join(', ')}
    >
      {!!sticker && (
        <View style={[styles.sticker, card.coins < 0 && styles.stickerSpent]}>
          <Text style={[styles.stickerText, card.coins < 0 && styles.stickerTextSpent]}>{sticker}</Text>
        </View>
      )}

      <View style={styles.row}>
        <View style={[styles.avatar, { backgroundColor: c.avatar, borderColor: c.avatarBorder }]}>
          <Text style={styles.avatarEmoji}>{card.icon}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.title, !!sticker && { paddingRight: 64 }]} numberOfLines={2}>{card.title}</Text>
          {!!card.tag && (
            <View style={[styles.tag, { backgroundColor: c.tagBg }]}>
              <Text style={[styles.tagText, { color: c.tagText }]} numberOfLines={1}>{card.tag}</Text>
            </View>
          )}
        </View>
      </View>

      {card.path.length > 0 && (
        <View style={styles.map}>
          {card.path.map((s, i) => (
            <Text key={`${i}-${s.label}`} style={styles.mapText}>
              {i > 0 && <Text style={styles.sep}>  ›  </Text>}
              {s.icon} {s.label}
            </Text>
          ))}
        </View>
      )}

      {(card.details?.length ?? 0) > 0 && (
        <View style={styles.details}>
          {card.details!.map((d) => (
            <Text key={d.label} style={styles.detailText} numberOfLines={1}>
              {d.label}: <Text style={styles.detailValue}>{d.value}</Text>
            </Text>
          ))}
        </View>
      )}

      {(!!footer || !!when || !!onPress) && (
        <View style={styles.foot}>
          <View style={styles.footLeft}>
            {footer}
            {!!onPress && <Text style={styles.play}>▶ Practise</Text>}
          </View>
          {!!when && <Text style={styles.when}>{when}</Text>}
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

const styles = StyleSheet.create({
  card: {
    position: 'relative', marginTop: 12, marginBottom: 4, padding: 14, paddingTop: 16,
    borderRadius: 22, backgroundColor: '#191c33', borderWidth: 2, borderColor: 'rgba(255,255,255,0.06)',
  },
  sticker: {
    position: 'absolute', top: -10, right: 12, zIndex: 2,
    backgroundColor: '#fbbf24', borderRadius: 14, paddingHorizontal: 11, paddingVertical: 6,
    transform: [{ rotate: '4deg' }],
    shadowColor: '#f59e0b', shadowOpacity: 0.4, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 4,
  },
  stickerSpent: { backgroundColor: '#475569', shadowColor: '#000' },
  stickerText: { color: '#3b2300', fontSize: 14, fontWeight: '900' },
  stickerTextSpent: { color: '#f1f5f9' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 56, height: 56, borderRadius: 18, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  avatarEmoji: { fontSize: 30 },
  title: { color: '#fff', fontSize: 16, fontWeight: '900', lineHeight: 21 },
  tag: { alignSelf: 'flex-start', marginTop: 6, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, maxWidth: '100%' },
  tagText: { fontSize: 10.5, fontWeight: '900', letterSpacing: 0.4 },
  map: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', marginTop: 12,
    backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 8,
  },
  mapText: { color: '#cbd5e1', fontSize: 12.5, fontWeight: '700', lineHeight: 19 },
  sep: { color: '#64748b', fontWeight: '900' },
  details: { marginTop: 8, gap: 2, paddingHorizontal: 2 },
  detailText: { color: Colors.muted, fontSize: 12, lineHeight: 17 },
  detailValue: { color: '#fff', fontWeight: '700' },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 10 },
  footLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  play: { color: '#4ade80', fontSize: 11.5, fontWeight: '900' },
  when: { color: Colors.muted, fontSize: 11.5, fontWeight: '600' },
});
