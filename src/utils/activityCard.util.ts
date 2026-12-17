/**
 * Turns server data into the one <ActivityCard> shape. The server sends `card`
 * (app/lib/activity-card.ts); an older server doesn't, so a simple card is built from
 * the fields it does send. Titles that are free text go through coinReasonText, so the
 * Android app never shows payment wording.
 */
import type { Achievement, ActivityCardData, ActivityStep, CoinTransaction } from '@/types';
import { coinReasonText } from './coinTx.util';

function pathOf(p: { courseTitle?: string | null; moduleTitle?: string | null; lessonTitle?: string | null }): ActivityStep[] {
  return [
    { icon: '📚', label: p.courseTitle ?? '' },
    { icon: '📦', label: p.moduleTitle ?? '' },
    { icon: '🎬', label: p.lessonTitle ?? '' },
  ].filter((s) => s.label.trim());
}

/** A coin transaction (coins history, My Report, CK Mall history, Code Arena coins). */
export function coinCard(tx: CoinTransaction): ActivityCardData {
  const c = tx.card;
  if (c) {
    // The only free-text title (coupons, admin rewards…): keep the Play-safe wording.
    return c.kind === 'reward' ? { ...c, title: coinReasonText(tx.type, c.title) } : c;
  }
  const spent = tx.type === 'SPENT';
  return {
    kind: spent ? 'mall' : 'reward',
    icon: spent ? '🛍️' : '🪙',
    title: coinReasonText(tx.type, tx.reason),
    tag: spent ? 'CK MALL' : 'REWARD',
    path: pathOf(tx),
    coins: spent ? -Math.abs(tx.coins) : Math.abs(tx.coins),
  };
}

/** Emoji of a stored badge type (same as the server's MEDALS icons). 🏅 for unknown ones. */
const MEDAL_ICON: Record<string, string> = {
  'super-master': '🥇', master: '🥈', pro: '🥉',
  'exercise-gold': '🥇', 'exercise-silver': '🥈', 'exercise-bronze': '🥉',
  'coding-gold': '🥇', 'coding-silver': '🥈', 'coding-bronze': '🥉',
  'weekly-champion': '🔥', 'weekly-finalist': '🔥', 'weekly-solver': '🔥',
};
export const medalIcon = (badgeType: string | null | undefined) => MEDAL_ICON[badgeType ?? ''] ?? '🏅';

/** An achievement (quiz or exercise medal, weekly challenge medal, older coding medal). */
export function achievementCard(a: Achievement): ActivityCardData {
  if (a.card) return a.card;
  return {
    kind: a.badgeType.startsWith('weekly-') ? 'weekly' : a.badgeType.startsWith('exercise-') ? 'exercise' : 'quiz',
    icon: medalIcon(a.badgeType),
    title: a.title,
    tag: a.rank ? `RANK #${a.rank}` : '',
    path: pathOf(a),
    details: [
      { label: 'Awarded to', value: a.studentName ?? '' },
      { label: 'Instructor', value: a.instructor ?? '' },
      { label: 'Quiz score', value: a.score ? `${a.score}%` : '' },
    ].filter((d) => d.value),
    coins: 0,
  };
}
