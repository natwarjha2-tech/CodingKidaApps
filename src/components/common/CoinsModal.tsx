import { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, Modal, ActivityIndicator } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { coinsApi } from '@/api';
import { useAuthStore } from '@/store';
import { coinCard } from '@/utils/activityCard.util';
import { ActivityCard, activityWhen } from './ActivityCard';
import type { CoinTransaction } from '@/types';
import { LightColors as Colors, Spacing, Typography, FontWeight, Radius, useThemedStyles, type Theme, useAppTheme } from '@/theme';

interface CoinsModalProps {
  visible: boolean;
  onClose: () => void;
}

export function CoinsModal({ visible, onClose }: CoinsModalProps) {
  const styles = useThemedStyles(makeStyles);
  const Colors = useAppTheme().colors;
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  const { data, isLoading } = useQuery({
    queryKey: ['coins'],
    queryFn: () => coinsApi.get(),
    enabled: isAuthenticated,
    staleTime: 1000 * 60 * 2,
  });

  // "Load more": older pages are kept here and start again whenever the first page changes.
  const [older, setOlder] = useState<CoinTransaction[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState(false);
  useEffect(() => { setOlder([]); setCursor(data?.nextCursor ?? null); setMoreError(false); }, [data]);

  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true); setMoreError(false);
    try {
      const page = await coinsApi.page(cursor);
      setOlder((o) => [...o, ...(page.transactions ?? [])]);
      setCursor(page.nextCursor ?? null);
    } catch {
      setMoreError(true);
    } finally {
      setLoadingMore(false);
    }
  };

  const totalCoins = data?.totalCoins ?? 0;
  const transactions = [...(data?.transactions ?? []), ...older];


  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={styles.container}>
          {/* Header */}
          <View style={styles.header}>
            <Text style={styles.title}>🪙 My Coins</Text>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <Text style={styles.closeBtnText}>✕</Text>
            </TouchableOpacity>
          </View>

          {/* Total Coins */}
          <View style={styles.totalSection}>
            <Text style={styles.totalCoins}>
              {isLoading ? '—' : totalCoins}
            </Text>
            <Text style={styles.totalLabel}>Total Coins Earned</Text>
          </View>

          {/* Recent Rewards */}
          <Text style={styles.sectionLabel}>Recent Rewards</Text>
          <ScrollView style={styles.transactions} showsVerticalScrollIndicator={false}>
            {transactions.length === 0 ? (
              <Text style={styles.emptyText}>No rewards yet. Complete quizzes to earn coins!</Text>
            ) : (
              transactions.map((tx, i) => (
                <ActivityCard key={tx.id ?? `${tx.createdAt}-${i}`} card={coinCard(tx)} when={activityWhen(tx.createdAt)} />
              ))
            )}
            {!!cursor && (
              <TouchableOpacity style={styles.moreBtn} onPress={loadMore} disabled={loadingMore}>
                {loadingMore
                  ? <ActivityIndicator size="small" color={Colors.coin} />
                  : <Text style={styles.moreText}>{moreError ? 'Could not load. Tap to try again' : 'Load more'}</Text>}
              </TouchableOpacity>
            )}
          </ScrollView>

          {/* Footer */}
          <View style={styles.footer}>
            <Text style={styles.footerText}>Redeem your coins for rewards in CK Mall</Text>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = (t: Theme) => {
  const Colors = t.colors;
  return StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'flex-end',
  },
  container: {
    backgroundColor: Colors.bg2,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    padding: Spacing.xl,
    maxHeight: '70%',
    borderWidth: 1,
    borderColor: t.line('rgba(245,158,11,0.2)'),
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.lg,
  },
  title: {
    color: Colors.ink,
    fontSize: Typography.lg,
    fontWeight: FontWeight.bold,
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: t.bg('rgba(15,23,42,0.12)'),
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnText: { color: Colors.muted, fontSize: Typography.sm },
  totalSection: {
    alignItems: 'center',
    paddingVertical: Spacing.lg,
    backgroundColor: t.bg('rgba(245,158,11,0.08)'),
    borderWidth: 1,
    borderColor: t.line('rgba(245,158,11,0.2)'),
    borderRadius: Radius.md,
    marginBottom: Spacing.lg,
  },
  totalCoins: {
    fontSize: 36,
    fontWeight: FontWeight.extrabold,
    color: Colors.coin,
  },
  totalLabel: {
    color: Colors.muted,
    fontSize: Typography.xs,
    marginTop: 4,
  },
  sectionLabel: {
    color: t.fg('rgba(30,34,51,0.7)'),
    fontSize: Typography.sm,
    fontWeight: FontWeight.semibold,
    marginBottom: Spacing.sm,
  },
  transactions: {
    maxHeight: 420,
  },
  moreBtn: {
    alignItems: 'center',
    paddingVertical: Spacing.md,
  },
  moreText: {
    color: Colors.coin,
    fontSize: Typography.sm,
    fontWeight: FontWeight.semibold,
  },
  emptyText: {
    color: Colors.muted,
    fontSize: Typography.sm,
    textAlign: 'center',
    paddingVertical: Spacing.xl,
  },
  footer: {
    marginTop: Spacing.lg,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: t.line('rgba(15,23,42,0.072)'),
    alignItems: 'center',
  },
  footerText: {
    color: Colors.muted,
    fontSize: Typography.xs,
  },
});
};
