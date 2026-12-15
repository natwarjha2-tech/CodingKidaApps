import { View, Text, StyleSheet } from 'react-native';
import { Colors } from '@/theme';

// Same difficulty colours as the website (app/my/code/logic.ts DIFF_COLORS).
const DIFF_COLORS: Record<string, string> = { easy: '#22c55e', medium: '#f59e0b', hard: '#ef4444' };

export type HomeworkItem = { id: string; title: string; description: string; difficulty?: string | null };

/**
 * Homework set by the teacher for a lesson: title, difficulty and the full task text.
 * `numbered` adds 1, 2, 3 … (the lesson's Homework tab); the all-homework page leaves it off.
 */
export function HomeworkList({ items, numbered }: { items: HomeworkItem[]; numbered?: boolean }) {
  return (
    <View style={styles.list}>
      {items.map((h, i) => {
        const color = DIFF_COLORS[h.difficulty || ''] || '#a78bfa';
        return (
          <View key={h.id} style={styles.item}>
            <View style={styles.head}>
              {numbered && (
                <View style={styles.num}><Text style={styles.numText}>{i + 1}</Text></View>
              )}
              <Text style={styles.title}>{h.title}</Text>
              {!!h.difficulty && (
                <View style={[styles.badge, { backgroundColor: `${color}33` }]}>
                  <Text style={[styles.badgeText, { color }]}>{h.difficulty.toUpperCase()}</Text>
                </View>
              )}
            </View>
            <Text style={styles.desc}>{h.description}</Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  item: { backgroundColor: 'rgba(255,255,255,0.04)', borderWidth: 1, borderColor: Colors.border, borderRadius: 12, padding: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  num: { width: 26, height: 26, borderRadius: 8, backgroundColor: 'rgba(139,92,246,0.2)', alignItems: 'center', justifyContent: 'center' },
  numText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  title: { flex: 1, color: '#fff', fontSize: 14, fontWeight: '700' },
  badge: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { fontSize: 10, fontWeight: '800' },
  desc: { color: '#cbd5e1', fontSize: 13, lineHeight: 19 },
});
