/**
 * The reasons a student can pick when reporting a chat message. The codes are the ones the server
 * knows (app/lib/chat-report-rules.ts in the backend); the server alone decides how serious each is.
 */
export interface ReportReason { code: string; label: string }

export const REPORT_REASONS: readonly ReportReason[] = [
  { code: 'sexual', label: 'Sexual or inappropriate content' },
  { code: 'personal_info', label: 'Asking for personal details or to meet' },
  { code: 'threat', label: 'Threat, violence or self-harm' },
  { code: 'bullying', label: 'Bullying or harassment' },
  { code: 'abusive', label: 'Abusive, hateful or bad language' },
  { code: 'spam', label: 'Spam or advertising' },
  { code: 'off_topic', label: 'Off-topic or wrong answers' },
  { code: 'other', label: 'Other' },
];

/** The "Other" note is cut to this length on the server too. */
export const REPORT_NOTE_MAX = 300;
