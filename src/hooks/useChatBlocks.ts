import { useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { chatApi } from '@/api';

const KEY = ['chat-blocks'] as const;

/**
 * The students this student chose to hide in the group chats. Hiding only changes what THIS student
 * sees; the chat endpoints are untouched, so the screens simply skip messages from these senders.
 * If the list can't be loaded, nothing is hidden (the chat keeps working).
 */
export function useChatBlocks() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: KEY,
    queryFn: chatApi.getBlocks,
    staleTime: 1000 * 60 * 5,
    retry: false,
  });

  const blocks = useMemo(() => data ?? [], [data]);
  const blockedIds = useMemo(() => new Set(blocks.map((b) => b.userId)), [blocks]);

  const block = useCallback(async (userId: string) => {
    await chatApi.block(userId);
    await qc.invalidateQueries({ queryKey: KEY });
  }, [qc]);

  const unblock = useCallback(async (userId: string) => {
    await chatApi.unblock(userId);
    await qc.invalidateQueries({ queryKey: KEY });
  }, [qc]);

  return { blocks, blockedIds, block, unblock, isLoading };
}
