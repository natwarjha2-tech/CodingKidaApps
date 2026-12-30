/**
 * Wording for content a student cannot open and for an empty Codo Sparks wallet.
 *
 * The app does not sell anything (consumption-only). Google Play's Payments policy lets
 * such an app TELL users that courses are available on the website, as plain text, but
 * never with a link, button, price, offer or "buy now" push. So: the website name as plain
 * text only. One place, so every screen says the same thing.
 */

export const LOCKED_COURSE_TITLE = "This course isn't on your account yet";
export const LOCKED_COURSE_TEXT =
  'The free lessons are open for you. Want the full course? Visit www.codingkida.com → Courses, ' +
  'then log in to this app with the same email and the full course opens automatically.';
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
