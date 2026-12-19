import type { ReactNode } from 'react';
import { View, Text, StyleSheet, Platform } from 'react-native';
import { Colors } from '@/theme';

const MONO = Platform.select({ ios: 'Menlo', default: 'monospace' });

/** Seconds from the code runner ("0.012") → "0.012s"; null when unknown. */
export function formatSeconds(t: string | number | null | undefined): string | null {
  const n = Number(t);
  return t == null || t === '' || !isFinite(n) ? null : `${n.toFixed(3)}s`;
}

/** Kilobytes from the code runner → "812 KB" or "2.43 MB"; null when unknown. */
export function formatMemoryKb(kb: number | null | undefined): string | null {
  if (kb == null || !isFinite(kb) || kb <= 0) return null;
  return kb >= 1024 ? `${(kb / 1024).toFixed(2)} MB` : `${Math.round(kb)} KB`;
}

/**
 * For a Submit: every test case is its own run of the program, so the numbers shown are the
 * slowest test case's time and the highest test case's memory (never a sum over test cases).
 */
export function submitStats(results: { time?: string | null; memory?: number | null }[]) {
  let slowest: number | null = null;
  let peak: number | null = null;
  for (const r of results) {
    const t = Number(r.time);
    if (r.time != null && isFinite(t) && (slowest === null || t > slowest)) slowest = t;
    if (r.memory != null && isFinite(r.memory) && (peak === null || r.memory > peak)) peak = r.memory;
  }
  return { time: formatSeconds(slowest), memory: formatMemoryKb(peak) };
}

/**
 * "⏱ Execution Time 0.012s · 💾 Memory Used 2.43 MB" for one run (or one submit).
 * Shows nothing when the runner did not report them. `extra` adds more chips (e.g. complexity).
 */
export function RunStats({ time, memory, extra }: { time: string | null; memory: string | null; extra?: ReactNode }) {
  if (!time && !memory && !extra) return null;
  return (
    <View>
      <View style={styles.row}>
        {!!time && <Text style={styles.stat}>⏱ Execution Time: <Text style={styles.value}>{time}</Text></Text>}
        {!!memory && <Text style={styles.stat}>💾 Memory Used: <Text style={styles.value}>{memory}</Text></Text>}
        {extra}
      </View>
      {(!!time || !!memory) && (
        <Text style={styles.note}>Time and memory can change a little on every run.</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 8 },
  stat: { color: Colors.muted, fontSize: 13, fontFamily: MONO },
  value: { color: Colors.text, fontWeight: '700' },
  note: { color: Colors.muted, fontSize: 11.5, marginTop: 4, marginBottom: 8, opacity: 0.8 },
});
