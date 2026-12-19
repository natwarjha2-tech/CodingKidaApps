import { apiClient } from './client';

/** Which chat the message is in: the live room, or a lesson's AskNow discussion. */
export type ChatKind = 'live' | 'lesson';

/** A student whose messages the signed-in student chose to hide (only on their own screen). */
export interface ChatBlock { userId: string; name: string }

export const chatApi = {
  /** Report another person's chat message. `reasonCode` is one of the codes in chatReportReasons. */
  report: (kind: ChatKind, messageId: string, reasonCode: string, note?: string) =>
    apiClient
      .post<{ success: boolean; message?: string }>(
        '/api/chat/report',
        { kind, messageId, reasonCode, ...(note ? { note } : {}) },
        { timeout: 30000 },
      )
      .then((r) => r.data),

  /** Report a Codo (AI) answer as wrong / harmful / inappropriate. The answer text is sent, as Codo answers are not stored. */
  reportCodo: (text: string, reasonCode: 'off_topic' | 'abusive' | 'sexual' | 'other', context?: string) =>
    apiClient
      .post<{ success: boolean; message?: string }>(
        '/api/codo/report',
        { text, reasonCode, ...(context ? { context } : {}) },
        { timeout: 30000 },
      )
      .then((r) => r.data),

  getBlocks: () =>
    apiClient
      .get<{ success: boolean; blocks: ChatBlock[] }>('/api/chat/blocks', { timeout: 30000 })
      .then((r) => r.data.blocks ?? []),

  block: (userId: string) =>
    apiClient.post<{ success: boolean; message?: string }>('/api/chat/blocks', { userId }, { timeout: 30000 }).then((r) => r.data),

  unblock: (userId: string) =>
    apiClient.delete<{ success: boolean; message?: string }>('/api/chat/blocks', { data: { userId }, timeout: 30000 }).then((r) => r.data),
};
