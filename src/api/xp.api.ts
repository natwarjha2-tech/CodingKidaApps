/**
 * XP (learning points) from the server — same on phone, desktop and website.
 * GET /api/xp → level, XP, what it came from, and how much each action gives.
 */
import { apiClient } from './client';
import type { ActivityCardData } from '@/types';

export interface ServerXp {
  level: number;
  title: string;
  xp: number;
  floor: number;
  ceil: number;
  next: { level: number; title: string; min: number } | null;
  toNext: number;
  progressPct: number;
  xpPerLevel: number;
  rewards: { video: number; quizCorrect: number; quizFinished: number; exercise: number; weekly: number };
  breakdown: Record<'videos' | 'quizCorrect' | 'quizzesFinished' | 'exercises' | 'weekly', { count: number; xp: number }>;
}

export const xpApi = {
  get: () => apiClient.get<{ success: boolean; xp: ServerXp }>('/api/xp').then((r) => r.data.xp),
};

/** Coding medals + coins earned from coding only (exercises, weekly challenge, Code Arena). */
export interface CodingBadge { key: string; label: string; icon: string; title: string; coins: number; earnedAt: string }
export interface CodingCoinRow {
  source: 'exercise' | 'weekly' | 'arena'; text: string; coins: number; at: string; problemId?: string | null;
  card?: ActivityCardData | null;
}
export interface CodingSubmissionRow {
  id: string; title: string; difficulty: string; language: string; passed: boolean; status: string; at: string;
}
/**
 * One solved coding problem (first solve). Lesson exercises also carry their lesson and
 * course so the app can open them again (older servers don't send these).
 */
export interface CodingSolvedRow {
  problemId: string; title: string; difficulty: string; kind: 'arena' | 'exercise'; at: string;
  lessonId?: string | null; courseId?: string | null;
  card?: ActivityCardData | null;
}
export interface CodingScore {
  success: boolean; badges: CodingBadge[];
  /** All coins earned from coding: Code Arena, lesson coding exercises and the weekly challenge. */
  codingCoins: number;
  counts: Record<string, number>;
  history?: CodingCoinRow[]; submissions?: CodingSubmissionRow[];
  solved?: CodingSolvedRow[];
}
export const codingBadgesApi = {
  get: () => apiClient.get<CodingScore>('/api/coding-badges').then((r) => r.data),
};
