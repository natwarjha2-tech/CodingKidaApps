// The Play-safe reason text for a coin transaction. Lists draw coins with
// <ActivityCard> (src/utils/activityCard.util.ts builds the card), which uses this
// for any free-text title.
import { hasPaymentWording } from './paymentWording';

/** The reason text the app shows for a coin transaction (never payment wording). */
export function coinReasonText(type: string, reason: string | null | undefined): string {
  // Coins are only spent in CK Mall (offers and course discounts): one neutral line for all.
  if (type === 'SPENT') return 'Coins used in CK Mall';
  const r = (reason ?? '').trim();
  if (!r) return 'Coins earned';
  if (hasPaymentWording(r)) return /referr?al/i.test(r) ? 'Referral reward' : 'Coins earned';
  return r;
}
