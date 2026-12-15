import { apiClient } from './client';

// Codo Sparks ⚡ — credits for asking Codo (mirrors the website: GET /api/sparks).
export interface SparkPack { id: string; sparks: number; price: number; label: string; tag?: string }
export interface SparkTx {
  id: string; type: string; sparks: number; balanceAfter: number; reason: string; createdAt: string;
}
/** The wallet summary. Also sent back by /api/ai-mentor (without packs/history). */
export interface SparksStatus {
  name: string; balance: number; freeLeftToday: number; dailyFree: number; canAsk: boolean; guest: boolean;
  packs: SparkPack[]; history?: SparkTx[];
}

export const sparksApi = {
  get: (withHistory = false) =>
    apiClient
      .get<SparksStatus>(`/api/sparks${withHistory ? '?history=1' : ''}`, { timeout: 30000 })
      .then((r) => r.data),
};
