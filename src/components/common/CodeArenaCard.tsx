/**
 * Dashboard hero card for the Code Arena (practice problems, AI help, score).
 * Bright, game-like look for kids: violet card, floating 💻 tile, feature
 * chips, the student's own coding coins (from the server) and a big "Play now" button.
 */
import { useCallback, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Animated, Easing } from 'react-native';
import { type Theme, useThemedStyles } from '@/theme';
import { router, useFocusEffect } from 'expo-router';
import { useAuthStore } from '@/store';
import { useCodingScore } from '@/hooks/useCodingScore';

const VIOLET = '#5B2EF0';

export function CodeArenaCard() {
  const s = useThemedStyles(makeStyles);
  const userId = useAuthStore((s) => s.user?.id);
  const float = useRef(new Animated.Value(0)).current;
  // Coins earned from coding (exercises, weekly challenge, Code Arena) — from the server.
  const { data: coding, refetch: refetchCoding } = useCodingScore();

  // Gentle floating animation on the 💻 tile.
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(float, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(float, { toValue: 0, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [float]);

  // refetch() ignores `enabled`, so only refresh for a signed-in student.
  useFocusEffect(useCallback(() => { if (userId) refetchCoding(); }, [userId, refetchCoding]));

  const translateY = float.interpolate({ inputRange: [0, 1], outputRange: [0, -6] });

  return (
    <TouchableOpacity
      style={s.card}
      onPress={() => router.push('/code-editor' as never)}
      activeOpacity={0.92}
      accessibilityRole="button"
      accessibilityLabel="Open Code Arena"
    >
      {/* decorative shapes */}
      <View style={[s.blob, s.blobA]} />
      <View style={[s.blob, s.blobB]} />
      <View style={[s.blob, s.blobC]} />

      <View style={s.topRow}>
        <View style={s.textCol}>
          <View style={s.newPill}><Text style={s.newText}>⚡ PRACTICE ZONE</Text></View>
          <Text style={s.title}>Code Arena</Text>
          <Text style={s.sub}>Solve challenges, get AI hints & earn coins!</Text>
        </View>
        <Animated.View style={[s.tile, { transform: [{ translateY }, { rotate: '-8deg' }] }]}>
          <Text style={s.tileEmoji}>💻</Text>
          <View style={s.braces}><Text style={s.bracesText}>{'{ }'}</Text></View>
        </Animated.View>
      </View>

      <View style={s.chips}>
        <Text style={s.chip}>🎯 Challenges</Text>
        <Text style={s.chip}>✨ AI Help</Text>
        <Text style={s.chip}>🏆 Scoreboard</Text>
      </View>

      <View style={s.bottomRow}>
        <View style={s.statsCol}>
          {coding && coding.codingCoins > 0 ? (
            <Text style={s.stats} numberOfLines={2}>
              🪙 {coding.codingCoins} coins from coding
            </Text>
          ) : (
            <Text style={s.stats} numberOfLines={2}>Solve your first challenge and earn 🪙 coins!</Text>
          )}
        </View>
        <View style={s.play}>
          <Text style={s.playText}>Play now ▶</Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

/** Slim banner under the Code Arena card — opens "Draw it" (change a number, see a picture). */
export function DrawItCard() {
  const s = useThemedStyles(makeStyles);
  return (
    <TouchableOpacity
      style={s.gm}
      onPress={() => router.push('/draw-it' as never)}
      activeOpacity={0.9}
      accessibilityRole="button"
      accessibilityLabel="Open Draw it"
    >
      <View style={s.gmIcon}><Text style={s.gmEmoji}>🎨</Text></View>
      <View style={{ flex: 1 }}>
        <Text style={s.gmTitle}>Draw it <Text style={s.gmBeta}>NEW</Text></Text>
        <Text style={s.gmSub}>Change a number and watch a picture draw itself!</Text>
      </View>
      <Text style={s.gmGo}>›</Text>
    </TouchableOpacity>
  );
}

const makeStyles = (t: Theme) => {
  return StyleSheet.create({
  gm: {
    marginHorizontal: 16, marginBottom: 14, borderRadius: 20, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: t.bg('#FFF1E6'), borderWidth: 1, borderColor: t.line('#FFD9BD'),
  },
  gmIcon: { width: 46, height: 46, borderRadius: 14, backgroundColor: t.bg('#FF8A3D'), alignItems: 'center', justifyContent: 'center' },
  gmEmoji: { fontSize: 24 },
  gmTitle: { color: t.fg('#1E2233'), fontSize: 16, fontWeight: '900' },
  gmBeta: { color: t.fg('#FF6A00'), fontSize: 12, fontWeight: '900' },
  gmSub: { color: t.fg('#7A6A5C'), fontSize: 13, fontWeight: '600', marginTop: 2 },
  gmGo: { color: t.fg('#FF6A00'), fontSize: 26, fontWeight: '400' },
  card: {
    marginHorizontal: 16, marginBottom: 14, borderRadius: 24, padding: 16, overflow: 'hidden',
    backgroundColor: VIOLET,
    shadowColor: VIOLET, shadowOpacity: 0.35, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 6,
  },
  blob: { position: 'absolute', borderRadius: 999 },
  blobA: { width: 190, height: 190, right: -50, top: -70, backgroundColor: t.bg('rgba(255,255,255,0.10)') },
  blobB: { width: 120, height: 120, left: -40, bottom: -50, backgroundColor: t.bg('rgba(255,255,255,0.08)') },
  blobC: { width: 70, height: 70, right: 70, bottom: 6, backgroundColor: t.bg('rgba(255,196,0,0.18)') },

  topRow: { flexDirection: 'row', alignItems: 'center' },
  textCol: { flex: 1, paddingRight: 8 },
  newPill: { alignSelf: 'flex-start', backgroundColor: t.bg('#FFC400'), borderRadius: 10, paddingHorizontal: 9, paddingVertical: 3, marginBottom: 8 },
  newText: { color: t.fg('#3B2A00'), fontSize: 11.5, fontWeight: '900', letterSpacing: 0.6 },
  title: { color: t.fg('#fff'), fontSize: 26, fontWeight: '900', letterSpacing: 0.2 },
  sub: { color: t.fg('rgba(255,255,255,0.88)'), fontSize: 13.5, fontWeight: '600', lineHeight: 18, marginTop: 3 },

  tile: {
    width: 78, height: 78, borderRadius: 22, alignItems: 'center', justifyContent: 'center',
    backgroundColor: t.bg('rgba(255,255,255,0.20)'), borderWidth: 1.5, borderColor: t.line('rgba(255,255,255,0.35)'),
  },
  tileEmoji: { fontSize: 40 },
  braces: { position: 'absolute', right: -8, bottom: -8, backgroundColor: t.bg('#22C55E'), borderRadius: 10, paddingHorizontal: 7, paddingVertical: 3 },
  bracesText: { color: t.fg('#fff'), fontSize: 12, fontWeight: '900' },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 14 },
  chip: {
    color: t.fg('#fff'), fontSize: 12.5, fontWeight: '800', backgroundColor: t.bg('rgba(255,255,255,0.18)'),
    borderRadius: 12, paddingHorizontal: 10, paddingVertical: 5, overflow: 'hidden',
  },

  bottomRow: { flexDirection: 'row', alignItems: 'center', marginTop: 14, gap: 10 },
  statsCol: { flex: 1 },
  stats: { color: t.fg('rgba(255,255,255,0.92)'), fontSize: 13, fontWeight: '700', lineHeight: 18 },
  play: { backgroundColor: t.bg('#fff'), borderRadius: 16, paddingHorizontal: 18, paddingVertical: 10 },
  playText: { color: VIOLET, fontSize: 15, fontWeight: '900' },
});
};
