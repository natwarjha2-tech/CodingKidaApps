/**
 * On-device storage for the Code Editor page — same keys and shapes as the
 * desktop playground (ck_my_problems_<uid>, ck_pg_…), kept in AsyncStorage
 * (SecureStore is limited to ~2 KB per value).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { PlaygroundProblem } from '@/api';

const uid = (u?: string) => u || 'anon';

// ── Saved code per problem + language ────────────────────────────────────────
const pgCodeKey = (u: string | undefined, pid: string, lang: string) => `ck_pg_${uid(u)}_${pid}_${lang}`;
export const loadPgCode = (u: string | undefined, pid: string, lang: string) =>
  AsyncStorage.getItem(pgCodeKey(u, pid, lang)).catch(() => null);
export const savePgCode = (u: string | undefined, pid: string, lang: string, code: string) =>
  AsyncStorage.setItem(pgCodeKey(u, pid, lang), code).catch(() => {});

// ── My Problems ──────────────────────────────────────────────────────────────
const myKey = (u?: string) => `ck_my_problems_${uid(u)}`;

export async function loadMyProblems(u?: string): Promise<PlaygroundProblem[]> {
  try { return JSON.parse((await AsyncStorage.getItem(myKey(u))) || '[]'); } catch { return []; }
}
export async function saveMyProblems(u: string | undefined, list: PlaygroundProblem[]) {
  try { await AsyncStorage.setItem(myKey(u), JSON.stringify(list)); } catch { /* ignore */ }
}

// ── Submission history (per problem, local — same as desktop) ────────────────
export interface PgSubmission {
  at: string;
  language: string;
  status: 'accepted' | 'failed' | 'submitted';
  passed: number;
  total: number;
}
const histKey = (u: string | undefined, pid: string) => `ck_pg_hist_${uid(u)}_${pid}`;

export async function loadHistory(u: string | undefined, pid: string): Promise<PgSubmission[]> {
  try { return JSON.parse((await AsyncStorage.getItem(histKey(u, pid))) || '[]'); } catch { return []; }
}
export async function addHistory(u: string | undefined, pid: string, s: PgSubmission): Promise<PgSubmission[]> {
  const list = [s, ...(await loadHistory(u, pid))].slice(0, 20);
  try { await AsyncStorage.setItem(histKey(u, pid), JSON.stringify(list)); } catch { /* ignore */ }
  return list;
}

// The Coding Score (points, coins, solved problems) lives on the server: see useCodingScore.
// The old on-phone score ("ck_coding_score_<uid>") and the 7-day streak are no longer used.
