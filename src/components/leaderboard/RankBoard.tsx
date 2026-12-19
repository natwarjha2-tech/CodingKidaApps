/**
 * Leaderboard like the website (components/my/Panels.tsx BoardList): a podium for the top 3
 * (#2 · #1 · #3, the champion in the middle on the tallest block), a "your rank" card, then
 * everyone else. Used by the course, weekly and lesson leaderboards, so they all look the same.
 * Data comes from the screens (server APIs); this file only draws it.
 */
import { View, Text, StyleSheet } from 'react-native';
import { LightColors as Colors, type Theme, useThemedStyles, useAppTheme } from '@/theme';

export interface BoardEntry {
  key: string;
  rank: number;
  name: string;
  /** Main number on the right / under the name, e.g. "82%" or "3 wks". */
  value: string;
  /** Small line under the name, e.g. "📘 Quiz 80% · 💻 Exercises 50%". */
  detail?: string;
  /** Labelled parts of the score (icon + short name + value). Shown instead of `detail`. */
  stats?: BoardStat[];
  isCurrentUser?: boolean;
}

export interface BoardStat {
  icon: string;
  label: string;
  value: string;
}

/** "📘 Quiz 80%" chips: one per line on the podium, wrapping chips in the list. */
function Stats({ stats, stacked }: { stats: BoardStat[]; stacked?: boolean }) {
  const s = useThemedStyles(makeStyles);
  return (
    <View style={stacked ? s.statsStacked : s.statsRow}>
      {stats.map((st) => (
        <View key={st.label} style={s.statChip}>
          <Text style={s.statText} numberOfLines={1}>
            {st.icon} {st.label} <Text style={s.statValue}>{st.value}</Text>
          </Text>
        </View>
      ))}
    </View>
  );
}

export interface BoardMe {
  rank: number;
  /** How many students are on this board (for "Ahead of X%"). */
  total: number;
  value?: string;
}

const AVATAR_BG = ['#8b5cf6', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#6366f1'];
const avatarBg = (name: string) => AVATAR_BG[[...(name || '?')].reduce((s, c) => s + c.charCodeAt(0), 0) % AVATAR_BG.length];

function Avatar({ name, size, ring }: { name: string; size: number; ring?: string }) {
  const TH = useAppTheme();
  const s = useThemedStyles(makeStyles);
  return (
    <View
      style={[
        s.avatar,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: avatarBg(name) },
        ring ? { borderWidth: 3, borderColor: TH.fg(ring) } : null,
      ]}
    >
      <Text style={[s.avatarText, { fontSize: size * 0.4 }]}>{(name || '?').trim().charAt(0).toUpperCase()}</Text>
    </View>
  );
}

const PODIUM: Record<number, { height: number; crown: string; ring: string; block: string; blockBorder: string }> = {
  1: { height: 96, crown: '👑', ring: '#fcd34d', block: 'rgba(251,191,36,0.28)', blockBorder: 'rgba(252,211,77,0.55)' },
  2: { height: 64, crown: '🥈', ring: '#3F4659', block: 'rgba(203,213,225,0.18)', blockBorder: 'rgba(203,213,225,0.45)' },
  3: { height: 48, crown: '🥉', ring: '#fdba74', block: 'rgba(251,146,60,0.2)', blockBorder: 'rgba(253,186,116,0.45)' },
};

function Podium({ entries }: { entries: BoardEntry[] }) {
  const s = useThemedStyles(makeStyles);
  const order = [2, 1, 3].map((r) => entries.find((e) => e.rank === r));
  return (
    <View style={s.podium}>
      {order.map((e, i) => {
        if (!e) return <View key={`empty-${i}`} style={s.podiumCol} />;
        const p = PODIUM[e.rank];
        return (
          <View key={e.key} style={s.podiumCol}>
            <Text style={s.crown}>{p.crown}</Text>
            <Avatar name={e.name} size={e.rank === 1 ? 58 : 46} ring={p.ring} />
            <Text style={[s.podiumName, e.isCurrentUser && s.podiumNameMe]} numberOfLines={1}>
              {e.isCurrentUser ? 'You 🎉' : e.name}
            </Text>
            <Text style={s.podiumValue}>{e.value}</Text>
            {e.stats?.length
              ? <Stats stats={e.stats} stacked />
              : !!e.detail && <Text style={s.podiumDetail} numberOfLines={2}>{e.detail}</Text>}
            <View style={[s.block, { height: p.height, backgroundColor: p.block, borderColor: p.blockBorder }]}>
              <Text style={s.blockRank}>{e.rank}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

function MeCard({ me }: { me: BoardMe }) {
  const s = useThemedStyles(makeStyles);
  const beatPct = me.total > 1 ? Math.round(((me.total - me.rank) / (me.total - 1)) * 100) : 100;
  const headline = me.rank === 1 ? "You're the champion! 🏆" : me.rank <= 3 ? "You're on the podium! 🌟" : "Keep going, you're climbing! 🚀";
  return (
    <View style={s.meCard}>
      <View style={s.meRankBox}>
        <Text style={s.meRankLabel}>RANK</Text>
        <Text style={s.meRank}>#{me.rank}</Text>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.meHeadline}>{headline}</Text>
        <Text style={s.meSub}>
          Ahead of {beatPct}% of {me.total} student{me.total === 1 ? '' : 's'}{me.value ? ` · ${me.value}` : ''}
        </Text>
        <View style={s.meTrack}><View style={[s.meFill, { width: `${Math.max(5, beatPct)}%` }]} /></View>
      </View>
    </View>
  );
}

export function RankBoard({ entries, me }: { entries: BoardEntry[]; me?: BoardMe | null }) {
  const s = useThemedStyles(makeStyles);
  const rest = entries.filter((e) => e.rank > 3);
  return (
    <View>
      <Podium entries={entries} />
      {me && <MeCard me={me} />}
      {rest.map((e) => (
        <View key={e.key} style={[s.row, e.isCurrentUser && s.rowMe]}>
          <Text style={s.rowRank}>#{e.rank}</Text>
          <Avatar name={e.name} size={34} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.rowName} numberOfLines={1}>{e.name}{e.isCurrentUser ? ' (You)' : ''}</Text>
            {e.stats?.length
              ? <Stats stats={e.stats} />
              : !!e.detail && <Text style={s.rowDetail} numberOfLines={1}>{e.detail}</Text>}
          </View>
          <View style={s.valuePill}><Text style={s.valueText}>{e.value}</Text></View>
        </View>
      ))}
    </View>
  );
}

const makeStyles = (t: Theme) => {
  const Colors = t.colors;
  return StyleSheet.create({
  avatar: { alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: t.fg('#fff'), fontWeight: '900' },

  podium: {
    flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginBottom: 16, paddingTop: 14, paddingHorizontal: 6,
    borderRadius: 18, backgroundColor: t.bg('rgba(124,58,237,0.16)'),
  },
  podiumCol: { flex: 1, alignItems: 'center' },
  crown: { fontSize: 20, marginBottom: 2 },
  podiumName: { color: t.fg('#1E2233'), fontSize: 13, fontWeight: '800', marginTop: 6, maxWidth: '100%' },
  podiumNameMe: { color: t.fg('#6D28D9') },
  podiumValue: { color: t.fg('#B45309'), fontSize: 13, fontWeight: '800' },
  podiumDetail: { color: Colors.muted, fontSize: 11, textAlign: 'center', lineHeight: 14.5, marginTop: 1 },
  block: {
    width: '100%', marginTop: 6, borderTopLeftRadius: 12, borderTopRightRadius: 12, borderWidth: 1, borderBottomWidth: 0,
    alignItems: 'center', paddingTop: 4,
  },
  blockRank: { color: t.fg('rgba(30,34,51,0.85)'), fontSize: 18, fontWeight: '900' },

  meCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, marginBottom: 14, borderRadius: 18,
    backgroundColor: t.bg('#7A3BFF'), borderWidth: 1, borderColor: t.line('#6D28D9'),
  },
  meRankBox: { width: 52, height: 52, borderRadius: 14, backgroundColor: t.bg('rgba(15,23,42,0.12)'), alignItems: 'center', justifyContent: 'center' },
  meRankLabel: { color: t.fg('#ddd6fe'), fontSize: 11, fontWeight: '800' },
  meRank: { color: t.fg('#fff'), fontSize: 18, fontWeight: '900' },
  meHeadline: { color: t.fg('#fff'), fontSize: 15, fontWeight: '800' },
  meSub: { color: t.fg('rgba(237,233,254,0.85)'), fontSize: 12.5, marginTop: 2 },
  meTrack: { height: 6, borderRadius: 3, backgroundColor: t.bg('rgba(15,23,42,0.12)'), overflow: 'hidden', marginTop: 6 },
  meFill: { height: '100%', borderRadius: 3, backgroundColor: t.bg('#f59e0b') },

  row: {
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 9, marginBottom: 6,
    borderRadius: 14, backgroundColor: t.bg('rgba(15,23,42,0.048)'),
  },
  rowMe: { borderWidth: 1, borderColor: t.line('rgba(167,139,250,0.6)'), backgroundColor: t.bg('rgba(124,58,237,0.2)') },
  rowRank: { width: 30, textAlign: 'center', color: t.fg('rgba(30,34,51,0.55)'), fontSize: 13, fontWeight: '900' },
  rowName: { color: t.fg('#1E2233'), fontSize: 15, fontWeight: '700' },
  rowDetail: { color: Colors.muted, fontSize: 12, marginTop: 1 },
  statsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 4 },
  statsStacked: { alignItems: 'center', gap: 3, marginTop: 4, maxWidth: '100%' },
  statChip: { backgroundColor: t.bg('rgba(15,23,42,0.084)'), borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2, maxWidth: '100%' },
  statText: { color: t.fg('#3F4659'), fontSize: 12, fontWeight: '700' },
  statValue: { color: t.fg('#1E2233'), fontWeight: '900' },
  valuePill: { backgroundColor: t.bg('rgba(251,191,36,0.12)'), borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3 },
  valueText: { color: t.fg('#B45309'), fontSize: 13, fontWeight: '800' },
});
};
