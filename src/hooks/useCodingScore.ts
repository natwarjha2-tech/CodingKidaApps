import { useQuery } from '@tanstack/react-query';
import { codingBadgesApi } from '@/api/xp.api';
import { useAuthStore } from '@/store';

/**
 * The student's coding score from the server: Total Points, coins from coding, solved problems,
 * medals and submissions. Same numbers on every phone, the website and after a reinstall.
 * Query key ['coding-badges', userId]: screens that change the score invalidate ['coding-badges'].
 */
export function useCodingScore() {
  const userId = useAuthStore((s) => s.user?.id);
  return useQuery({
    queryKey: ['coding-badges', userId],
    queryFn: () => codingBadgesApi.get(),
    enabled: !!userId,
    staleTime: 15_000,
  });
}
