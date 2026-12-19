import { useState, useEffect, useMemo, useCallback } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, ActivityIndicator, Modal, Pressable } from 'react-native';
import { studentApi, type DayActivity } from '@/api/student.api';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useDashboard, useCoins, useWeeklyStreakCount, useCodingScore } from '@/hooks';
import { achievementsApi, weeklyStreakApi, coinsApi, coursesApi } from '@/api';
import { AttendanceService } from '@/services';
import { localDayKey } from '@/services/attendance.service';
import { coinReasonText } from '@/utils/coinTx.util';
import { achievementCard, coinCard, medalIcon } from '@/utils/activityCard.util';
import { ActivityCard, activityWhen } from '@/components/common/ActivityCard';
import { useAuthStore } from '@/store';
import { ParentReportCard } from '@/components/report/ParentReportCard';
import { currentWeekLabel } from '@/utils/weeklyReport.util';
import { LightColors as Colors, type Theme, useAppTheme, useThemedStyles } from '@/theme';
import type { Achievement, CoinTransaction, CourseDetail } from '@/types';

type ReportTab = 'overview' | 'earned' | 'learning';

/** One achievement as the shared card (same look as My Achievements). */
function AchievementItem({ achievement }: { achievement: Achievement }) {
  return (
    <ActivityCard
      card={achievementCard(achievement)}
      when={`Earned on ${activityWhen(achievement.earnedAt || achievement.createdAt, false)}`}
    />
  );
}

const badgeEmoji: Record<string, string> = {
  'super-master': '🥇',
  master: '🥈',
  pro: '🥉',
};

const badgeLabel: Record<string, string> = {
  'super-master': 'Quiz Gold',
  master: 'Quiz Silver',
  pro: 'Quiz Bronze',
};

// Gentle daily coding goal for the day-detail progress meter (mirrors desktop CK_DAY_GOAL_MINS).
const DAY_GOAL_MINS = 20;

// Build the day-detail content (mirrors desktop showDayDetail effort tiers).
function buildDayDetail(dateKey: string, mins: number, opens: number, mode: 'past' | 'future') {
  const [y, mo, d] = dateKey.split('-').map(Number);
  const dateObj = new Date(y, mo - 1, d);
  const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const monthsShort = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const title = `${weekdays[dateObj.getDay()]}, ${monthsShort[mo - 1]} ${d}`;

  if (mode === 'future') {
    return {
      emoji: '📅', accent: '#7C3AED', title, badge: 'Plan a coding session!',
      message: `This day is coming up. Set a goal to code for at least ${DAY_GOAL_MINS} minutes and keep your streak strong! 🚀`,
      showStats: false, mins, opens, pct: 0,
    };
  }
  if (mins <= 0) {
    return {
      emoji: '😴', accent: '#5C6478', title, badge: 'No coding this day',
      message: 'Every day counts! Jump back in and earn coins, badges and keep your streak alive. 💪',
      showStats: false, mins, opens, pct: 0,
    };
  }
  let emoji: string, badge: string, accent: string, message: string;
  if (mins < 15) { emoji = '🌱'; badge = 'Nice start!'; accent = '#7C3AED'; message = "You showed up and learned — that's what matters. Keep it up!"; }
  else if (mins < 30) { emoji = '🔥'; badge = 'Great focus!'; accent = '#a855f7'; message = "Awesome focus today. You're building a strong coding habit!"; }
  else { emoji = '🚀'; badge = 'Coding superstar!'; accent = '#ec4899'; message = "Incredible effort! You're a true CodingKida superstar today!"; }
  const pct = Math.min(100, Math.round((mins / DAY_GOAL_MINS) * 100));
  return { emoji, accent, title, badge, message, showStats: true, mins, opens, pct };
}

const fmtClock = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
};

function DaySection({ title, count, empty, children }: { title: string; count: number; empty: string; children: React.ReactNode }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.daySection}>
      <Text style={styles.daySectionTitle}>{title}{count > 0 ? ` (${count})` : ''}</Text>
      {count === 0 ? <Text style={styles.dayEmpty}>{empty}</Text> : children}
    </View>
  );
}

function DayRow({ main, sub, extra, right }: { main: string; sub?: string; extra?: string; right?: string }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.dayRow}>
      <View style={{ flex: 1 }}>
        <Text style={styles.dayRowMain} numberOfLines={2}>{main}</Text>
        {!!sub && <Text style={styles.dayRowSub} numberOfLines={2}>{sub}</Text>}
        {!!extra && <Text style={styles.dayRowSub} numberOfLines={2}>{extra}</Text>}
      </View>
      {!!right && <Text style={styles.dayRowRight}>{right}</Text>}
    </View>
  );
}

export default function MyReportScreen() {
  const TH = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const Colors = TH.colors;
  const queryClient = useQueryClient();
  const { data: dashData, isLoading: dashLoading } = useDashboard();
  const { data: coinsData, isLoading: coinsLoading } = useCoins();
  const { data: streakCount } = useWeeklyStreakCount();
  const [todayMins, setTodayMins] = useState(0);
  const [calendarDays, setCalendarDays] = useState<{ date: string; day: number; mins: number; active: boolean; isToday: boolean }[]>([]);
  // Full server-backed history (join → now), used to render ALL months.
  const [fullHistory, setFullHistory] = useState<{ joinedAt: string | null; byDate: Record<string, number> }>({ joinedAt: null, byDate: {} });
  // Absolute month index (year*12 + month) currently shown in the calendar.
  // null = not yet initialised → defaults to the current month on first render.
  const [calViewAbs, setCalViewAbs] = useState<number | null>(null);
  const [selectedBadgeType, setSelectedBadgeType] = useState<string | null>(null);
  const [reportTab, setReportTab] = useState<ReportTab>('overview');
  const [refreshing, setRefreshing] = useState(false);
  // Calendar day-detail popup (mirrors desktop showDayDetail)
  const [dayDetail, setDayDetail] = useState<ReturnType<typeof buildDayDetail> | null>(null);
  // What was actually done that day (lessons, quizzes, exercises, coins) — from the server.
  const [dayActivity, setDayActivity] = useState<DayActivity | null>(null);
  const [dayActivityLoading, setDayActivityLoading] = useState(false);
  const closeDay = useCallback(() => { setDayDetail(null); setDayActivity(null); setDayActivityLoading(false); }, []);

  // Course Progress — expandable dropdown that reveals modules and the completed
  // lessons inside each. Course detail (modules + completedLessons) is fetched
  // lazily on first expand and cached in-memory so a re-expand is instant.
  const [expandedCourseId, setExpandedCourseId] = useState<string | null>(null);
  const [courseDetails, setCourseDetails] = useState<Record<string, CourseDetail>>({});
  const [courseDetailLoading, setCourseDetailLoading] = useState<string | null>(null);

  const toggleCourseExpand = useCallback(async (courseId: string) => {
    // Collapse if already open.
    if (expandedCourseId === courseId) {
      setExpandedCourseId(null);
      return;
    }
    setExpandedCourseId(courseId);
    // Fetch detail once; reuse the react-query cache used by the course screen.
    if (!courseDetails[courseId]) {
      setCourseDetailLoading(courseId);
      try {
        const res = await queryClient.fetchQuery({
          queryKey: ['course', courseId],
          queryFn: () => coursesApi.getById(courseId),
          staleTime: 1000 * 60 * 2,
        });
        if (res?.success && res.course) {
          setCourseDetails((prev) => ({ ...prev, [courseId]: res.course }));
        }
      } catch {
        // Silent — the dropdown will show a friendly "couldn't load" message.
      } finally {
        setCourseDetailLoading(null);
      }
    }
  }, [expandedCourseId, courseDetails, queryClient]);

  // Open the per-day detail popup with real attendance data.
  // Open the per-day popup. Everything in it (time, times opened, lessons,
  // quizzes, exercises, coins) comes from the server — the same data the
  // desktop app and the weekly parent report use.
  const openDayDetail = useCallback(async (dateKey: string) => {
    const mode: 'past' | 'future' = dateKey > localDayKey() ? 'future' : 'past';
    if (mode === 'future') {
      setDayActivity(null);
      setDayDetail(buildDayDetail(dateKey, 0, 0, 'future'));
      return;
    }
    const cached = await AttendanceService.getDayDetail(dateKey);
    setDayDetail(buildDayDetail(dateKey, cached.mins, cached.opens, 'past'));
    setDayActivity(null);
    setDayActivityLoading(true);
    try {
      await AttendanceService.flush(false);
      const res = await studentApi.getActivity(dateKey);
      const day = res.days?.[0] ?? null;
      setDayActivity(day);
      if (day) setDayDetail(buildDayDetail(dateKey, day.minutes, day.sessions, 'past'));
    } catch {
      // Best effort: the popup keeps the time summary it already shows.
    } finally {
      setDayActivityLoading(false);
    }
  }, []);

  // Reload attendance data (also used by refresh). Sends this session's minutes
  // first, then reads everything from the server.
  const loadAttendance = useCallback(async () => {
    try { await AttendanceService.flush(false); } catch { /* ignore */ }
    AttendanceService.getTodayMins().then(setTodayMins);
    AttendanceService.getLast30Days().then(setCalendarDays);
    AttendanceService.getFullHistory().then(setFullHistory).catch(() => {});
  }, []);

  // Manual refresh — unified: refresh the ENTIRE app (all queries) + reload
  // local attendance. Same one-button behaviour as everywhere else.
  const handleRefresh = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await queryClient.invalidateQueries(); // ALL queries → whole app fresh
      loadAttendance();
    } finally {
      setRefreshing(false);
    }
  }, [refreshing, queryClient, loadAttendance]);

  // Achievements
  const { data: achievementsData, isLoading: achievementsLoading } = useQuery({
    queryKey: ['achievements'],
    queryFn: () => achievementsApi.get(),
    staleTime: 1000 * 60 * 5,
  });

  // Weekly Streak full data
  const enrolled = dashData?.enrolledCourses ?? [];
  const courseIds = enrolled.map((c) => c.id);

  const { data: streakData, isLoading: streakLoading } = useQuery({
    queryKey: ['streak-history', courseIds],
    queryFn: async () => {
      if (courseIds.length === 0) return { streaks: [] as any[], completedCount: 0 };
      const results = await Promise.allSettled(
        enrolled.map((course) =>
          weeklyStreakApi.getByCourse(course.id).then((res) => ({
            courseTitle: course.title,
            streaks: res.streaks ?? [],
            completedCount: res.completedCount ?? 0,
          }))
        )
      );
      let allStreaks: any[] = [];
      let totalCompleted = 0;
      for (const result of results) {
        if (result.status === 'fulfilled') {
          totalCompleted += result.value.completedCount;
          for (const streak of result.value.streaks) {
            allStreaks.push({
              id: streak.id,
              title: streak.title,
              weekNumber: streak.weekNumber,
              completed: streak.completed,
              courseTitle: result.value.courseTitle,
            });
          }
        }
      }
      return { streaks: allStreaks, completedCount: totalCompleted };
    },
    enabled: courseIds.length > 0,
    staleTime: 1000 * 60 * 5,
  });

  // Coins full transaction data
  const { data: coinsFullData, isLoading: coinsFullLoading } = useQuery({
    queryKey: ['coins'],
    queryFn: () => coinsApi.get(),
    staleTime: 1000 * 60 * 2,
  });

  const isLoading = dashLoading || coinsLoading;

  // Load attendance data
  useEffect(() => {
    loadAttendance();
  }, [loadAttendance]);

  const enrolledCourses = dashData?.enrolledCourses ?? [];
  const totalEnrolled = dashData?.enrolledCount ?? enrolledCourses.length;
  const totalCoins = coinsFullData?.totalCoins ?? coinsData?.totalCoins ?? 0;
  const transactions = coinsFullData?.transactions ?? [];

  // Calculate stats
  const totalVideosWatched = enrolledCourses.reduce(
    (sum, c) => sum + (c.completedLessons ?? 0),
    0
  );

  // KPI: learning-time display — real minutes; show a dash for genuinely-zero
  // activity instead of a misleading "0 min" (mirrors desktop _spFmtTime).
  const fmtKpiTime = useCallback((mins: number) => (!mins || mins <= 0 ? '—' : AttendanceService.formatMins(mins)), []);

  // Monthly calendars (mirrors desktop _renderParentReport all-months view):
  // Build ONE Mon-first grid per month from the student's JOIN month → the
  // current month (newest first). Per-day minutes come from the merged
  // server+local history (join→now); falls back to the last-30 local records
  // and current month when no server history is available yet.
  // Merged per-day minutes (server history + local last-30, MAX per day) and the
  // navigable month bounds. minAbs = signup month (or 12 months back if unknown);
  // curAbs = current month. Used by the single-month navigable calendar below.
  const calData = useMemo(() => {
    const today = new Date();
    const curYear = today.getFullYear();
    const curMonth = today.getMonth(); // 0-based
    const curAbs = curYear * 12 + curMonth;
    const todayKey = `${curYear}-${String(curMonth + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    // Merge full-history byDate with last-30 local records (MAX minutes/day).
    const byDate: Record<string, number> = { ...(fullHistory.byDate || {}) };
    for (const rec of calendarDays) {
      if (!rec || !rec.date) continue;
      const prev = byDate[rec.date] || 0;
      if ((rec.mins || 0) > prev) byDate[rec.date] = rec.mins || 0;
    }

    // Earliest navigable month: default 12 months back, then raise to the SIGNUP
    // month if the server told us (so a new student can't page into empty months
    // before they joined). Never above the current month.
    let minAbs = curAbs - 11;
    const joinSrc = fullHistory.joinedAt || Object.keys(byDate).sort()[0] || null;
    if (joinSrc) {
      const jd = new Date(joinSrc);
      if (!isNaN(jd.getTime())) {
        const joinAbs = jd.getFullYear() * 12 + jd.getMonth();
        if (joinAbs > minAbs && joinAbs <= curAbs) minAbs = joinAbs;
      }
    }
    if (minAbs > curAbs) minAbs = curAbs;

    return { byDate, curAbs, minAbs, todayKey };
  }, [calendarDays, fullHistory]);

  // "This Week" = Monday → today, added up from the SAME per-day minutes the
  // calendar below shows. The card, the calendar and the weekly report sent to
  // the parent therefore always agree (before, the card used a rolling 7 days).
  const { weekMins, weekActiveDays } = useMemo(() => {
    const now = new Date();
    const back = now.getDay() === 0 ? 6 : now.getDay() - 1; // days since Monday
    let mins = 0;
    let days = 0;
    for (let i = back; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const m = calData.byDate[key] || 0;
      mins += m;
      if (m > 0) days += 1;
    }
    return { weekMins: mins, weekActiveDays: days };
  }, [calData]);

  // Clamp the viewed month into [minAbs, curAbs] and default to the current month.
  const viewAbs = useMemo(() => {
    const def = calData.curAbs;
    let v = calViewAbs == null ? def : calViewAbs;
    if (v > calData.curAbs) v = calData.curAbs;
    if (v < calData.minAbs) v = calData.minAbs;
    return v;
  }, [calViewAbs, calData]);

  // Build the single month currently in view.
  const viewedMonth = useMemo(() => {
    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const y = Math.floor(viewAbs / 12);
    const m = viewAbs - y * 12;
    const { byDate, todayKey } = calData;

    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const firstDow = new Date(y, m, 1).getDay();        // 0=Sun
    const startPad = firstDow === 0 ? 6 : firstDow - 1; // Mon-first offset

    type Cell = { key: string; day: number; mins: number; active: boolean; isToday: boolean; isFuture: boolean; intensity: number } | null;
    const cells: Cell[] = [];
    for (let i = 0; i < startPad; i++) cells.push(null);
    let monthActiveDays = 0;
    for (let d = 1; d <= daysInMonth; d++) {
      const dateKey = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const mins = byDate[dateKey] || 0;
      const active = mins > 0;
      const isToday = dateKey === todayKey;
      const isFuture = dateKey > todayKey;
      if (active && !isFuture) monthActiveDays++;
      const intensity = mins === 0 ? 0 : mins < 15 ? 0.3 : mins < 30 ? 0.6 : 1;
      cells.push({ key: dateKey, day: d, mins, active, isToday, isFuture, intensity });
    }
    return { key: `${y}-${m}`, monthLabel: `${monthNames[m]} ${y}`, monthActiveDays, daysInMonth, cells };
  }, [viewAbs, calData]);

  const atOldestMonth = viewAbs <= calData.minAbs;
  const atNewestMonth = viewAbs >= calData.curAbs;
  const navCalMonth = useCallback((delta: number) => {
    setCalViewAbs(() => {
      let next = viewAbs + delta;
      if (next < calData.minAbs) next = calData.minAbs;
      if (next > calData.curAbs) next = calData.curAbs;
      return next;
    });
  }, [viewAbs, calData]);

  // Achievements grouped by badge type
  const achievements: Achievement[] = achievementsData?.achievements ?? [];
  const badgeCounts: Record<string, number> = {
    'super-master': 0,
    master: 0,
    pro: 0,
  };
  for (const a of achievements) {
    if (badgeCounts[a.badgeType] !== undefined) {
      badgeCounts[a.badgeType]++;
    }
  }

  // Filtered achievements for selected badge
  const filteredAchievements = selectedBadgeType
    ? achievements.filter((a) => a.badgeType === selectedBadgeType)
    : [];

  // Streak data
  const streaks = streakData?.streaks ?? [];
  const streakCompletedCount = streakData?.completedCount ?? streakCount ?? 0;

  // ── Motivation + Next Coding Mission (mirrors desktop _renderParentReport) ──
  const motivation = useMemo(() => {
    const cal = calendarDays; // oldest → newest (last 30)
    const today = new Date();
    const dow = today.getDay();               // 0=Sun..6=Sat
    const mondayOffset = dow === 0 ? 6 : dow - 1;

    // This week = last (mondayOffset+1) days; Last week = 7 days before that
    const thisWeekSlice = cal.slice(-(mondayOffset + 1));
    const lastWeekSlice = cal.slice(-(mondayOffset + 8), -(mondayOffset + 1));
    const thisWeekDays = thisWeekSlice.filter((d) => d.active).length;
    const lastWeekDays = lastWeekSlice.filter((d) => d.active).length;

    // Best week (group all 30 into weeks of 7)
    let bestWeekDays = 0;
    for (let i = 0; i < cal.length; i += 7) {
      const w = cal.slice(i, i + 7).filter((d) => d.active).length;
      if (w > bestWeekDays) bestWeekDays = w;
    }

    let icon = '🌱', title = 'Ready for this week\u2019s mission?', text = 'Start a coding session and keep your journey moving!';
    if (thisWeekDays > 0 && thisWeekDays <= 2) {
      icon = '🚀'; title = 'You\u2019re getting started!'; text = `You've coded ${thisWeekDays} day${thisWeekDays > 1 ? 's' : ''} this week. Keep the momentum going!`;
    } else if (thisWeekDays >= 3 && thisWeekDays <= 4) {
      icon = '🔥'; title = 'You\u2019re on a roll!'; text = `${thisWeekDays} coding days this week! You're crushing it!`;
    } else if (thisWeekDays >= 5) {
      icon = '🏆'; title = 'Coding superstar!'; text = `${thisWeekDays} days of coding this week — incredible consistency!`;
    }
    if (thisWeekDays > 0 && thisWeekDays > lastWeekDays && thisWeekDays >= bestWeekDays) {
      icon = '🎉'; title = 'NEW RECORD!'; text = `You just had your strongest learning week! ${thisWeekDays} days of pure coding! 🚀`;
    }

    // Next mission: beat last week OR do one more day (cap 7)
    let nextGoal = Math.min(Math.max(lastWeekDays + 1, thisWeekDays + 1), 7);
    const remaining = Math.max(nextGoal - thisWeekDays, 0);
    const missionText = remaining === 0
      ? 'Goal reached! You\u2019re amazing! 🎉'
      : remaining === 1 ? 'One more coding session! 🚀' : `${remaining} more days to beat your best!`;
    const missionSub = thisWeekDays >= nextGoal ? 'Keep your streak alive!' : 'Beat your best week!';
    const missionProgress = nextGoal > 0 ? Math.min(Math.round((thisWeekDays / nextGoal) * 100), 100) : 100;

    return { icon, title, text, thisWeekDays, nextGoal, missionText, missionSub, missionProgress };
  }, [calendarDays]);

  // ── Weekly report for parents (WhatsApp). Code Arena numbers come from the server. ──
  const authName = useAuthStore((s) => s.user?.name);
  // Code Arena numbers from the server (same on every device).
  const { data: codingScore } = useCodingScore();
  const arena = useMemo(
    () => (codingScore ? { coins: codingScore.codingCoins ?? 0, solved: codingScore.solved?.length ?? 0 } : null),
    [codingScore],
  );

  const parentReport = useMemo(() => ({
    weekLabel: currentWeekLabel(),
    weekTime: fmtKpiTime(weekMins),
    activeDays: weekActiveDays,
    weeklyStreak: streakCompletedCount,
    lessonsCompleted: totalVideosWatched,
    coins: totalCoins,
    achievements: achievements.length,
    courses: enrolledCourses.map((c) => ({
      title: c.title,
      percent: Math.round(c.progressPercent ?? 0),
      done: c.completedLessons ?? 0,
      total: c.totalLessons ?? 0,
    })),
    codeArena: arena,
    motivation: `${motivation.title} ${motivation.text}`,
  }), [weekMins, weekActiveDays, streakCompletedCount, totalVideosWatched, totalCoins, achievements.length, enrolledCourses, arena, motivation, fmtKpiTime]);

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.backBtn}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>📊 My Report</Text>
        <View style={styles.headerActions}>
          {/* Refresh — pulls latest report data */}
          <TouchableOpacity onPress={handleRefresh} disabled={refreshing} style={styles.headerActionBtn}>
            <Text style={{ color: refreshing ? Colors.muted : Colors.primary, fontSize: 14, fontWeight: '600' }}>
              {refreshing ? '⏳' : '🔄'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Report tab bar — 3 fixed tabs, always all visible */}
      {!isLoading && (
        <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: Colors.border, paddingHorizontal: 12, paddingVertical: 6 }}>
          {([
            ['overview', '📊 Overview'],
            ['earned',    '🏅 Earned'],
            ['learning', '📚 Course Progress'],
          ] as [ReportTab, string][]).map(([k, label]) => (
            <TouchableOpacity
              key={k}
              style={{
                flex: 1, alignItems: 'center', paddingVertical: 8,
                borderRadius: 20, borderWidth: 1, marginHorizontal: 3,
                borderColor: reportTab === k ? Colors.primary : Colors.border,
                backgroundColor: reportTab === k ? Colors.primary : 'rgba(255,255,255,0.04)',
              }}
              onPress={() => setReportTab(k)}
              activeOpacity={0.8}
            >
              <Text style={{ color: reportTab === k ? '#fff' : Colors.muted, fontSize: 12, fontWeight: '700' }} numberOfLines={1}>
                {label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        {isLoading ? (
          <View style={styles.loadingState}>
            <ActivityIndicator color={Colors.primary} size="large" />
            <Text style={styles.loadingText}>Loading report...</Text>
          </View>
        ) : (
          <>
            {reportTab === 'overview' && <>
            {/* ─── 4 KPI cards row (mirrors desktop _renderParentReport) ─── */}
            <View style={styles.kpiGrid}>
              {/* Clickable → opens the enrolled-courses list */}
              <TouchableOpacity style={[styles.kpiCard, { borderColor: TH.line('#8B5CF640') }]} activeOpacity={0.7} onPress={() => router.push('/enrolled-courses')}>
                <View style={[styles.kpiIcon, { backgroundColor: TH.bg('#8B5CF618') }]}><Text style={styles.kpiEmoji}>📚</Text></View>
                <View style={styles.kpiBody}>
                  <Text style={styles.kpiValue}>{totalEnrolled}</Text>
                  <Text style={styles.kpiLabel}>Courses Enrolled</Text>
                  <Text style={styles.kpiSub}>view all →</Text>
                </View>
              </TouchableOpacity>
              {/* Clickable → opens the completed-videos list */}
              <TouchableOpacity style={[styles.kpiCard, { borderColor: TH.line('#22C55E40') }]} activeOpacity={0.7} onPress={() => router.push('/completed-videos')}>
                <View style={[styles.kpiIcon, { backgroundColor: TH.bg('#22C55E18') }]}><Text style={styles.kpiEmoji}>✅</Text></View>
                <View style={styles.kpiBody}>
                  <Text style={styles.kpiValue}>{totalVideosWatched}</Text>
                  <Text style={styles.kpiLabel}>Lessons Completed</Text>
                  <Text style={styles.kpiSub}>view all →</Text>
                </View>
              </TouchableOpacity>
              <View style={[styles.kpiCard, { borderColor: TH.line('#F59E0B40') }]}>
                <View style={[styles.kpiIcon, { backgroundColor: TH.bg('#F59E0B18') }]}><Text style={styles.kpiEmoji}>⏱</Text></View>
                <View style={styles.kpiBody}>
                  <Text style={styles.kpiValue}>{fmtKpiTime(todayMins)}</Text>
                  <Text style={styles.kpiLabel}>Today</Text>
                  <Text style={styles.kpiSub}>{todayMins > 0 ? 'learning time' : 'no activity yet'}</Text>
                </View>
              </View>
              <View style={[styles.kpiCard, { borderColor: TH.line('#EC489940') }]}>
                <View style={[styles.kpiIcon, { backgroundColor: TH.bg('#EC489918') }]}><Text style={styles.kpiEmoji}>📅</Text></View>
                <View style={styles.kpiBody}>
                  <Text style={styles.kpiValue}>{fmtKpiTime(weekMins)}</Text>
                  <Text style={styles.kpiLabel}>This Week</Text>
                  <Text style={styles.kpiSub}>{weekActiveDays} active days / 7</Text>
                </View>
              </View>
            </View>

            {/* ─── Your Coding Journey — single month, ‹ › navigable (Teams-style) ─── */}
            <View style={styles.calendarSection}>
              <Text style={styles.calendarTitle}>🗓 Your Coding Journey</Text>

              <View style={styles.calBox}>
                {/* Nav header: ‹ prev   Month Year   next › */}
                <View style={styles.calNavRow}>
                  <TouchableOpacity
                    activeOpacity={0.7}
                    disabled={atOldestMonth}
                    onPress={() => navCalMonth(-1)}
                    style={[styles.calNavBtn, atOldestMonth && styles.calNavBtnDisabled]}
                  >
                    <Text style={[styles.calNavArrow, atOldestMonth && styles.calNavArrowDisabled]}>‹</Text>
                  </TouchableOpacity>

                  <View style={styles.calNavCenter}>
                    <Text style={styles.calNavMonth}>{viewedMonth.monthLabel}</Text>
                    <Text style={styles.calNavActive}>
                      {viewedMonth.monthActiveDays} active day{viewedMonth.monthActiveDays === 1 ? '' : 's'}
                    </Text>
                  </View>

                  <TouchableOpacity
                    activeOpacity={0.7}
                    disabled={atNewestMonth}
                    onPress={() => navCalMonth(1)}
                    style={[styles.calNavBtn, atNewestMonth && styles.calNavBtnDisabled]}
                  >
                    <Text style={[styles.calNavArrow, atNewestMonth && styles.calNavArrowDisabled]}>›</Text>
                  </TouchableOpacity>
                </View>

                {/* Weekday header (Mon-first) */}
                <View style={styles.calWeekRow}>
                  {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                    <Text key={d} style={styles.calWeekday}>{d}</Text>
                  ))}
                </View>

                {/* Month grid */}
                <View style={styles.calGrid}>
                  {viewedMonth.cells.map((cell, idx) => {
                    if (!cell) return <View key={`${viewedMonth.key}-pad-${idx}`} style={styles.calCellPad} />;
                    // Colour tiers (mirrors desktop): inactive / Started / Focused / On Fire.
                    let bg: string = Colors.card2, borderColor: string = Colors.border, textColor: string = Colors.muted;
                    if (cell.active && cell.intensity <= 0.3) { bg = 'rgba(124,58,237,0.20)'; borderColor = 'rgba(124,58,237,0.35)'; textColor = '#6D28D9'; }
                    else if (cell.active && cell.intensity <= 0.6) { bg = '#7C3AED'; borderColor = 'rgba(168,85,247,0.5)'; textColor = '#fff'; }
                    else if (cell.active) { bg = '#A855F7'; borderColor = 'rgba(236,72,153,0.5)'; textColor = '#fff'; }
                    if (cell.isFuture) { bg = 'rgba(255,255,255,0.02)'; borderColor = 'rgba(139,92,246,0.15)'; textColor = Colors.muted; }
                    return (
                      <TouchableOpacity
                        key={cell.key}
                        activeOpacity={0.7}
                        onPress={() => openDayDetail(cell.key)}
                        style={[
                          styles.calCell,
                          { backgroundColor: bg, borderColor: cell.isToday ? '#7C3AED' : borderColor, borderWidth: cell.isToday ? 2 : 1 },
                        ]}
                      >
                        <Text style={[styles.calCellText, { color: TH.fg(cell.isToday ? '#7C3AED' : textColor), fontWeight: cell.isToday || cell.active ? '700' : '500' }]}>
                          {cell.day}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {/* Legend */}
              <View style={styles.calLegend}>
                <View style={styles.calLegendItem}><View style={[styles.calLegendDot, { backgroundColor: Colors.card2, borderWidth: 1, borderColor: Colors.border }]} /><Text style={styles.calLegendText}>Inactive</Text></View>
                <View style={styles.calLegendItem}><View style={[styles.calLegendDot, { backgroundColor: TH.bg('rgba(124,58,237,0.35)') }]} /><Text style={styles.calLegendText}>Started</Text></View>
                <View style={styles.calLegendItem}><View style={[styles.calLegendDot, { backgroundColor: TH.bg('#7C3AED') }]} /><Text style={styles.calLegendText}>Focused</Text></View>
                <View style={styles.calLegendItem}><View style={[styles.calLegendDot, { backgroundColor: TH.bg('#A855F7') }]} /><Text style={styles.calLegendText}>On Fire</Text></View>
              </View>
            </View>
            </>}

            {reportTab === 'overview' && <>
            {/* Motivation + Next Coding Mission (mirrors desktop) */}
            <View style={styles.motivCard}>
              <View style={styles.motivRow}>
                <Text style={styles.motivIcon}>{motivation.icon}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.motivTitle}>{motivation.title}</Text>
                  <Text style={styles.motivText}>{motivation.text}</Text>
                </View>
              </View>
              {/* This Week progress */}
              <View style={styles.motivWeekBox}>
                <View style={styles.motivWeekHead}>
                  <Text style={styles.motivWeekLabel}>This Week</Text>
                  <Text style={styles.motivWeekVal}>{motivation.thisWeekDays} / 7 days</Text>
                </View>
                <View style={styles.motivBarBg}>
                  <View style={[styles.motivBarFill, { width: `${Math.round((motivation.thisWeekDays / 7) * 100)}%` }]} />
                </View>
              </View>
            </View>

            {/* Weekly report → parent's WhatsApp */}
            <ParentReportCard report={parentReport} fallbackName={authName || ''} />
            </>}

            {reportTab === 'earned' && <>
            {/* ═══════════ ACHIEVEMENTS SECTION ═══════════ */}
            <Text style={styles.sectionTitle}>🏆 Recent Achievement</Text>
            {achievementsLoading ? (
              <ActivityIndicator color={Colors.primary} style={{ marginVertical: 16 }} />
            ) : achievements.length === 0 ? (
              <View style={styles.emptyState}>
                <Text style={styles.emptyEmoji}>🏆</Text>
                <Text style={styles.emptyTitle}>No achievements yet</Text>
                <Text style={styles.emptyText}>Complete quizzes to earn badges!</Text>
              </View>
            ) : (
              <>
                {/* 3 Badge Cards */}
                <View style={styles.badgeGrid}>
                  {(['super-master', 'master', 'pro'] as const).map((type) => (
                    <TouchableOpacity
                      key={type}
                      style={[
                        styles.badgeCard,
                        selectedBadgeType === type && styles.badgeCardActive,
                      ]}
                      onPress={() => setSelectedBadgeType(selectedBadgeType === type ? null : type)}
                      activeOpacity={0.7}
                    >
                      <Text style={styles.badgeCardEmoji}>{badgeEmoji[type]}</Text>
                      <Text style={styles.badgeCardCount}>{badgeCounts[type]}</Text>
                      <Text style={styles.badgeCardLabel}>{badgeLabel[type]}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {/* Show only LAST achievement (most recent) */}
                {!selectedBadgeType && achievements.length > 0 && (
                  <AchievementItem achievement={achievements[0]} />
                )}

                {/* Filtered badge details (when badge card tapped) */}
                {selectedBadgeType && (
                  <View style={styles.badgeDetailSection}>
                    <Text style={styles.badgeDetailTitle}>
                      {badgeEmoji[selectedBadgeType]} {badgeLabel[selectedBadgeType]} Badges ({filteredAchievements.length})
                    </Text>
                    {filteredAchievements.length === 0 ? (
                      <Text style={styles.badgeDetailEmpty}>No {badgeLabel[selectedBadgeType]} badges earned yet.</Text>
                    ) : (
                      filteredAchievements.slice(0, 3).map((achievement) => (
                        <AchievementItem key={achievement.id} achievement={achievement} />
                      ))
                    )}
                  </View>
                )}
              </>
            )}

            </>}

            {reportTab === 'earned' && <>
            {/* ═══════════ MY COINS SECTION ═══════════ */}
            <Text style={[styles.sectionTitle, { marginTop: 24 }]}>🪙 My Coins</Text>
            {coinsFullLoading ? (
              <ActivityIndicator color={Colors.primary} style={{ marginVertical: 16 }} />
            ) : (
              <>
                <View style={styles.coinsSummary}>
                  <Text style={styles.coinsSummaryValue}>{totalCoins}</Text>
                  <Text style={styles.coinsSummaryLabel}>Total Coins Earned</Text>
                  <Text style={styles.coinsFooter}>Redeem your coins for rewards in CK Mall</Text>
                </View>

                {/* Transactions */}
                <Text style={styles.subsectionTitle}>Recent Rewards</Text>
                {transactions.length === 0 ? (
                  <View style={styles.emptyState}>
                    <Text style={styles.emptyText}>No rewards yet. Solve quizzes and coding exercises to earn coins!</Text>
                  </View>
                ) : (
                  transactions.map((tx: CoinTransaction, i: number) => (
                    <ActivityCard key={tx.id ?? i} card={coinCard(tx)} when={activityWhen(tx.createdAt)} />
                  ))
                )}
              </>
            )}

            </>}

            {reportTab === 'learning' && <>
            {/* ═══════════ COURSE PROGRESS SECTION ═══════════ */}
            <Text style={[styles.sectionTitle, { marginTop: 24 }]}>Course Progress</Text>
            {enrolledCourses.length === 0 ? (
              <View style={styles.emptyState}>
                <Text style={styles.emptyEmoji}>📖</Text>
                <Text style={styles.emptyTitle}>No courses enrolled</Text>
                <Text style={styles.emptyText}>Enroll in a course to see progress here.</Text>
              </View>
            ) : (
              enrolledCourses.map((course) => {
                const isExpanded = expandedCourseId === course.id;
                const detail = courseDetails[course.id];
                const completedSet = new Set(detail?.completedLessons ?? []);
                const isDetailLoading = courseDetailLoading === course.id;
                return (
                  <View key={course.id} style={styles.courseCard}>
                    {/* Tappable header — toggles the module/lesson dropdown */}
                    <TouchableOpacity activeOpacity={0.7} onPress={() => toggleCourseExpand(course.id)}>
                      <View style={styles.courseHeader}>
                        <Text style={styles.courseTitle} numberOfLines={1}>
                          {course.title}
                        </Text>
                        <Text style={styles.coursePercent}>{course.progressPercent}%</Text>
                      </View>
                      <View style={styles.progressBarBg}>
                        <View
                          style={[
                            styles.progressBarFill,
                            {
                              width: `${course.progressPercent}%`,
                              backgroundColor:
                                course.progressPercent >= 100
                                  ? Colors.success
                                  : course.progressPercent >= 50
                                  ? Colors.warning
                                  : Colors.primary,
                            },
                          ]}
                        />
                      </View>
                      <View style={styles.courseMetaRow}>
                        <Text style={styles.courseMeta}>
                          {course.completedLessons ?? 0} / {course.totalLessons ?? 0} lessons completed
                        </Text>
                        <Text style={styles.courseChevron}>{isExpanded ? '▲' : '▼'}</Text>
                      </View>
                    </TouchableOpacity>

                    {/* Dropdown: modules → completed lessons inside each */}
                    {isExpanded && (
                      <View style={styles.moduleDropdown}>
                        {isDetailLoading && !detail ? (
                          <ActivityIndicator color={Colors.primary} style={{ marginVertical: 12 }} />
                        ) : !detail || detail.modules.length === 0 ? (
                          <Text style={styles.moduleEmpty}>Couldn't load lessons. Tap again to retry.</Text>
                        ) : (
                          detail.modules.map((mod) => {
                            const modCompleted = mod.lessons.filter((l) => completedSet.has(l.id)).length;
                            return (
                              <View key={mod.id} style={styles.moduleBlock}>
                                <View style={styles.moduleHead}>
                                  <Text style={styles.moduleName} numberOfLines={1}>{mod.title}</Text>
                                  <Text style={styles.moduleCount}>
                                    {modCompleted}/{mod.lessons.length}
                                  </Text>
                                </View>
                                {mod.lessons.map((lesson) => {
                                  const done = completedSet.has(lesson.id);
                                  return (
                                    <TouchableOpacity
                                      key={lesson.id}
                                      style={styles.lessonRow}
                                      activeOpacity={0.7}
                                      onPress={() => router.push(`/course/${course.id}`)}
                                    >
                                      <Text style={[styles.lessonCheck, { color: done ? Colors.success : Colors.muted }]}>
                                        {done ? '✅' : '⬜'}
                                      </Text>
                                      <Text
                                        style={[styles.lessonName, done && styles.lessonNameDone]}
                                        numberOfLines={1}
                                      >
                                        {lesson.title}
                                      </Text>
                                      {done && <Text style={styles.lessonDoneTag}>Completed</Text>}
                                    </TouchableOpacity>
                                  );
                                })}
                              </View>
                            );
                          })
                        )}
                      </View>
                    )}
                  </View>
                );
              })
            )}

            </>}

            <View style={{ height: 32 }} />
          </>
        )}
      </ScrollView>

      {/* Day-detail popup (mirrors desktop showDayDetail) */}
      <Modal visible={!!dayDetail} transparent animationType="fade" onRequestClose={closeDay}>
        <View style={styles.dayOverlay}>
          {/* Tapping outside the card closes it; the card itself scrolls freely. */}
          <Pressable style={StyleSheet.absoluteFill} onPress={closeDay} />
          <View style={[styles.dayCard, { borderColor: `${dayDetail?.accent ?? Colors.primary}55` }]}>
            <ScrollView showsVerticalScrollIndicator contentContainerStyle={{ paddingBottom: 4 }}>
            {dayDetail && (
              <>
                <View style={styles.dayHead}>
                  <View style={styles.dayHeadLeft}>
                    <Text style={{ fontSize: 26 }}>{dayDetail.emoji}</Text>
                    <Text style={styles.dayTitle}>{dayDetail.title}</Text>
                  </View>
                  <TouchableOpacity style={styles.dayClose} onPress={closeDay}>
                    <Text style={styles.dayCloseText}>✕</Text>
                  </TouchableOpacity>
                </View>

                <Text style={[styles.dayBadge, { color: TH.fg(dayDetail.accent) }]}>{dayDetail.badge}</Text>

                {dayDetail.showStats && (
                  <>
                    <View style={styles.dayStatsRow}>
                      <View style={styles.dayStat}>
                        <Text style={styles.dayStatValue}>{AttendanceService.formatMins(dayDetail.mins)}</Text>
                        <Text style={styles.dayStatLabel}>🕒 Learning time</Text>
                      </View>
                      <View style={styles.dayStat}>
                        <Text style={styles.dayStatValue}>{dayDetail.opens}</Text>
                        <Text style={styles.dayStatLabel}>📲 Time{dayDetail.opens === 1 ? '' : 's'} opened</Text>
                      </View>
                    </View>
                    <View style={styles.dayGoalHead}>
                      <Text style={styles.dayGoalLabel}>Daily goal ({DAY_GOAL_MINS} min)</Text>
                      <Text style={[styles.dayGoalPct, { color: TH.fg(dayDetail.accent) }]}>{dayDetail.pct}%</Text>
                    </View>
                    <View style={styles.dayGoalTrack}>
                      <View style={[styles.dayGoalFill, { width: `${dayDetail.pct}%` as any, backgroundColor: dayDetail.accent }]} />
                    </View>
                  </>
                )}

                <Text style={styles.dayMessage}>{dayDetail.message}</Text>

                {dayActivityLoading && <ActivityIndicator color={Colors.primary} style={{ marginTop: 12 }} />}
                {dayActivity && (
                  <View style={styles.dayList}>
                    <DaySection title="📚 Lessons completed" empty="No lessons completed" count={dayActivity.lessons.length}>
                      {dayActivity.lessons.map((l, i) => (
                        <DayRow key={`l${i}`} main={l.title} sub={[l.course, l.module].filter(Boolean).join(' · ')} right={fmtClock(l.at)} />
                      ))}
                    </DaySection>
                    <DaySection title="📝 Quizzes" empty="No quizzes taken" count={dayActivity.quizzes.length}>
                      {dayActivity.quizzes.map((q, i) => (
                        <DayRow
                          key={`q${i}`}
                          main={q.lesson}
                          sub={[q.course, q.module].filter(Boolean).join(' · ')}
                          extra={`Score ${q.correct}/${q.total} · ${fmtClock(q.at)}`}
                          right={`${q.total ? Math.round((q.correct / q.total) * 100) : 0}%`}
                        />
                      ))}
                    </DaySection>
                    <DaySection title="💻 Coding exercises" empty="No exercises attempted" count={dayActivity.exercises.length}>
                      {dayActivity.exercises.map((e, i) => (
                        <DayRow
                          key={`e${i}`}
                          main={e.title}
                          sub={[e.course, e.module].filter(Boolean).join(' · ')}
                          extra={[e.lesson, e.language, `${e.attempts} attempt${e.attempts === 1 ? '' : 's'}`, fmtClock(e.at)].filter(Boolean).join(' · ')}
                          right={e.passed ? '✅ Passed' : '⏳ Not yet'}
                        />
                      ))}
                    </DaySection>
                    <DaySection title="🪙 Coins" empty="No coins earned" count={dayActivity.coins.length}>
                      {dayActivity.coins.map((c, i) => (
                        <DayRow
                          key={`c${i}`}
                          main={coinReasonText(c.type, c.text || c.reason)}
                          sub={[c.course, c.module].filter(Boolean).join(' · ')}
                          extra={[c.lesson, fmtClock(c.at)].filter(Boolean).join(' · ')}
                          right={`${c.type === 'EARNED' ? '+' : '-'}${c.coins}`}
                        />
                      ))}
                    </DaySection>
                    <DaySection title="🏅 Badges" empty="No badges earned" count={dayActivity.badges.length}>
                      {dayActivity.badges.map((b, i) => (
                        <DayRow
                          key={`b${i}`}
                          main={`${medalIcon(b.badgeType)} ${b.title}`}
                          sub={[b.course, b.module].filter(Boolean).join(' · ')}
                          extra={`${b.lesson} · ${fmtClock(b.at)}`}
                          right=""
                        />
                      ))}
                    </DaySection>
                  </View>
                )}
              </>
            )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const makeStyles = (t: Theme) => {
  const Colors = t.colors;
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border, backgroundColor: t.bg('#FFFFFF'),
  },
  backBtn: { color: t.fg('#1E2233'), fontSize: 24, fontWeight: '600', paddingRight: 12, minWidth: 32 },
  headerTitle: { color: t.fg('#1E2233'), fontSize: 18, fontWeight: '800' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerActionBtn: { paddingVertical: 4, paddingHorizontal: 2 },
  content: { padding: 16 },
  loadingState: { alignItems: 'center', padding: 60, gap: 12 },

  // Motivation + Next Mission
  motivCard: {
    backgroundColor: t.bg('rgba(139,92,246,0.06)'), borderWidth: 1, borderColor: t.line('rgba(139,92,246,0.15)'),
    borderRadius: 14, padding: 16, marginBottom: 12,
  },
  motivRow: { flexDirection: 'row', gap: 12, marginBottom: 12 },
  motivIcon: { fontSize: 26 },
  motivTitle: { color: t.fg('#1E2233'), fontSize: 15, fontWeight: '700', marginBottom: 3 },
  motivText: { color: t.fg('rgba(30,34,51,0.6)'), fontSize: 13, lineHeight: 19 },
  motivWeekBox: { backgroundColor: t.bg('rgba(139,92,246,0.06)'), borderRadius: 10, padding: 12 },
  motivWeekHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  motivWeekLabel: { color: Colors.muted, fontSize: 12, fontWeight: '600' },
  motivWeekVal: { color: t.fg('#6D28D9'), fontSize: 12, fontWeight: '700' },
  motivBarBg: { height: 5, backgroundColor: t.bg('rgba(15,23,42,0.072)'), borderRadius: 10, overflow: 'hidden' },
  motivBarFill: { height: 5, borderRadius: 10, backgroundColor: t.bg('#8b5cf6') },

  missionCard: {
    backgroundColor: t.bg('rgba(251,191,36,0.05)'), borderWidth: 1, borderColor: t.line('rgba(251,191,36,0.15)'),
    borderRadius: 14, padding: 16, marginBottom: 24,
  },
  missionLabel: { color: t.fg('#B45309'), fontSize: 12, fontWeight: '800', letterSpacing: 0.5, marginBottom: 4 },
  missionSub: { color: t.fg('rgba(30,34,51,0.45)'), fontSize: 12, marginBottom: 8 },
  missionText: { color: t.fg('rgba(30,34,51,0.85)'), fontSize: 15, fontWeight: '700', marginBottom: 10 },
  missionBarBg: { height: 7, backgroundColor: t.bg('rgba(15,23,42,0.072)'), borderRadius: 10, overflow: 'hidden', marginBottom: 5 },
  missionBarFill: { height: 7, borderRadius: 10, backgroundColor: t.bg('#fbbf24') },
  missionProgressText: { color: t.fg('rgba(30,34,51,0.35)'), fontSize: 12 },
  loadingText: { color: Colors.muted, fontSize: 15 },

  // Overall Progress
  overallCard: {
    backgroundColor: Colors.card2,
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  overallLabel: { color: t.fg('#1E2233'), fontSize: 16, fontWeight: '700', marginBottom: 16 },
  overallRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  progressCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: Colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: Colors.primary,
  },
  progressPercent: { color: Colors.primary, fontSize: 18, fontWeight: '800' },
  overallSubtext: { color: Colors.muted, fontSize: 14, marginBottom: 10 },
  progressBarBg: {
    height: 8,
    borderRadius: 4,
    backgroundColor: t.bg('rgba(15,23,42,0.096)'),
    overflow: 'hidden',
  },
  progressBarFill: {
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.primary,
  },

  // KPI cards row (desktop-parity)
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 20 },
  kpiCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    flexBasis: '47%', flexGrow: 1,
    backgroundColor: Colors.card2, borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: Colors.border,
  },
  kpiIcon: { width: 40, height: 40, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  kpiEmoji: { fontSize: 18 },
  kpiBody: { flex: 1 },
  kpiValue: { color: t.fg('#1E2233'), fontSize: 18, fontWeight: '800' },
  kpiLabel: { color: t.fg('#3F4659'), fontSize: 12, fontWeight: '600', marginTop: 1 },
  kpiSub: { color: Colors.muted, fontSize: 11.5, marginTop: 1 },

  // Calendar
  calendarSection: { marginBottom: 24 },
  calendarTitle: { color: t.fg('#1E2233'), fontSize: 15, fontWeight: '700', marginBottom: 12 },
  calendarMeta: { color: Colors.muted, fontSize: 13, marginBottom: 12 },

  // Monthly calendar (desktop-parity)
  calActiveStrip: {
    alignSelf: 'center', alignItems: 'center',
    backgroundColor: t.bg('rgba(139,92,246,0.06)'), borderWidth: 1, borderColor: t.line('rgba(139,92,246,0.12)'),
    borderRadius: 10, paddingVertical: 8, paddingHorizontal: 24, marginBottom: 14, minWidth: 150,
  },
  calActiveValue: { color: t.fg('#1E2233'), fontSize: 16, fontWeight: '800' },
  calActiveDenom: { color: Colors.muted, fontSize: 12, fontWeight: '500' },
  calActiveLabel: { color: Colors.muted, fontSize: 12, marginTop: 2 },
  calBox: {
    backgroundColor: t.bg('rgba(15,23,42,0.024)'), borderWidth: 1, borderColor: Colors.border,
    borderRadius: 14, padding: 14, marginBottom: 12,
  },
  calMonthHead: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10,
  },
  calMonthActive: { color: t.fg('#6D28D9'), fontSize: 13, fontWeight: '700' },
  calMonthLabel: { color: t.fg('#6B7285'), fontSize: 13, fontWeight: '600', letterSpacing: 0.5 },
  // Month navigation header (‹ prev   Month Year   next ›)
  calNavRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  calNavBtn: {
    width: 34, height: 34, borderRadius: 9, alignItems: 'center', justifyContent: 'center',
    backgroundColor: t.bg('rgba(124,58,237,0.15)'), borderWidth: 1, borderColor: t.line('rgba(124,58,237,0.3)'),
  },
  calNavBtnDisabled: { backgroundColor: t.bg('rgba(15,23,42,0.024)'), borderColor: t.line('rgba(15,23,42,0.072)') },
  calNavArrow: { color: t.fg('#6D28D9'), fontSize: 20, fontWeight: '700', lineHeight: 24 },
  calNavArrowDisabled: { color: t.fg('rgba(100,116,139,0.4)') },
  calNavCenter: { alignItems: 'center', flex: 1 },
  calNavMonth: { color: t.fg('#5B21B6'), fontSize: 15, fontWeight: '700', letterSpacing: 0.3 },
  calNavActive: { color: t.fg('#5C6478'), fontSize: 12, fontWeight: '500', marginTop: 2 },
  calWeekRow: { flexDirection: 'row', marginBottom: 6 },
  calWeekday: { flex: 1, textAlign: 'center', color: t.fg('#5C6478'), fontSize: 11.5, fontWeight: '600' },
  calGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  calCell: {
    width: `${100 / 7}%`, aspectRatio: 1, borderRadius: 8,
    alignItems: 'center', justifyContent: 'center',
    // slightly inset so cells breathe like the desktop gap
    borderStyle: 'solid',
  },
  calCellPad: { width: `${100 / 7}%`, aspectRatio: 1 },
  calCellText: { fontSize: 12 },
  calLegend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 14, marginTop: 14 },
  calLegendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  calLegendDot: { width: 9, height: 9, borderRadius: 3 },
  calLegendText: { color: t.fg('#5C6478'), fontSize: 11.5 },

  // Day-detail popup
  dayOverlay: { flex: 1, backgroundColor: t.bg('rgba(5,5,15,0.72)'), alignItems: 'center', justifyContent: 'center', padding: 20 },
  dayCard: { width: '100%', maxWidth: 380, maxHeight: '85%', backgroundColor: Colors.bg2, borderRadius: 20, padding: 22, borderWidth: 1 },
  dayHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  dayHeadLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  dayTitle: { color: t.fg('#1E2233'), fontSize: 15, fontWeight: '800' },
  dayClose: { width: 28, height: 28, borderRadius: 8, backgroundColor: t.bg('rgba(15,23,42,0.072)'), alignItems: 'center', justifyContent: 'center' },
  dayCloseText: { color: Colors.muted, fontSize: 15, fontWeight: '700' },
  dayBadge: { fontSize: 15, fontWeight: '800', marginBottom: 12 },
  dayStatsRow: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  dayStat: { flex: 1, backgroundColor: t.bg('rgba(15,23,42,0.036)'), borderWidth: 1, borderColor: t.line('rgba(15,23,42,0.072)'), borderRadius: 12, padding: 12, alignItems: 'center' },
  dayStatValue: { color: t.fg('#1E2233'), fontSize: 17, fontWeight: '800' },
  dayStatLabel: { color: Colors.muted, fontSize: 11.5, marginTop: 3 },
  dayGoalHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5 },
  dayGoalLabel: { color: Colors.muted, fontSize: 12, fontWeight: '600' },
  dayGoalPct: { fontSize: 12, fontWeight: '800' },
  dayGoalTrack: { height: 8, backgroundColor: t.bg('rgba(15,23,42,0.072)'), borderRadius: 10, overflow: 'hidden', marginBottom: 12 },
  dayGoalFill: { height: '100%', borderRadius: 10 },
  dayList: { marginTop: 12 },
  daySection: { marginBottom: 12 },
  daySectionTitle: { color: t.fg('#1E2233'), fontSize: 14, fontWeight: '800', marginBottom: 6 },
  dayEmpty: { color: Colors.muted, fontSize: 13 },
  dayRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: t.line('rgba(15,23,42,0.072)') },
  dayRowMain: { color: t.fg('#1E2233'), fontSize: 13, fontWeight: '700' },
  dayRowSub: { color: Colors.muted, fontSize: 12, marginTop: 2 },
  dayRowRight: { color: t.fg('#6D28D9'), fontSize: 13, fontWeight: '800' },
  dayMessage: { color: t.fg('#3F4659'), fontSize: 14, lineHeight: 21 },

  // Stats
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 24,
  },
  statCard: {
    flex: 1,
    minWidth: '45%',
    backgroundColor: Colors.card2,
    borderRadius: 14,
    padding: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  statEmoji: { fontSize: 24, marginBottom: 8 },
  statValue: { color: t.fg('#1E2233'), fontSize: 20, fontWeight: '800', marginBottom: 4 },
  statLabel: { color: Colors.muted, fontSize: 13 },

  // Section titles
  sectionTitle: { color: t.fg('#1E2233'), fontSize: 16, fontWeight: '700', marginBottom: 12 },
  subsectionTitle: { color: t.fg('#1E2233'), fontSize: 15, fontWeight: '600', marginBottom: 10, marginTop: 12 },

  // Achievements
  badgeGrid: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
  },
  badgeCard: {
    flex: 1,
    backgroundColor: Colors.card2,
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  badgeCardActive: {
    borderColor: Colors.warning,
    backgroundColor: t.bg('rgba(245,158,11,0.08)'),
  },
  badgeCardEmoji: { fontSize: 28, marginBottom: 6 },
  badgeCardCount: { color: t.fg('#1E2233'), fontSize: 22, fontWeight: '800', marginBottom: 2 },
  badgeCardLabel: { color: Colors.muted, fontSize: 12, fontWeight: '600' },

  badgeDetailSection: { marginBottom: 8 },
  badgeDetailTitle: { color: t.fg('#1E2233'), fontSize: 15, fontWeight: '700', marginBottom: 12 },
  badgeDetailEmpty: { color: Colors.muted, fontSize: 14, marginBottom: 12 },

  // Weekly Streak
  streakSummary: {
    alignItems: 'center',
    backgroundColor: Colors.card2,
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  streakSummaryEmoji: { fontSize: 32, marginBottom: 6 },
  streakSummaryValue: { fontSize: 28, fontWeight: '800', color: t.fg('#1E2233'), marginBottom: 2 },
  streakSummaryLabel: { fontSize: 14, color: Colors.muted },

  streakCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.card2,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  streakWeek: { color: Colors.purple, fontSize: 12, fontWeight: '700', marginBottom: 3 },
  streakTitle: { color: t.fg('#1E2233'), fontSize: 14, fontWeight: '600', marginBottom: 2 },
  streakCourse: { color: Colors.muted, fontSize: 12 },
  streakBadge: {
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  streakBadgeText: { fontSize: 12, fontWeight: '700' },

  viewAllBtn: {
    alignItems: 'center',
    paddingVertical: 12,
  },
  viewAllText: { color: Colors.primary, fontSize: 14, fontWeight: '600' },

  // Coins
  coinsSummary: {
    alignItems: 'center',
    backgroundColor: Colors.card2,
    borderRadius: 16,
    padding: 20,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  coinsSummaryValue: { fontSize: 32, fontWeight: '800', color: t.fg('#B45309'), marginBottom: 4 },
  coinsSummaryLabel: { fontSize: 15, color: Colors.muted, marginBottom: 8 },
  coinsFooter: { fontSize: 13, color: Colors.success, fontWeight: '500' },

  // Course Cards
  courseCard: {
    backgroundColor: Colors.card2,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  courseHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  courseTitle: { color: t.fg('#1E2233'), fontSize: 15, fontWeight: '600', flex: 1, marginRight: 8 },
  coursePercent: { color: Colors.primary, fontSize: 15, fontWeight: '700' },
  courseMeta: { color: Colors.muted, fontSize: 13 },
  courseMetaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
  courseChevron: { color: Colors.muted, fontSize: 11.5, marginLeft: 8 },

  // Course Progress dropdown — modules → completed lessons
  moduleDropdown: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: t.line('rgba(15,23,42,0.072)'),
  },
  moduleEmpty: { color: Colors.muted, fontSize: 13, textAlign: 'center', paddingVertical: 8 },
  moduleBlock: { marginBottom: 12 },
  moduleHead: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6,
  },
  moduleName: {
    color: t.fg('#6D28D9'), fontSize: 13, fontWeight: '700', flex: 1, marginRight: 8,
    textTransform: 'uppercase', letterSpacing: 0.4,
  },
  moduleCount: { color: Colors.muted, fontSize: 12, fontWeight: '600' },
  lessonRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingVertical: 6, paddingHorizontal: 8,
    backgroundColor: t.bg('rgba(15,23,42,0.024)'), borderRadius: 8, marginBottom: 4,
  },
  lessonCheck: { fontSize: 13, width: 18 },
  lessonName: { color: t.fg('rgba(30,34,51,0.7)'), fontSize: 13.5, flex: 1 },
  lessonNameDone: { color: t.fg('#1E2233') },
  lessonDoneTag: {
    color: Colors.success, fontSize: 11, fontWeight: '700',
    backgroundColor: t.bg('rgba(34,197,94,0.12)'), borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2,
  },

  // Empty
  emptyState: { alignItems: 'center', padding: 24 },
  emptyEmoji: { fontSize: 36, marginBottom: 12 },
  emptyTitle: { color: t.fg('#1E2233'), fontSize: 15, fontWeight: '700', marginBottom: 6 },
  emptyText: { color: Colors.muted, fontSize: 14 },
});
};
