/**
 * Short "Quiz complete!" celebration shown when the student opens their quiz score.
 * The lesson screen closes it by itself after a moment and then shows Codo's
 * thank-you card, so the two never talk over each other.
 */
import { Modal, View, Text, StyleSheet } from 'react-native';
import { Colors, Spacing, Typography, FontWeight, Radius } from '@/theme';

export function QuizDonePopup({ visible, correct, total, coins }: {
  visible: boolean;
  correct: number;
  total: number;
  /** Coins earned in this quiz (0 = none). */
  coins: number;
}) {
  const perfect = total > 0 && correct === total;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => {}}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.emoji}>{perfect ? '🏆' : '🎉'}</Text>
          <Text style={styles.title}>Quiz complete!</Text>
          <Text style={styles.score}>You got {correct}/{total} correct</Text>
          {coins > 0 && <Text style={styles.coins}>+{coins} 🪙</Text>}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: Spacing.lg },
  card: {
    width: '100%', maxWidth: 360, alignItems: 'center', padding: Spacing.xl, borderRadius: Radius.lg,
    backgroundColor: '#0f2a1f', borderWidth: 1, borderColor: 'rgba(34,197,94,0.45)',
  },
  emoji: { fontSize: 56 },
  title: { marginTop: Spacing.sm, color: '#86efac', fontSize: Typography.xl, fontWeight: FontWeight.extrabold },
  score: { marginTop: 4, color: Colors.white, fontSize: Typography.md, fontWeight: FontWeight.bold },
  coins: { marginTop: Spacing.sm, color: '#fcd34d', fontSize: Typography.lg, fontWeight: FontWeight.extrabold },
});
