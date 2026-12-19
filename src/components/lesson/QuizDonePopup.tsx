/**
 * Short "Quiz complete!" celebration shown when the student opens their quiz score.
 * The lesson screen closes it by itself after a moment and then shows Codo's
 * thank-you card, so the two never talk over each other.
 * Kid-friendly: the card pops in with a bounce, the trophy wiggles, and confetti
 * falls (inside the popup, since a Modal draws above the app-wide confetti layer).
 */
import { useEffect, useRef } from 'react';
import { Modal, View, Text, StyleSheet, Animated, Easing } from 'react-native';
import { Spacing, Typography, FontWeight, Radius, useThemedStyles, type Theme } from '@/theme';
import { ConfettiHost, celebrate, prefersReducedMotion } from '@/components/fun';

export function QuizDonePopup({ visible, correct, total, coins }: {
  visible: boolean;
  correct: number;
  total: number;
  /** Coins earned in this quiz (0 = none). */
  coins: number;
}) {
  const styles = useThemedStyles(makeStyles);
  const perfect = total > 0 && correct === total;
  const pop = useRef(new Animated.Value(0)).current;
  const wiggle = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) { pop.setValue(0); wiggle.setValue(0); return; }
    if (prefersReducedMotion()) { pop.setValue(1); return; }
    Animated.spring(pop, { toValue: 1, useNativeDriver: true, friction: 5, tension: 90 }).start();
    Animated.sequence([
      Animated.delay(250),
      Animated.timing(wiggle, { toValue: 1, duration: 600, easing: Easing.linear, useNativeDriver: true }),
    ]).start();
    // Small delay so the Modal's own confetti layer is mounted before firing.
    const t = setTimeout(() => celebrate(perfect ? 'big' : 'small'), 80);
    return () => clearTimeout(t);
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => {}}>
      <View style={styles.backdrop}>
        <Animated.View style={[styles.card, {
          opacity: pop,
          transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }],
        }]}>
          <Animated.Text style={[styles.emoji, {
            transform: [{ rotate: wiggle.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: ['0deg', '-14deg', '12deg', '-6deg', '0deg'] }) }],
          }]}>{perfect ? '🏆' : '🎉'}</Animated.Text>
          <Text style={styles.title}>{perfect ? 'Perfect score!' : 'Quiz complete!'}</Text>
          <Text style={styles.score}>You got {correct}/{total} correct</Text>
          {coins > 0 && (
            <View style={styles.coinPill}><Text style={styles.coins}>+{coins} 🪙</Text></View>
          )}
        </Animated.View>
        <ConfettiHost />
      </View>
    </Modal>
  );
}

const makeStyles = (t: Theme) => {
  return StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: t.bg('rgba(20,16,48,0.55)'), alignItems: 'center', justifyContent: 'center', padding: Spacing.lg },
  card: {
    width: '100%', maxWidth: 360, alignItems: 'center', padding: Spacing.xl, borderRadius: 28,
    backgroundColor: t.bg('#FFFFFF'), borderWidth: 3, borderColor: t.line('#BBF0CF'),
    shadowColor: '#16A34A', shadowOpacity: 0.25, shadowRadius: 20, shadowOffset: { width: 0, height: 10 }, elevation: 12,
  },
  emoji: { fontSize: 64 },
  title: { marginTop: Spacing.sm, color: t.fg('#15803D'), fontSize: Typography.xxl, fontWeight: FontWeight.extrabold },
  score: { marginTop: 4, color: t.fg('#1E2233'), fontSize: Typography.md, fontWeight: FontWeight.bold },
  coinPill: { marginTop: Spacing.md, backgroundColor: t.bg('#FFF3D6'), borderRadius: Radius.full, paddingHorizontal: 16, paddingVertical: 6 },
  coins: { color: t.fg('#B45309'), fontSize: Typography.lg, fontWeight: FontWeight.extrabold },
});
};
