import { useState, useCallback } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Alert, ActivityIndicator } from 'react-native';
import { useLocalSearchParams, router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { useCourseDetail, useCourses } from '@/hooks';
import { finalTestApi } from '@/api';
import {
  LOCKED_COURSE_TITLE, LOCKED_COURSE_TEXT, ACCESS_ENDED_TEXT, NEED_HELP_TEXT,
} from '@/utils/accessMessages';
import { CertificateViewer } from '@/components/finalTest/CertificateViewer';
import { useCourseStore } from '@/store';
import { DownloadService } from '@/services';
import { PdfViewer } from '@/components/lesson/PdfViewer';
import { FunBanner } from '@/components/common/FunBanner';
import type { ModuleMaterial } from '@/types';
import { formatCourseDuration, courseLessonCount, courseStudents, courseDurationSeconds, courseRating, formatLessonDuration } from '@/utils/course.util';
import { LightColors as Colors, Spacing, Typography, FontWeight, Radius, useThemedStyles, type Theme, useAppTheme } from '@/theme';

// Icon + color per study-material file type (mirrors desktop)
function materialIcon(fileType: string): { icon: string; color: string } {
  switch (fileType) {
    case 'ppt':   return { icon: '📊', color: '#B45309' };
    case 'image': return { icon: '🖼️', color: '#3b82f6' };
    case 'doc':   return { icon: '📃', color: '#2563eb' };
    default:      return { icon: '📄', color: '#ef4444' }; // pdf
  }
}

export default function CourseDetailScreen() {
  const styles = useThemedStyles(makeStyles);
  const Colors = useAppTheme().colors;
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, isLoading } = useCourseDetail(id);
  // Course list is already cached (dashboard/courses/profile keep it warm) and
  // the list route computes the real feedback-based rating — reuse it here for
  // the hero rating (Option B), no extra requests. Falls back gracefully.
  const { data: allCoursesData } = useCourses('All', '');
  const setActiveLesson = useCourseStore((s) => s.setActiveLesson);
  const setActiveCourse = useCourseStore((s) => s.setActiveCourse);

  const [pdfVisible, setPdfVisible] = useState(false);
  const [activePdfUrl, setActivePdfUrl] = useState('');
  // Per-material download status: materialId -> remaining days (>=0 downloaded, undefined = not downloaded)
  const [downloadedMap, setDownloadedMap] = useState<Record<string, number>>({});
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  // Final course test card (after the last module). Refetched when returning
  // to this screen so it reflects a just-finished attempt / certificate.
  const { data: finalTest, refetch: refetchFinalTest } = useQuery({
    queryKey: ['final-test', id],
    queryFn: () => finalTestApi.status(String(id)),
    enabled: !!id && !!data?.course?.isEnrolled,
    staleTime: 30 * 1000,
  });
  useFocusEffect(useCallback(() => { if (data?.course?.isEnrolled) refetchFinalTest(); }, [data?.course?.isEnrolled, refetchFinalTest]));
  const [certCode, setCertCode] = useState<string | null>(null);

  const course = data?.course;
  // Completed lessons for this course (backend returns the IDs). Used to mark
  // each lesson row "Completed" with a check — mirrors desktop course detail.
  const completedSet = new Set(course?.completedLessons ?? []);

  // Refresh downloaded-status for every study material (reuses existing DownloadService).
  const refreshMaterialStatus = useCallback(async () => {
    const c = data?.course;
    if (!c) return;
    const map: Record<string, number> = {};
    try {
      const all = await DownloadService.getAll();
      for (const mod of c.modules) {
        for (const mat of mod.materials ?? []) {
          const rec = all.find((d) => d.id === `material_${mat.id}_pdf`);
          if (rec && new Date(rec.expiresAt) > new Date()) {
            map[mat.id] = DownloadService.getRemainingDays(rec.expiresAt);
          }
        }
      }
    } catch {
      // Silent — leave map empty on failure
    }
    setDownloadedMap(map);
  }, [data?.course]);

  // Re-check whenever the screen regains focus (e.g. returning from Downloads).
  useFocusEffect(useCallback(() => { refreshMaterialStatus(); }, [refreshMaterialStatus]));

  // The app sells nothing: a lesson the student cannot open only says so, with no price,
  // plan or website (see src/utils/accessMessages.ts). Free lessons stay open.
  const showLockedNotice = () => Alert.alert(LOCKED_COURSE_TITLE, LOCKED_COURSE_TEXT);

  // View a study-material file in the in-app PDF viewer
  const viewMaterial = (fileUrl: string) => {
    if (!fileUrl) return;
    setActivePdfUrl(fileUrl);
    setPdfVisible(true);
  };

  // Download a study-material file for offline access.
  // force = true re-downloads even if already saved (used by "Re-download").
  const downloadMaterial = async (mat: ModuleMaterial, moduleTitle: string, force = false) => {
    if (!course || !mat.fileUrl) return;
    if (downloadingId) return; // a download is already in progress — block double-tap

    // Already downloaded (and not expired)? Don't re-download unless forced.
    if (!force && downloadedMap[mat.id] != null) {
      const days = downloadedMap[mat.id];
      Alert.alert(
        'Already Downloaded ✅',
        `"${mat.title}" is available offline in Downloads (${days} day${days === 1 ? '' : 's'} left).`,
        [
          { text: 'OK', style: 'cancel' },
          { text: 'Re-download', onPress: () => downloadMaterial(mat, moduleTitle, true) },
        ],
      );
      return;
    }

    setDownloadingId(mat.id);
    try {
      await DownloadService.download({
        lessonId: `material_${mat.id}`,
        lessonTitle: mat.title,
        moduleTitle,
        courseId: course.id,
        courseTitle: course.title,
        type: 'pdf',
        url: mat.fileUrl,
      });
      // Instant UI update — mark as downloaded with a fresh 30-day window.
      setDownloadedMap((prev) => ({ ...prev, [mat.id]: 30 }));
      Alert.alert('Success! ✅', 'Study material downloaded for offline access (30 days).');
    } catch (err: any) {
      Alert.alert('Download Failed', err?.message || 'Please check your internet and try again.');
    } finally {
      setDownloadingId(null);
    }
  };

  const openLesson = (lessonId: string, moduleId: string) => {
    if (!course) return;
    const mod = course.modules.find((m) => m.id === moduleId);
    const lesson = mod?.lessons.find((l) => l.id === lessonId);
    if (!mod || !lesson) return;
    setActiveCourse(course);
    setActiveLesson(lesson, mod, course.id, course.title);
    router.push(`/lesson/${lessonId}`);
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.container}>
        <Text style={styles.loading}>Loading course...</Text>
      </SafeAreaView>
    );
  }

  if (!course) {
    return (
      <SafeAreaView style={styles.container}>
        <Text style={styles.loading}>Course not found.</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {/* App bar — same style as the other screens */}
      <View style={styles.appBar}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Text style={styles.backText}>←</Text>
        </TouchableOpacity>
        <Text style={styles.appBarTitle} numberOfLines={1}>Course details</Text>
      </View>
      <ScrollView showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          {/* Playful banner strip on top of the course card */}
          <View style={styles.headerBand}>
            <FunBanner />
            <Text style={styles.headerBandEmoji}>🚀</Text>
          </View>
          <Text style={styles.courseTitle}>{course.title}</Text>
          {/* Real metadata — duration summed from lesson durations, lesson count
              across modules, students from enrolledStudents (mirrors desktop). */}
          <Text style={styles.courseMeta}>
            {[
              course.instructor,
              formatCourseDuration(courseDurationSeconds(course)),
              `${courseLessonCount(course)} videos`,
            ].filter(Boolean).join(' · ')}
          </Text>
          <View style={styles.badges}>
            {(() => {
              const rating = courseRating(course, allCoursesData?.courses);
              return (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{rating > 0 ? `⭐ ${Number(rating).toFixed(1)}` : '✨ New course'}</Text>
                </View>
              );
            })()}
            <View style={styles.badge}>
              <Text style={styles.badgeText}>👥 {courseStudents(course)}</Text>
            </View>
            {course.isEnrolled && (
              <View style={[styles.badge, { backgroundColor: Colors.successLight }]}>
                <Text style={[styles.badgeText, { color: Colors.success }]}>✅ Enrolled</Text>
              </View>
            )}
          </View>

          {/* Your progress (enrolled only) — from the completed-lesson ids already loaded. */}
          {course.isEnrolled && (() => {
            const total = course.modules.reduce((n, m) => n + m.lessons.length, 0);
            const done = course.modules.reduce((n, m) => n + m.lessons.filter((l) => completedSet.has(l.id)).length, 0);
            const pct = total > 0 ? Math.round((done / total) * 100) : 0;
            return (
              <View style={styles.progressWrap}>
                <View style={styles.progressHead}>
                  <Text style={styles.progressLabel}>Your progress</Text>
                  <Text style={styles.progressPct}>{pct}%</Text>
                </View>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${Math.max(pct, 2)}%` as any }]} />
                </View>
                <Text style={styles.progressSub}>{done} of {total} lessons completed</Text>
                <Text style={styles.progressCheer}>
                  {done === 0 ? 'Start your first lesson — let’s go! 🚀'
                    : pct >= 100 ? 'You finished every lesson! 🎉'
                    : pct >= 50 ? 'More than halfway there — keep it up! ⭐'
                    : 'Great start! Keep going 💪'}
                </Text>
              </View>
            );
          })()}

          {/* Not on this account: say so, nothing else (no price, plan or website). */}
          {!course.isEnrolled && (
            <View style={styles.lockedCard}>
              <Text style={styles.lockedTitle}>
                {course.accessExpired ? ACCESS_ENDED_TEXT : LOCKED_COURSE_TITLE}
              </Text>
              {!course.accessExpired && <Text style={styles.lockedText}>{LOCKED_COURSE_TEXT}</Text>}
              <TouchableOpacity onPress={() => router.push('/help-support' as any)}>
                <Text style={styles.lockedLink}>{NEED_HELP_TEXT}</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {course.modules.map((mod, modIndex) => (
          <View key={mod.id} style={styles.module}>
            <View style={styles.moduleHead}>
              <View style={{ flex: 1 }}>
                <Text style={styles.moduleKicker}>MODULE {modIndex + 1}</Text>
                <Text style={styles.moduleTitle}>{mod.title}</Text>
              </View>
              <Text style={styles.moduleCount}>
                {course.isEnrolled
                  ? `${mod.lessons.filter((l) => completedSet.has(l.id)).length}/${mod.lessons.length} done`
                  : `${mod.lessons.length} lesson${mod.lessons.length === 1 ? '' : 's'}`}
              </Text>
            </View>
            {mod.lessons.map((lesson) => {
              const canAccess = course.isEnrolled || lesson.isFree;
              const isCompleted = completedSet.has(lesson.id);
              return (
                <TouchableOpacity
                  key={lesson.id}
                  style={[styles.lessonItem, !canAccess && styles.lessonLocked, isCompleted && styles.lessonCompleted]}
                  onPress={() => canAccess ? openLesson(lesson.id, mod.id) : showLockedNotice()}
                >
                  <Text style={[styles.lessonIcon, isCompleted && { color: Colors.success }]}>
                    {isCompleted ? '✅' : canAccess ? '▶' : '🔒'}
                  </Text>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.lessonTitle, !canAccess && { color: Colors.muted }]}>
                      {lesson.title}
                    </Text>
                    <Text style={styles.lessonDuration}>{formatLessonDuration(lesson.duration)}</Text>
                  </View>
                  <View style={[
                    styles.lessonBadge,
                    { backgroundColor: isCompleted ? Colors.successLight : lesson.isFree ? Colors.successLight : Colors.primaryLight },
                  ]}>
                    <Text style={[
                      styles.lessonBadgeText,
                      { color: isCompleted ? Colors.success : lesson.isFree ? Colors.success : Colors.purple },
                    ]}>
                      {isCompleted ? 'Completed' : lesson.isFree ? 'Free' : course.isEnrolled ? 'Enrolled' : '🔒'}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}

            {/* Study Material — admin-uploaded files per module (mirrors desktop) */}
            {mod.materials && mod.materials.length > 0 && (
              <View style={styles.materialSection}>
                <View style={styles.materialHeader}>
                  <Text style={styles.materialHeaderText}>📚 STUDY MATERIAL</Text>
                  <Text style={styles.materialCount}>
                    {mod.materials.length} file{mod.materials.length > 1 ? 's' : ''}
                  </Text>
                </View>
                {mod.materials.map((mat) => {
                  const canAccess = course.isEnrolled || course.isFree;
                  const { icon, color } = materialIcon(mat.fileType);
                  return (
                    <View key={mat.id} style={[styles.materialItem, !canAccess && styles.materialLocked]}>
                      <Text style={[styles.materialIcon, { color }]}>{icon}</Text>
                      <Text style={styles.materialTitle} numberOfLines={1}>{mat.title}</Text>
                      {canAccess && mat.fileUrl ? (
                        <View style={styles.materialBtns}>
                          <TouchableOpacity style={styles.materialViewBtn} onPress={() => viewMaterial(mat.fileUrl)}>
                            <Text style={styles.materialViewText}>View</Text>
                          </TouchableOpacity>
                          {downloadingId === mat.id ? (
                            <View style={[styles.materialDownloadBtn, styles.materialBtnBusy]}>
                              <ActivityIndicator size="small" color={Colors.success} />
                            </View>
                          ) : downloadedMap[mat.id] != null ? (
                            <TouchableOpacity
                              style={[styles.materialDownloadBtn, styles.materialDownloadedBtn]}
                              onPress={() => downloadMaterial(mat, mod.title)}
                            >
                              <Text style={styles.materialDownloadedText}>Downloaded ✓</Text>
                            </TouchableOpacity>
                          ) : (
                            <TouchableOpacity style={styles.materialDownloadBtn} onPress={() => downloadMaterial(mat, mod.title)}>
                              <Text style={styles.materialDownloadText}>Download</Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      ) : (
                        <Text style={styles.materialLock}>🔒</Text>
                      )}
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        ))}

        {/* Final course test + certificate — after the last module */}
        {finalTest?.available && (
          <View style={styles.finalCard}>
            <View style={styles.finalHead}>
              <Text style={styles.finalIcon}>🎓</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.finalLabel}>FINAL TEST</Text>
                <Text style={styles.finalTitle}>Course Certificate Test</Text>
              </View>
              {finalTest.certificate ? (
                <Text style={[styles.finalBadge, styles.finalBadgeOk]}>Passed</Text>
              ) : !finalTest.unlocked ? (
                <Text style={styles.finalBadge}>🔒 Locked</Text>
              ) : null}
            </View>
            <Text style={styles.finalMeta}>
              {finalTest.totalQuestions} MCQs · {finalTest.timeLimitMin} min · pass {finalTest.passPercent}%
              {finalTest.bestPercent !== null ? ` · best ${finalTest.bestPercent}%` : ''}
            </Text>

            {finalTest.certificate ? (
              <View style={styles.finalBtns}>
                <TouchableOpacity style={styles.finalBtn} onPress={() => setCertCode(finalTest.certificate!.code)}>
                  <Text style={styles.finalBtnText}>📜 View Certificate</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.finalBtn, styles.finalBtnGhost]} onPress={() => router.push(`/final-test/${id}` as any)}>
                  <Text style={[styles.finalBtnText, { color: Colors.purple }]}>Practice</Text>
                </TouchableOpacity>
              </View>
            ) : finalTest.pendingCertificate ? (
              <TouchableOpacity style={styles.finalBtn} onPress={() => router.push(`/final-test/${id}` as any)}>
                <Text style={styles.finalBtnText}>🎉 Passed — Get Certificate</Text>
              </TouchableOpacity>
            ) : !finalTest.unlocked ? (
              <Text style={styles.finalLock}>
                Complete all lessons to unlock ({finalTest.completedLessons}/{finalTest.totalLessons} done)
              </Text>
            ) : finalTest.nextAttemptAt && !finalTest.inProgress ? (
              <Text style={styles.finalLock}>
                Retake available after {new Date(finalTest.nextAttemptAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
              </Text>
            ) : (
              <TouchableOpacity style={styles.finalBtn} onPress={() => router.push(`/final-test/${id}` as any)}>
                <Text style={styles.finalBtnText}>{finalTest.inProgress ? '▶ Resume Test' : '▶ Start Final Test'}</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        <View style={{ height: Spacing.xxxl }} />
      </ScrollView>

      <CertificateViewer code={certCode} visible={!!certCode} onClose={() => setCertCode(null)} />

      {/* In-app PDF viewer for study material */}
      <PdfViewer
        visible={pdfVisible}
        pdfUrl={activePdfUrl}
        onClose={() => { setPdfVisible(false); setActivePdfUrl(''); }}
      />
    </SafeAreaView>
  );
}

const makeStyles = (t: Theme) => {
  const Colors = t.colors;
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  loading: { color: Colors.muted, textAlign: 'center', marginTop: 80, fontSize: Typography.base },
  appBar: {
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12,
    backgroundColor: t.bg('#FFFFFF'), borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  backText: { color: Colors.ink, fontSize: 24, fontWeight: FontWeight.semibold, minWidth: 32 },
  appBarTitle: { flex: 1, color: Colors.ink, fontSize: 18, fontWeight: FontWeight.extrabold },
  header: {
    margin: 16, padding: 16, borderRadius: 20, backgroundColor: t.bg('#FFFFFF'),
    borderWidth: 1, borderColor: Colors.border, overflow: 'hidden',
  },
  headerBand: {
    marginTop: -16, marginHorizontal: -16, marginBottom: 14, height: 64,
    justifyContent: 'center', alignItems: 'flex-end', paddingRight: 18,
  },
  headerBandEmoji: { fontSize: 32 },
  progressCheer: { color: t.fg('#6D28D9'), fontSize: Typography.sm, fontWeight: FontWeight.bold, marginTop: 8 },
  progressWrap: { marginTop: 16 },
  progressHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  progressLabel: { color: Colors.ink, fontSize: Typography.sm, fontWeight: FontWeight.bold },
  progressPct: { color: Colors.primary, fontSize: Typography.sm, fontWeight: FontWeight.extrabold },
  progressTrack: { height: 8, borderRadius: 8, backgroundColor: t.bg('#ECE8FB'), overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 8, backgroundColor: Colors.primary },
  progressSub: { color: Colors.muted, fontSize: Typography.xs, marginTop: 6 },
  courseTitle: { color: Colors.ink, fontSize: Typography.xxl, fontWeight: FontWeight.extrabold, marginBottom: Spacing.sm },
  courseMeta: { color: Colors.muted, fontSize: Typography.sm, marginBottom: Spacing.md },
  badges: { flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap' },
  badge: {
    backgroundColor: Colors.card, borderRadius: Radius.full,
    paddingHorizontal: Spacing.md, paddingVertical: 4,
    borderWidth: 1, borderColor: Colors.border,
  },
  badgeText: { color: Colors.muted, fontSize: Typography.xs, fontWeight: FontWeight.semibold },
  module: {
    marginHorizontal: 16, marginBottom: 16, paddingHorizontal: 14, paddingTop: 14, paddingBottom: 6,
    borderRadius: 18, backgroundColor: t.bg('#FFFFFF'), borderWidth: 1, borderColor: Colors.border,
  },
  moduleHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 6 },
  moduleKicker: { color: Colors.primary, fontSize: Typography.xs, fontWeight: FontWeight.extrabold, letterSpacing: 0.6 },
  moduleCount: { color: Colors.muted, fontSize: Typography.xs, fontWeight: FontWeight.semibold, marginTop: 2 },
  // Final test card
  finalCard: {
    marginHorizontal: 16, marginBottom: Spacing.xl, padding: Spacing.lg,
    borderRadius: 18, backgroundColor: t.bg('rgba(108,71,255,0.08)'),
    borderWidth: 1, borderColor: t.line('rgba(108,71,255,0.35)'),
  },
  finalHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  finalIcon: { fontSize: 30 },
  finalLabel: { color: Colors.purple, fontSize: Typography.xs, fontWeight: FontWeight.bold, letterSpacing: 0.5 },
  finalTitle: { color: Colors.ink, fontSize: Typography.base, fontWeight: FontWeight.bold, marginTop: 2 },
  finalBadge: { color: Colors.muted, fontSize: Typography.xs, fontWeight: FontWeight.bold, backgroundColor: t.bg('rgba(15,23,42,0.072)'), borderRadius: Radius.full, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' },
  finalBadgeOk: { color: Colors.success, backgroundColor: Colors.successLight },
  finalMeta: { color: Colors.muted, fontSize: Typography.xs, marginTop: Spacing.sm, marginBottom: Spacing.md },
  finalBtns: { flexDirection: 'row', gap: Spacing.sm },
  finalBtn: { flex: 1, backgroundColor: Colors.primary, borderRadius: Radius.md, paddingVertical: 12, alignItems: 'center', borderBottomWidth: 4, borderBottomColor: t.line('#4B2BD6') },
  finalBtnGhost: { backgroundColor: 'transparent', borderWidth: 1, borderColor: Colors.purple },
  finalBtnText: { color: t.fg('#fff'), fontSize: Typography.sm, fontWeight: FontWeight.bold },
  finalLock: { color: Colors.warning, fontSize: Typography.sm },
  moduleTitle: { color: Colors.ink, fontSize: Typography.md, fontWeight: FontWeight.extrabold, marginTop: 2 },
  lessonItem: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    paddingVertical: 12, borderTopWidth: 1, borderTopColor: Colors.borderLight,
  },
  lessonLocked: { opacity: 0.6 },
  lessonCompleted: {},
  lessonIcon: { color: Colors.primary, fontSize: Typography.sm, width: 20, textAlign: 'center' },
  lessonTitle: { color: Colors.ink, fontSize: Typography.sm, fontWeight: FontWeight.medium },
  lessonDuration: { color: Colors.muted, fontSize: Typography.xs, marginTop: 2 },
  lessonBadge: { borderRadius: Radius.full, paddingHorizontal: 8, paddingVertical: 2 },
  lessonBadgeText: { fontSize: Typography.xs, fontWeight: FontWeight.bold },
  lockedCard: {
    backgroundColor: t.bg('rgba(15,23,42,0.048)'), borderWidth: 1, borderColor: Colors.border,
    borderRadius: Radius.md, padding: Spacing.md, marginTop: Spacing.lg, gap: 4,
  },
  lockedTitle: { color: Colors.ink, fontSize: Typography.sm, fontWeight: FontWeight.bold },
  lockedText: { color: Colors.muted, fontSize: Typography.xs, lineHeight: 18 },
  lockedLink: { color: Colors.primary, fontSize: Typography.xs, fontWeight: FontWeight.bold, marginTop: 4 },

  // Study Material
  materialSection: {
    marginTop: Spacing.sm, paddingTop: Spacing.md,
    borderTopWidth: 1, borderTopColor: Colors.border,
  },
  materialHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.sm },
  materialHeaderText: { color: Colors.purple, fontSize: Typography.xs, fontWeight: FontWeight.bold, letterSpacing: 0.5 },
  materialCount: { color: Colors.muted, fontSize: Typography.xs, marginLeft: 'auto' },
  materialItem: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    backgroundColor: t.bg('rgba(15,23,42,0.024)'), borderRadius: Radius.md,
    paddingHorizontal: Spacing.md, paddingVertical: 8,
    marginBottom: 6, borderWidth: 1, borderColor: t.line('rgba(15,23,42,0.06)'),
  },
  materialLocked: { opacity: 0.5 },
  materialIcon: { fontSize: 15, width: 22, textAlign: 'center' },
  materialTitle: { flex: 1, color: Colors.ink, fontSize: Typography.sm, fontWeight: FontWeight.medium },
  materialBtns: { flexDirection: 'row', gap: 6 },
  materialViewBtn: {
    backgroundColor: t.bg('rgba(108,71,255,0.12)'), borderWidth: 1, borderColor: t.line('rgba(108,71,255,0.3)'),
    borderRadius: 6, paddingHorizontal: 10, paddingVertical: 4,
  },
  materialViewText: { color: Colors.purple, fontSize: Typography.xs, fontWeight: FontWeight.semibold },
  materialDownloadBtn: {
    backgroundColor: t.bg('rgba(34,197,94,0.12)'), borderWidth: 1, borderColor: t.line('rgba(34,197,94,0.3)'),
    borderRadius: 6, paddingHorizontal: 10, paddingVertical: 4,
  },
  materialDownloadText: { color: Colors.success, fontSize: Typography.xs, fontWeight: FontWeight.semibold },
  materialDownloadedBtn: {
    backgroundColor: t.bg('rgba(34,197,94,0.22)'), borderColor: t.line('rgba(34,197,94,0.5)'),
  },
  materialDownloadedText: { color: Colors.success, fontSize: Typography.xs, fontWeight: FontWeight.bold },
  materialBtnBusy: { minWidth: 58, alignItems: 'center', justifyContent: 'center' },
  materialLock: { fontSize: 14, color: Colors.muted },
});
};
