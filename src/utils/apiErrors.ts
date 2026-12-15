/**
 * Shows the same words as the website when a request fails.
 *
 * Every API error from src/api/client.ts carries `status` and `data` when the
 * SERVER answered (for example 403 "Your parent has turned chat off...").
 * When the request never got an answer (no internet, timeout) `status` is
 * missing, so the caller's own "check your connection" wording is used instead.
 * Wording for Codo failures mirrors the website (app/my/codo-messages.ts).
 */

type ApiErrorLike = { status?: number; message?: string; code?: string; data?: { message?: unknown } };

/** The server's own message, or `fallback` when the server did not answer / sent no text. */
export function serverMessage(err: unknown, fallback: string): string {
  const e = (err ?? {}) as ApiErrorLike;
  if (typeof e.status !== 'number') return fallback;
  const text = e.data?.message;
  return typeof text === 'string' && text.trim() ? text.trim() : fallback;
}

export const CODO_OFFLINE =
  "📶 Codo couldn't reach CodingKida. Please check your internet connection and ask again.";
export const CODO_DOWN =
  "🛠️ CodingKida is having a technical problem right now. It's not your fault. Please try again in a few minutes. " +
  'If this keeps happening, please write to CodingKida support at support@codingkida.com.';

/** What to show in Codo's reply when a Codo request fails (same rules as the website). */
export function codoErrorText(err: unknown): string {
  const e = (err ?? {}) as ApiErrorLike;
  if (typeof e.status !== 'number') return CODO_OFFLINE; // no answer: no connection
  if (typeof e.code === 'string' && e.message) return e.message; // our own Codo message (busy, slow, ...)
  if (e.status >= 500) return CODO_DOWN; // gateway page / crash
  return e.message || CODO_DOWN;
}
