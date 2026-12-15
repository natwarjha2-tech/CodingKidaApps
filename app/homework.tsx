import { View, Text, ScrollView, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { studentApi, homeworkApi } from '@/api';
import { HomeworkList, type HomeworkItem } from '@/components/lesson/HomeworkList';
import { Colors } from '@/theme';

type Group = { courseId: string; courseTitle: string; lessonId: string; lessonTitle: string; items: HomeworkItem[] };
type ProgLesson = { id: string; title: string; homeworkCount?: number };
type ProgCourse = { id: string; title: string; modules: { lessons: ProgLesson[] }[] };

/**
 * All homework across the student's enrolled courses: the lessons that have homework,
 * lesson by lesson (same data and order as the website's Homework page).
 */
async function loadHomework(): Promise<Group[]> {
  const p = await studentApi.getProgress();
  const wanted: { c: ProgCourse; l: ProgLesson }[] = [];
  ((p?.courses ?? []) as ProgCourse[]).forEach((c) =>
    c.modules.forEach((m) => m.lessons.forEach((l) => { if ((l.homeworkCount ?? 0) > 0) wanted.push({ c, l }); })),
  );
  const groups = await Promise.all(wanted.map(async ({ c, l }) => {
    // One lesson failing must not hide the rest.
    const d = await homeworkApi.getByLesson(l.id).catch(() => ({ homeworks: [] }));
    return { courseId: c.id, courseTitle: c.title, lessonId: l.id, lessonTitle: l.title, items: d.homeworks ?? [] } as Group;
  }));
  return groups.filter((g) => g.items.length > 0);
}

export default function HomeworkScreen() {
  const { data: groups, isLoading, isError, refetch } = useQuery({
    queryKey: ['homework-all'],
    queryFn: loadHomework,
    staleTime: 1000 * 60 * 5,
  });

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}><Text style={styles.backBtn}>←</Text></TouchableOpacity>
        <Text style={styles.headerTitle}>Homework</Text>
        <View style={{ width: 50 }} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <Text style={styles.sub}>Practice set by your teachers, lesson by lesson</Text>

        {isLoading ? (
          <View style={styles.center}><ActivityIndicator color={Colors.primary} size="large" /></View>
        ) : isError ? (
          <View style={styles.center}>
            <Text style={styles.emptyEmoji}>⚠️</Text>
            <Text style={styles.emptyText}>Could not load your homework.</Text>
            <TouchableOpacity style={styles.btn} onPress={() => refetch()}><Text style={styles.btnText}>Retry</Text></TouchableOpacity>
          </View>
        ) : !groups?.length ? (
          <View style={styles.center}>
            <Text style={styles.emptyEmoji}>📝</Text>
            <Text style={styles.emptyTitle}>No homework right now</Text>
            <Text style={styles.emptyText}>When your teacher adds homework to a lesson, it will show up here.</Text>
          </View>
        ) : (
          <>
            {groups.map((g) => (
              <View key={g.lessonId} style={styles.card}>
                <View style={styles.cardHead}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.course} numberOfLines={1}>{g.courseTitle}</Text>
                    <Text style={styles.lesson}>{g.lessonTitle}</Text>
                  </View>
                  <TouchableOpacity style={styles.openBtn} onPress={() => router.push(`/course/${g.courseId}`)}>
                    <Text style={styles.openBtnText}>Open course →</Text>
                  </TouchableOpacity>
                </View>
                <HomeworkList items={g.items} />
              </View>
            ))}
            <TouchableOpacity onPress={() => router.push('/code-editor' as any)}>
              <Text style={styles.link}>💻 Practise in the Code Editor →</Text>
            </TouchableOpacity>
          </>
        )}
        <View style={{ height: 32 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  backBtn: { color: Colors.primary, fontSize: 20, fontWeight: '600', paddingRight: 8 },
  headerTitle: { color: '#fff', fontSize: 16, fontWeight: '700' },
  content: { padding: 16, gap: 14 },
  sub: { color: '#cbd5e1', fontSize: 13 },
  center: { alignItems: 'center', padding: 40, gap: 10 },
  emptyEmoji: { fontSize: 44 },
  emptyTitle: { color: '#fff', fontSize: 16, fontWeight: '700' },
  emptyText: { color: Colors.muted, fontSize: 13, textAlign: 'center', lineHeight: 19 },
  btn: { backgroundColor: Colors.primary, borderRadius: 10, paddingHorizontal: 20, paddingVertical: 10 },
  btnText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  card: { backgroundColor: Colors.card2, borderRadius: 16, borderWidth: 1, borderColor: Colors.border, padding: 14, gap: 12 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  course: { color: Colors.muted, fontSize: 11 },
  lesson: { color: '#fff', fontSize: 15, fontWeight: '800', marginTop: 2 },
  openBtn: { borderWidth: 1, borderColor: Colors.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  openBtnText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  link: { color: Colors.primary, fontSize: 14, fontWeight: '700', textAlign: 'center', marginTop: 4 },
});
