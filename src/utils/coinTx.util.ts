// Shared formatter for a coin transaction's "where it came from" hierarchy.
// Quiz-reward transactions carry Course → Module → Lesson (from the backend);
// referral / coupon / coding transactions don't, so we just show the reason.
// Used by the Coins modal, the My Report coins lists and CK Mall history (no duplication).
//
// Layout mirrors the desktop app exactly (coins.js `_coinTxContext` + row render):
//   Line 1 (primary):   the reason (e.g. "Quiz Rank 1 Reward")
//   Line 2 (secondary): "Course · Module · Lesson" (all present parts, joined),
//                        or '' when the transaction isn't lesson-based.
import type { CoinTransaction } from '@/types';
import { hasPaymentWording } from './paymentWording';

export interface CoinTxDisplay {
  title: string;        // primary line — the reason
  subtitle: string;     // secondary line — Course · Module · Lesson, '' when none
  hasHierarchy: boolean;
}

/** The reason text the app shows for a coin transaction (never payment wording). */
export function coinReasonText(type: string, reason: string | null | undefined): string {
  // Coins are only spent in CK Mall (offers and course discounts): one neutral line for all.
  if (type === 'SPENT') return 'Coins used in CK Mall';
  const r = (reason ?? '').trim();
  if (!r) return 'Coins earned';
  if (hasPaymentWording(r)) return /referr?al/i.test(r) ? 'Referral reward' : 'Coins earned';
  return r;
}

export function formatCoinTx(tx: CoinTransaction): CoinTxDisplay {
  const context = [tx.courseTitle, tx.moduleTitle, tx.lessonTitle]
    .filter((x) => x && String(x).trim())
    .join(' · ');
  return {
    title: coinReasonText(tx.type, tx.reason),
    subtitle: context,
    hasHierarchy: context.length > 0,
  };
}
