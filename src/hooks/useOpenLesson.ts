import { useCallback } from 'react';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { coursesApi } from '@/api';
import { useCourseStore } from '@/store';

/**
 * Open a lesson when only its course id and lesson id are known (Continue Learning,
 * Student Progress…). Loads the course (cached), sets it as the active course + lesson
 * so the lesson screen can play it, then opens the lesson. Falls back to the course page.
 * `query` is added to the lesson route, e.g. "?resume=1".
 */
export function useOpenLesson() {
  const queryClient = useQueryClient();
  const setActiveLesson = useCourseStore((s) => s.setActiveLesson);
  const setActiveCourse = useCourseStore((s) => s.setActiveCourse);

  return useCallback(async (courseId: string, lessonId: string, query = '') => {
    try {
      const res = await queryClient.fetchQuery({
        queryKey: ['course', courseId],
        queryFn: () => coursesApi.getById(courseId),
        staleTime: 1000 * 60 * 2,
      });
      const course = res?.course;
      const mod = course?.modules?.find((m) => m.lessons?.some((l) => l.id === lessonId));
      const lesson = mod?.lessons?.find((l) => l.id === lessonId);
      if (course && mod && lesson) {
        setActiveCourse(course);
        setActiveLesson(lesson, mod, course.id, course.title);
        router.push(`/lesson/${lessonId}${query}` as never);
      } else {
        router.push(`/course/${courseId}` as never);
      }
    } catch {
      router.push(`/course/${courseId}` as never);
    }
  }, [queryClient, setActiveCourse, setActiveLesson]);
}
