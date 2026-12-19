import { useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { achievementsApi } from '@/api';
import { LightColors as Colors, type Theme, useAppTheme, useThemedStyles } from '@/theme';
import type { Achievement } from '@/types';
import { ActivityCard, activityWhen } from '@/components/common/ActivityCard';
import { achievementCard } from '@/utils/activityCard.util';

type AchievementFilter = 'all' | 'quiz' | 'exercise' | 'weekly';

const FILTER_LABELS: { key: AchievementFilter; label: string; emoji: string }[] = [
  { key: 'all',      label: 'All',             emoji: '🏅' },
  { key: 'quiz',     label: 'Quiz',            emoji: '📝' },
  { key: 'exercise', label: 'Exercise',        emoji: '💻' },
  { key: 'weekly',   label: 'Weekly', emoji: '🔥' },
];

/** Badge types that belong to each filter category */
function filterMatch(badgeType: string, filter: AchievementFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'weekly')   return badgeType.startsWith('weekly-');
  if (filter === 'exercise') return badgeType.startsWith('exercise-');
  // quiz = everything else except coding- (Code Arena, removed from display)
  if (filter === 'quiz')     return !badgeType.startsWith('weekly-') && !badgeType.startsWith('exercise-') && !badgeType.startsWith('coding-');
  return false;
}

export default function AchievementsScreen() {
  const TH = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const Colors = TH.colors;
  const [filter, setFilter] = useState<AchievementFilter>('all');

  const { data, isLoading } = useQuery({
    queryKey: ['achievements'],
    queryFn: () => achievementsApi.get(),
    staleTime: 1000 * 60 * 5,
  });

  // Exclude old Code Arena (coding-*) medals — not relevant after moving to Scoreboard
  const achievements: Achievement[] = (data?.achievements ?? []).filter(
    (a) => !a.badgeType.startsWith('coding-')
  );

  const filtered = achievements.filter((a) => filterMatch(a.badgeType, filter));

  // Counts per filter for the badge on each pill
  const counts: Record<AchievementFilter, number> = {
    all:      achievements.length,
    quiz:     achievements.filter((a) => filterMatch(a.badgeType, 'quiz')).length,
    exercise: achievements.filter((a) => filterMatch(a.badgeType, 'exercise')).length,
    weekly:   achievements.filter((a) => filterMatch(a.badgeType, 'weekly')).length,
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.backBtn}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>🏅 My Achievements</Text>
        <View style={{ width: 50 }} />
      </View>

      {/* Total badge count */}
      {!isLoading && achievements.length > 0 && (
        <View style={styles.countRow}>
          <View style={styles.countBadge}>
            <Text style={styles.countBadgeText}>
              🏆 {achievements.length} Badge{achievements.length !== 1 ? 's' : ''} Earned
            </Text>
          </View>
        </View>
      )}

      {/* Filter pills — 4 fixed, always all visible */}
      {!isLoading && (
        <View style={styles.filterRow}>
          {FILTER_LABELS.map(({ key, label, emoji }) => (
            <TouchableOpacity
              key={key}
              style={[styles.filterPill, filter === key && styles.filterPillOn]}
              onPress={() => setFilter(key)}
              activeOpacity={0.8}
            >
              <Text style={[styles.filterText, filter === key && styles.filterTextOn]} numberOfLines={1}>
                {emoji} {label}
                {counts[key] > 0 ? ` (${counts[key]})` : ''}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        {isLoading ? (
          <View style={styles.loadingState}>
            <ActivityIndicator color={Colors.primary} size="large" />
            <Text style={styles.loadingText}>Loading achievements...</Text>
          </View>
        ) : filtered.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyEmoji}>
              {filter === 'quiz' ? '📝' : filter === 'exercise' ? '💻' : filter === 'weekly' ? '🔥' : '🏆'}
            </Text>
            <Text style={styles.emptyTitle}>
              {filter === 'all' ? 'No achievements yet' : `No ${FILTER_LABELS.find(f => f.key === filter)?.label} badges yet`}
            </Text>
            <Text style={styles.emptyText}>
              {filter === 'quiz'     ? 'Score 60%+ in quizzes to earn quiz medals.' :
               filter === 'exercise' ? 'Solve coding exercises to earn exercise medals.' :
               filter === 'weekly'   ? 'Join the weekly coding challenge to earn streak medals.' :
               'Complete quizzes, exercises and weekly challenges to earn badges!'}
            </Text>
          </View>
        ) : (
          filtered.map((achievement) => (
            <ActivityCard
              key={achievement.id}
              card={achievementCard(achievement)}
              when={`Earned on ${activityWhen(achievement.earnedAt || achievement.createdAt, false)}`}
            />
          ))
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

  countRow: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 4,
  },
  countBadge: {
    alignSelf: 'flex-start',
    backgroundColor: t.bg('rgba(251,191,36,0.1)'),
    borderWidth: 1,
    borderColor: t.line('rgba(251,191,36,0.2)'),
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  countBadgeText: { color: t.fg('#B45309'), fontSize: 13, fontWeight: '700' },

  filterRow: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 6,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  filterPill: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: t.bg('rgba(15,23,42,0.048)'),
  },
  filterPillOn: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  filterText: { color: Colors.muted, fontSize: 11.5, fontWeight: '700' },
  filterTextOn: { color: t.fg('#fff') },

  content: { padding: 16 },
  loadingState: { alignItems: 'center', padding: 60, gap: 12 },
  loadingText: { color: Colors.muted, fontSize: 15 },
  emptyState: { alignItems: 'center', padding: 60 },
  emptyEmoji: { fontSize: 48, marginBottom: 16 },
  emptyTitle: { color: t.fg('#1E2233'), fontSize: 16, fontWeight: '700', marginBottom: 8, textAlign: 'center' },
  emptyText: { color: Colors.muted, fontSize: 15, textAlign: 'center', lineHeight: 21 },
});
};
