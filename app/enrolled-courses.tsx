import { View, Text, ScrollView, StyleSheet, TouchableOpacity, Image } from 'react-native';
import { EmptyState } from '@/components/fun';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useDashboard } from '@/hooks';
import { useCourseStore } from '@/store';
import { MyPlanCard } from '@/components/account/MyPlanCard';
import { courseThumb } from '@/utils/courseThumb';
import { LightColors as Colors, type Theme, useAppTheme, useThemedStyles } from '@/theme';
import type { EnrolledCourse } from '@/types';

// Remaining seconds for an enrolled course, straight from the backend dashboard
// (mirrors desktop `_courseRemainingSecs`). Returns null when durations aren't
// available — so we never show a fabricated estimate.
function courseRemainingSecs(c: EnrolledCourse): number | null {
  if (typeof c.remainingDurationSeconds === 'number') return c.remainingDurationSeconds;
  if (typeof c.totalDurationSeconds === 'number' && typeof c.completedDurationSeconds === 'number') {
    return Math.max(0, c.totalDurationSeconds - c.completedDurationSeconds);
  }
  return null;
}

// Human "X min / Xh Ym remaining" from seconds (mirrors desktop _fmtRemainingTime).
// null → neutral prompt (no fake estimate).
function formatRemaining(secs: number | null): string {
  if (secs === null || isNaN(secs)) return 'Keep learning →';
  if (secs <= 0) return 'Almost done!';
  const mins = Math.round(secs / 60);
  if (mins < 1) return '<1 min remaining';
  if (mins < 60) return `${mins} min remaining`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h${m > 0 ? ` ${m}m` : ''} remaining`;
}

// Difficulty badge by progress (mirrors desktop)
function difficultyByProgress(pct: number): { label: string; color: string } {
  if (pct >= 70) return { label: '🟠 Advanced', color: '#C2410C' };
  if (pct >= 30) return { label: '🟡 Intermediate', color: '#A16207' };
  return { label: '🟢 Beginner', color: '#15803D' };
}

export default function EnrolledCoursesScreen() {
  const TH = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const Colors = TH.colors;
  const { data, isLoading } = useDashboard();
  const enrolled = data?.enrolledCourses ?? [];
  const lessonContext = useCourseStore((s) => s.lessonContext);

  // Header stats: total courses + average progress
  const avgProgress = enrolled.length > 0
    ? Math.round(enrolled.reduce((s, c) => s + (c.progressPercent ?? 0), 0) / enrolled.length)
    : 0;

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.backBtn}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>📚 My Enrolled Courses</Text>
        <View style={{ width: 50 }} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <MyPlanCard />
        {isLoading ? (
          <View style={styles.loadingCard}>
            <Text style={styles.loadingText}>Loading courses...</Text>
          </View>
        ) : enrolled.length === 0 ? (
          <EmptyState emoji="📚" title="No enrolled courses yet." actionLabel="Explore Courses →" onAction={() => router.push('/(tabs)/courses')} />
        ) : (
          <>
            {/* Header stats: courses + avg progress (mirrors desktop) */}
            <View style={styles.statsBar}>
              <View style={styles.statChip}>
                <Text style={styles.statChipText}>📚 {enrolled.length} Course{enrolled.length > 1 ? 's' : ''}</Text>
              </View>
              <View style={[styles.statChip, styles.statChipGold]}>
                <Text style={[styles.statChipText, { color: TH.fg('#B45309') }]}>⚡ {avgProgress}% Progress</Text>
              </View>
            </View>

            {enrolled.map((course) => {
              const pct = course.progressPercent ?? 0;
              const completed = course.completedLessons ?? 0;
              const total = course.totalLessons ?? 0;
              const remaining = Math.max(total - completed, 0);
              const isComplete = pct >= 100;
              const diff = difficultyByProgress(pct);
              const lastLearned = (lessonContext && lessonContext.courseId === course.id) ? lessonContext.lessonTitle : '';
              // Real remaining time straight from the backend dashboard
              // (totalDurationSeconds - completedDurationSeconds). No fabrication —
              // when the backend doesn't provide durations, show a neutral prompt
              // instead of a fake estimate (mirrors desktop exactly).
              const remainingLabel = formatRemaining(courseRemainingSecs(course));
              const th = courseThumb(course.title);
              return (
                <TouchableOpacity
                  key={course.id}
                  style={styles.courseCard}
                  onPress={() => router.push(`/course/${course.id}`)}
                  activeOpacity={0.7}
                >
                  <View style={[styles.courseIconWrap, { backgroundColor: th.tint }]}>
                    <View style={styles.courseIconGlow} />
                    {th.img ? (
                      <Image source={th.img} style={styles.courseIconImg} resizeMode="cover" />
                    ) : (
                      <Text style={styles.courseIcon}>{th.icon}</Text>
                    )}
                  </View>
                  <View style={styles.courseInfo}>
                    <View style={styles.courseTitleRow}>
                      <Text style={styles.courseTitle} numberOfLines={1}>{course.title}</Text>
                      <View style={[styles.diffBadge, { borderColor: `${diff.color}55` }]}>
                        <Text style={[styles.diffText, { color: TH.fg(diff.color) }]}>{diff.label}</Text>
                      </View>
                    </View>
                    <Text style={styles.courseMeta}>⚡ {completed} of {total} lessons completed</Text>
                    {lastLearned ? (
                      <Text style={styles.courseSub} numberOfLines={1}>📍 Last learned: {lastLearned}</Text>
                    ) : null}
                    {!isComplete && remaining > 0 ? (
                      <Text style={styles.courseSub}>▶ Next: {remaining} lesson{remaining > 1 ? 's' : ''} remaining</Text>
                    ) : null}
                    <View style={styles.progressBar}>
                      <View
                        style={[
                          styles.progressFill,
                          { width: `${pct}%` as any, backgroundColor: isComplete ? Colors.success : Colors.primary },
                        ]}
                      />
                    </View>
                    {isComplete ? (
                      <Text style={styles.courseFoot}>✅ Course Complete!</Text>
                    ) : remainingLabel ? (
                      <Text style={styles.courseFoot}>⏱ {remainingLabel}</Text>
                    ) : null}
                  </View>
                  <Text style={[styles.percent, { color: isComplete ? Colors.success : Colors.purple }]}>{pct}%</Text>
                </TouchableOpacity>
              );
            })}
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
  content: { padding: 16 },
  loadingCard: {
    alignItems: 'center',
    padding: 40,
  },
  loadingText: { color: Colors.muted, fontSize: 15 },
  emptyState: { alignItems: 'center', padding: 60 },
  emptyEmoji: { fontSize: 48, marginBottom: 16 },
  emptyText: { color: Colors.muted, fontSize: 15, marginBottom: 12 },
  exploreLink: { color: Colors.primary, fontSize: 15, fontWeight: '600' },
  courseCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.card2,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 12,
  },
  courseIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: t.bg('#4C26A8'),
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
  },
  courseIconGlow: {
    position: 'absolute',
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: t.bg('rgba(108,71,255,0.4)'),
  },
  courseIcon: { fontSize: 22, zIndex: 1 },
  courseIconImg: { width: '100%', height: '100%', zIndex: 1 },
  courseInfo: { flex: 1, minWidth: 0 },
  courseTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  courseTitle: { color: t.fg('#1E2233'), fontSize: 15, fontWeight: '700', flexShrink: 1 },
  courseMeta: { color: Colors.muted, fontSize: 13, marginBottom: 4 },
  courseSub: { color: Colors.muted, fontSize: 12, marginBottom: 4 },
  courseFoot: { color: Colors.muted, fontSize: 12, marginTop: 6 },
  diffBadge: {
    backgroundColor: t.bg('rgba(15,23,42,0.048)'), borderWidth: 1,
    borderRadius: 10, paddingHorizontal: 7, paddingVertical: 1,
  },
  diffText: { fontSize: 11, fontWeight: '700' },
  statsBar: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  statChip: {
    backgroundColor: t.bg('rgba(139,92,246,0.1)'), borderWidth: 1, borderColor: t.line('rgba(139,92,246,0.2)'),
    borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6,
  },
  statChipGold: { backgroundColor: t.bg('rgba(251,191,36,0.1)'), borderColor: t.line('rgba(251,191,36,0.2)') },
  statChipText: { color: t.fg('#6D28D9'), fontSize: 13, fontWeight: '700' },
  progressBar: {
    height: 6,
    backgroundColor: t.bg('rgba(15,23,42,0.096)'),
    borderRadius: 50,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 50,
  },
  percent: { fontSize: 16, fontWeight: '800' },
});
};
