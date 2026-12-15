/**
 * The server writes some texts once for every platform, and the website sells courses
 * (e.g. "discount on <course>", "a friend you invited made their first purchase").
 * The app sells nothing (Google Play Payments policy, section 4), so it never shows such
 * wording. One check, used by coin histories and the notifications list.
 */
const PAYMENT_WORDS = /purchas|discount|\u20B9|payment|\bpaid\b|refund|coupon/i;

export function hasPaymentWording(text: string | null | undefined): boolean {
  return !!text && PAYMENT_WORDS.test(text);
}
