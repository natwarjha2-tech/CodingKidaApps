import { View, Text, ScrollView, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { achievementsApi } from '@/api';
import { Colors } from '@/theme';
import type { Achievement } from '@/types';
import { ActivityCard, activityWhen } from '@/components/common/ActivityCard';
import { achievementCard } from '@/utils/activityCard.util';

export default function AchievementsScreen() {
  const { data, isLoading } = useQuery({
    queryKey: ['achievements'],
    queryFn: () => achievementsApi.get(),
    staleTime: 1000 * 60 * 5, // 5 min cache - instant on revisit
  });

  const achievements: Achievement[] = data?.achievements ?? [];

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.backBtn}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>My Achievements</Text>
        <View style={{ width: 50 }} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        {/* Badges earned count (mirrors desktop) */}
        {!isLoading && achievements.length > 0 && (
          <View style={styles.countBadge}>
            <Text style={styles.countBadgeText}>🏆 {achievements.length} Badge{achievements.length !== 1 ? 's' : ''} Earned</Text>
          </View>
        )}
        {isLoading ? (
          <View style={styles.loadingState}>
            <ActivityIndicator color={Colors.primary} size="large" />
            <Text style={styles.loadingText}>Loading achievements...</Text>
          </View>
        ) : achievements.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyEmoji}>🏆</Text>
            <Text style={styles.emptyTitle}>No achievements yet</Text>
            <Text style={styles.emptyText}>Score 60% or more in quizzes and solve coding exercises to earn medals!</Text>
          </View>
        ) : (
          achievements.map((achievement) => (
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

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  backBtn: { color: Colors.primary, fontSize: 20, fontWeight: '600', paddingRight: 8 },
  headerTitle: { color: '#fff', fontSize: 16, fontWeight: '700' },
  content: { padding: 16 },
  loadingState: { alignItems: 'center', padding: 60, gap: 12 },
  loadingText: { color: Colors.muted, fontSize: 14 },
  emptyState: { alignItems: 'center', padding: 60 },
  emptyEmoji: { fontSize: 48, marginBottom: 16 },
  emptyTitle: { color: '#fff', fontSize: 16, fontWeight: '700', marginBottom: 8 },
  emptyText: { color: Colors.muted, fontSize: 14 },
  countBadge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(251,191,36,0.1)', borderWidth: 1, borderColor: 'rgba(251,191,36,0.2)',
    borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6, marginBottom: 16,
  },
  countBadgeText: { color: '#fbbf24', fontSize: 12, fontWeight: '700' },
});
