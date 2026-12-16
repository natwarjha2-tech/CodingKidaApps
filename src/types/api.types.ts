export interface ApiResponse<T = unknown> {
  success: boolean;
  message?: string;
  data?: T;
}

export interface EnrolledCourse {
  id: string;
  courseId: { _id?: string; id?: string } | string;
  title: string;
  icon: string;
  progressPercent: number;
  completedLessons: number;
  totalLessons: number;
  // Real durations (seconds) from the dashboard route — used for accurate
  // "remaining time" instead of a per-lesson estimate. Optional for backward
  // compatibility with older cached responses.
  totalDurationSeconds?: number;
  completedDurationSeconds?: number;
  remainingDurationSeconds?: number;
}

export interface DashboardData {
  success: boolean;
  enrolledCount: number;
  enrolledCourses: EnrolledCourse[];
  lastWatched?: {
    courseId: string;
    courseTitle: string;
    courseIcon: string;
    moduleTitle: string;
    lessonTitle: string;
    progressPercent: number;
    moduleId?: string;
    lessonId?: string;
  };
}

export interface StudentProfile {
  id: string;
  name: string;
  email: string;
  phone?: string;
  avatarUrl?: string;
  studentName?: string;
  studentDob?: string;
  studentGrade?: string;
  studentGender?: string;
  studentSchool?: string;
  parentName?: string;
  parentEmail?: string;
  parentContact?: string;
}

export interface CoinTransaction {
  id?: string;
  type: 'EARNED' | 'SPENT';
  coins: number;
  reason: string;
  createdAt: string;
  // Course → Module → Lesson hierarchy (present for quiz-reward transactions;
  // null for referral / coupon / coding — those fall back to `reason`).
  courseTitle?: string | null;
  moduleTitle?: string | null;
  lessonTitle?: string | null;
}

export interface CoinsData {
  success: boolean;
  totalCoins: number;
  transactions: CoinTransaction[];
  /** ISO date to pass as `before` for the next (older) page; null/absent = no more. */
  nextCursor?: string | null;
}

export interface Achievement {
  id: string;
  title: string;
  // Quiz: 'super-master' | 'master' | 'pro'. Coding: 'coding-gold' ... 'weekly-solver'.
  badgeType: string;
  lessonId?: string;
  lessonTitle?: string;
  moduleTitle?: string;
  courseId?: string;
  courseTitle?: string;
  score?: number;
  rank?: number | null;
  studentName?: string;
  instructor?: string;
  earnedAt?: string;
  createdAt: string;
}
