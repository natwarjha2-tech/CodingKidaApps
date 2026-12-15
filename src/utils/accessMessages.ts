/**
 * Wording for content a student cannot open and for an empty Codo Sparks wallet.
 *
 * The app does not sell anything, so these texts never mention buying, a price, a plan
 * or the website (Google Play Payments policy, section 4: no messaging that leads users
 * to another payment method). One place, so every screen says the same thing.
 */

export const LOCKED_COURSE_TITLE = "This course isn't on your account yet";
export const LOCKED_COURSE_TEXT =
  'The free lessons are open for you. The rest of this course opens once it is part of your account.';
export const ACCESS_ENDED_TEXT = 'Your access to this course has ended.';
export const NEED_HELP_TEXT = 'Questions? Open Help & Support.';

/** Codo's reply when a student has no free questions or sparks left. */
export function sparksExhaustedText(code?: 'GUEST_LIMIT' | 'NO_SPARKS', dailyFree = 5): string {
  if (code === 'GUEST_LIMIT') return "⚡ You've used all your free questions.";
  return (
    `⚡ You've used today's ${dailyFree} free questions and all your Codo Sparks.\n\n` +
    'Your free questions come back at midnight, so you can ask me again tomorrow. 🌙'
  );
}
