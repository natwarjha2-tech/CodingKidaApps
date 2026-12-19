import { useState, useEffect } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { EmptyState } from '@/components/fun';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { useDashboard } from '@/hooks';
import { leaderboardApi, weeklyCodingApi } from '@/api';
import { RankBoard } from '@/components/leaderboard/RankBoard';
import { LightColors as Colors, type Theme, useAppTheme, useThemedStyles } from '@/theme';

/** Pill id for the Weekly Coding Challenge board (not a course). */
const WEEKLY = '__weekly__';

export default function LeaderboardScreen() {
  const TH = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const Colors = TH.colors;
  const { data: dashData } = useDashboard();
  const enrolledCourses = dashData?.enrolledCourses ?? [];
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);

  // Set initial course only once when data first loads — prevents jump.
  // No courses yet → show the Weekly Challenge board (open to everyone).
  useEffect(() => {
    if (selectedCourseId !== null) return;
    if (enrolledCourses.length > 0) setSelectedCourseId(enrolledCourses[0].id);
    else if (dashData) setSelectedCourseId(WEEKLY);
  }, [enrolledCourses, dashData]);

  const isWeekly = selectedCourseId === WEEKLY;
  const courseId = isWeekly ? '' : selectedCourseId ?? '';

  const { data, isLoading } = useQuery({
    queryKey: ['leaderboard', courseId],
    queryFn: () => leaderboardApi.get(courseId),
    enabled: !!courseId,
  });

  const weekly = useQuery({
    queryKey: ['weekly-coding-board'],
    queryFn: () => weeklyCodingApi.leaderboard(),
    enabled: isWeekly,
    staleTime: 60_000,
  });

  const leaderboard = data?.leaderboard ?? [];
  const currentUserRank = data?.currentUserRank;

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.backBtn}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>🏆 Leaderboard</Text>
        <View style={{ width: 50 }} />
      </View>

      {/* Course Selector — fixed at top, no layout shift */}
      <View style={styles.pillsWrapper}>
        {(
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.pillsContainer}
          >
            <TouchableOpacity
              style={[styles.pill, isWeekly && styles.pillActive]}
              onPress={() => setSelectedCourseId(WEEKLY)}
            >
              <Text style={[styles.pillText, isWeekly && styles.pillTextActive]} numberOfLines={1}>🔥 Weekly Challenge</Text>
            </TouchableOpacity>
            {enrolledCourses.map((course) => (
              <TouchableOpacity
                key={course.id}
                style={[
                  styles.pill,
                  courseId === course.id && styles.pillActive,
                ]}
                onPress={() => setSelectedCourseId(course.id)}
              >
                <Text
                  style={[
                    styles.pillText,
                    courseId === course.id && styles.pillTextActive,
                  ]}
                  numberOfLines={1}
                >
                  {course.title}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        {isWeekly ? (
          weekly.isLoading ? (
            <View style={styles.loadingState}>
              <ActivityIndicator color={Colors.primary} size="large" />
              <Text style={styles.loadingText}>Loading this week's solvers...</Text>
            </View>
          ) : !weekly.data?.leaderboard?.length ? (
            <EmptyState emoji="💻" title="Nobody has solved it yet" message="Be the first to solve this week's coding challenge and win 15 coins!" />
          ) : (
            <>
              <Text style={styles.weeklyHint}>First to solve ranks first · weeks = challenges solved in total</Text>
              <RankBoard
                entries={weekly.data.leaderboard.map((entry) => ({
                  key: `w-${entry.rank}`,
                  rank: entry.rank,
                  name: entry.name || 'Student',
                  value: `${entry.weeksSolved} wk${entry.weeksSolved === 1 ? '' : 's'}`,
                  isCurrentUser: entry.isCurrentUser,
                }))}
                me={weekly.data.currentUserRank ? { rank: weekly.data.currentUserRank.rank, total: weekly.data.totalSolvers } : null}
              />
              <TouchableOpacity style={[styles.weeklyBtn, { alignSelf: 'center', marginTop: 12 }]} onPress={() => router.push('/weekly-challenge' as never)}>
                <Text style={styles.weeklyBtnText}>Open this week's challenge</Text>
              </TouchableOpacity>
            </>
          )
        ) : !courseId ? (
          <EmptyState emoji="📚" title="No courses enrolled" message="Enroll in a course to see leaderboard rankings." />
        ) : isLoading ? (
          <View style={styles.loadingState}>
            <ActivityIndicator color={Colors.primary} size="large" />
            <Text style={styles.loadingText}>Loading leaderboard...</Text>
          </View>
        ) : leaderboard.length === 0 ? (
          <EmptyState emoji="🏆" title="No leaderboard data yet" message="No students are enrolled in this course yet." />
        ) : (
          <>
            <View style={styles.scoreNote}>
              <Text style={styles.scoreNoteText}>
                ℹ️ <Text style={styles.scoreNoteBold}>Total %</Text> = (📘 Quiz % + 💻 Exercise % + 🎬 Watch %) ÷ 3. Higher total = better rank.
              </Text>
            </View>
            <RankBoard
              entries={leaderboard.map((entry, index) => ({
                key: String(entry.userId || `c-${index}`),
                rank: entry.rank ?? index + 1,
                name: entry.name || 'Student',
                value: `${entry.scorePercent ?? entry.score ?? 0}%`,
                stats: entry.quizAccuracy !== undefined
                  ? [
                    { icon: '📘', label: 'Quiz', value: `${entry.quizAccuracy}%` },
                    { icon: '💻', label: 'Exercise', value: `${entry.exerciseRate ?? 0}%` },
                    { icon: '🎬', label: 'Watch', value: `${entry.progressPercent ?? 0}%` },
                  ]
                  : undefined,
                isCurrentUser: !!entry.isCurrentUser,
              }))}
              me={currentUserRank ? {
                rank: currentUserRank.rank,
                total: currentUserRank.totalStudents ?? data?.totalStudents ?? leaderboard.length,
                value: `Total ${currentUserRank.scorePercent ?? currentUserRank.score ?? 0}%`,
              } : null}
            />
          </>
        )}

        <View style={{ height: 32 }} />
      </ScrollView>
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
  content: { padding: 16, paddingTop: 8 },

  // Course Pills
  pillsWrapper: { minHeight: 52 }, // fixed height prevents layout shift
  pillsContainer: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8, alignItems: 'center' },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: Colors.card2,
    borderWidth: 1,
    borderColor: Colors.border,
    marginRight: 8,
  },
  pillActive: {
    backgroundColor: Colors.primaryLight,
    borderColor: Colors.primary,
  },
  pillText: { color: Colors.muted, fontSize: 14, fontWeight: '600' },
  pillTextActive: { color: Colors.primary },

  // Loading / Empty
  loadingState: { alignItems: 'center', padding: 40, gap: 12 },
  loadingText: { color: Colors.muted, fontSize: 15 },
  emptyState: { alignItems: 'center', padding: 40 },
  emptyEmoji: { fontSize: 48, marginBottom: 16 },
  emptyTitle: { color: t.fg('#1E2233'), fontSize: 16, fontWeight: '700', marginBottom: 8 },
  emptyText: { color: Colors.muted, fontSize: 15, textAlign: 'center' },

  // Current User Card
  currentUserCard: {
    backgroundColor: Colors.primaryLight,
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: Colors.primary,
  },
  currentUserLabel: { color: Colors.primary, fontSize: 13, fontWeight: '600', marginBottom: 4 },
  currentUserRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  currentUserRank: { color: t.fg('#1E2233'), fontSize: 24, fontWeight: '800' },
  currentUserScore: { color: Colors.primary, fontSize: 18, fontWeight: '700' },

  // Leaderboard Rows
  leaderboardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.card2,
    borderRadius: 16,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 12,
  },
  leaderboardRowTop3: {
    borderColor: t.line('rgba(245,158,11,0.3)'),
    backgroundColor: t.bg('rgba(245,158,11,0.05)'),
  },
  leaderboardRowYou: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primaryLight,
  },
  rankWrap: { width: 36, alignItems: 'center' },
  rankMedal: { fontSize: 22 },
  rankNumber: { color: Colors.muted, fontSize: 15, fontWeight: '700' },
  entryInfo: { flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  entryName: { color: t.fg('#1E2233'), fontSize: 15, fontWeight: '600', flexShrink: 1 },
  entryMeta: { color: Colors.muted, fontSize: 12, marginTop: 3 },
  youBadge: {
    backgroundColor: Colors.primary,
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  youBadgeText: { color: t.fg('#fff'), fontSize: 11.5, fontWeight: '700' },
  entryScore: { color: Colors.success, fontSize: 15, fontWeight: '700' },
  weeklyHint: { color: Colors.muted, fontSize: 12.5, marginBottom: 10 },
  scoreNote: {
    marginBottom: 12, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12,
    backgroundColor: t.bg('rgba(124,58,237,0.12)'), borderWidth: 1, borderColor: t.line('rgba(167,139,250,0.3)'),
  },
  scoreNoteText: { color: t.fg('#5B21B6'), fontSize: 12.5, lineHeight: 17 },
  scoreNoteBold: { color: t.fg('#1E2233'), fontWeight: '800' },
  weeklyBtn: { marginTop: 16, backgroundColor: Colors.primary, borderRadius: 12, paddingHorizontal: 18, paddingVertical: 11, borderBottomWidth: 4, borderBottomColor: t.line('#4B2BD6') },
  weeklyBtnText: { color: t.fg('#fff'), fontSize: 14.5, fontWeight: '800' },
});
};
