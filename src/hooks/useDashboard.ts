import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { studentApi } from '@/api';
import { useAuthStore } from '@/store';

export const useDashboard = () => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  return useQuery({
    queryKey: ['dashboard'],
    queryFn: () => studentApi.getDashboard(),
    enabled: isAuthenticated,
    staleTime: 1000 * 60 * 2, // 2 min cache
    retry: 1,
  });
};

/** Ids of the courses on the student's account (from the same cached dashboard data). */
export const useEnrolledCourseIds = (): ReadonlySet<string> => {
  const { data } = useDashboard();
  return useMemo(() => new Set((data?.enrolledCourses ?? []).map((c) => c.id)), [data]);
};
