import { useState, useEffect, useCallback } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, StyleSheet,
  RefreshControl, ActivityIndicator, Alert, Modal, ScrollView,
} from 'react-native';
import { EmptyState } from '@/components/fun';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { LightColors as Colors, type Theme, useAppTheme, useThemedStyles } from '@/theme';
import { CertificateViewer } from '@/components/finalTest/CertificateViewer';
import { ActivityCard, activityWhen } from '@/components/common/ActivityCard';
import { useNotifications, patchNotificationsCache, NOTIFICATIONS_QUERY_KEY } from '@/hooks';
import {
  markNotifAsRead,
  markAllNotifsAsRead,
  deleteNotif,
  clearAllNotifs,
  type NotifItem,
} from '@/services/notification.service';
import type { ActivityCardData, ActivityKind } from '@/types';

// ═══════════════════════════════════════════════════════
// BUILD AN ActivityCardData FROM A NOTIFICATION
// (lets us reuse the same achievement card look)
// ═══════════════════════════════════════════════════════

/** Map notification type → ActivityKind colour scheme */
function notifKind(type: string): ActivityKind {
  switch (type) {
    case 'achievement':
    case 'leaderboard_winner':
    case 'weekly_streak':     return 'weekly';
    case 'course_enrolled':
    case 'new_course':
    case 'certificate_earned':
    case 'new_homework':      return 'exercise';
    case 'coins_earned':
    case 'coupon_redeemed':
    case 'welcome':           return 'reward';
    case 'coins_spent':       return 'mall';
    case 'lesson_question':
    case 'lesson_answer':     return 'arena';
    default:                  return 'quiz';
  }
}

function getIcon(type: string): string {
  switch (type) {
    case 'course_enrolled':    return '✅';
    case 'payment_failed':     return '❌';
    case 'new_course':         return '🚀';
    case 'achievement':        return '🏆';
    case 'certificate_earned': return '🎓';
    case 'weekly_streak':      return '🔥';
    case 'leaderboard_winner': return '🥇';
    case 'app_update':         return '🔄';
    case 'coins_earned':       return '🪙';
    case 'coins_spent':        return '🪙';
    case 'badge_lost':         return '📊';
    case 'password_changed':   return '🔒';
    case 'new_homework':       return '📝';
    case 'lesson_question':    return '💬';
    case 'lesson_answer':      return '💬';
    case 'coupon_redeemed':    return '🎁';
    case 'welcome':            return '🚀';
    case 'download_expiring':  return '⏳';
    case 'custom':             return '📣';
    default:                   return '🔔';
  }
}

/** Human-readable tag line from notification type */
function notifTag(type: string): string {
  switch (type) {
    case 'course_enrolled':    return 'ENROLLED';
    case 'payment_failed':     return 'PAYMENT';
    case 'new_course':         return 'NEW COURSE';
    case 'achievement':        return 'ACHIEVEMENT';
    case 'certificate_earned': return 'CERTIFICATE';
    case 'weekly_streak':      return 'STREAK';
    case 'leaderboard_winner': return 'LEADERBOARD';
    case 'app_update':         return 'UPDATE';
    case 'coins_earned':       return 'COINS EARNED';
    case 'coins_spent':        return 'COINS SPENT';
    case 'badge_lost':         return 'BADGE';
    case 'password_changed':   return 'SECURITY';
    case 'new_homework':       return 'HOMEWORK';
    case 'lesson_question':    return 'QUESTION';
    case 'lesson_answer':      return 'ANSWER';
    case 'coupon_redeemed':    return 'COUPON';
    case 'welcome':            return 'WELCOME';
    case 'download_expiring':  return 'DOWNLOAD';
    default:                   return 'NOTIFICATION';
  }
}

/** Pull course/module/lesson breadcrumb from notification metadata */
function notifPath(meta: Record<string, unknown> | null): ActivityCardData['path'] {
  if (!meta) return [];
  const steps: ActivityCardData['path'] = [];
  if (typeof meta.courseTitle === 'string' && meta.courseTitle)
    steps.push({ icon: '📚', label: meta.courseTitle });
  if (typeof meta.moduleTitle === 'string' && meta.moduleTitle)
    steps.push({ icon: '📦', label: meta.moduleTitle });
  if (typeof meta.lessonTitle === 'string' && meta.lessonTitle)
    steps.push({ icon: '🎬', label: meta.lessonTitle });
  return steps;
}

/**
 * "Problem solved! +N coins" (lesson coding exercise or Code Arena): same card as the
 * coins history — the problem name as the title, then where it was solved.
 * metadata: { problemTitle, where: "C › Module 3 › Lesson 3" | "Code Arena", difficulty, coins }
 */
function solvedProblemNotifCard(item: NotifItem): ActivityCardData | null {
  const meta = (item.metadata ?? {}) as Record<string, unknown>;
  const title = typeof meta.problemTitle === 'string' ? meta.problemTitle.trim() : '';
  if (item.type !== 'coins_earned' || !title) return null;
  const where = typeof meta.where === 'string' ? meta.where.trim() : '';
  const diff = typeof meta.difficulty === 'string' ? meta.difficulty.trim() : '';
  const arena = !where || /code arena/i.test(where);
  const parts = where.split('›').map((s) => s.trim()).filter(Boolean);
  const icons = ['📚', '📦', '🎬'];
  const path: ActivityCardData['path'] = arena
    ? [{ icon: '🏟️', label: 'Code Arena' }, ...(diff ? [{ icon: '🎯', label: diff }] : [])]
    : parts.slice(0, 3).map((label, i) => ({ icon: icons[i], label }));
  const coins = typeof meta.coins === 'number' ? meta.coins : 0;
  return {
    kind: arena ? 'arena' : 'exercise',
    icon: '💻',
    title,
    tag: ['PROBLEM SOLVED', arena ? '' : diff.toUpperCase()].filter(Boolean).join(' · '),
    path,
    coins,
  };
}

/** Short congratulation under the card: `before` **bold** `after`. */
type CelebrateText = { before: string; bold: string; after: string };

/**
 * Achievement-type notifications shown neatly: the card holds the facts (what, where,
 * rank, coins) and the text below is only a short congratulation, never a repeat.
 *  - lesson medal (quiz or exercise): body `… earned the "Quiz Gold" achievement in C › M › L.`
 *  - weekly coding challenge medal:   metadata { problemTitle, weekLabel, rank, solvedOn, coins, badgeType }
 *  - leaderboard rank (coding problem): metadata { problemTitle, rank, coinsAwarded, course/module/lesson }
 *  - weekly streak:                   metadata { weekNumber, courseName }
 */
function celebrationNotif(item: NotifItem): { card: ActivityCardData; text: CelebrateText } | null {
  const meta = (item.metadata ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const num = (v: unknown) => (typeof v === 'number' ? v : 0);
  const kind = notifKind(item.type);

  if (item.type === 'achievement') {
    // Lesson medal (quiz / exercise)
    const m = /earned the "([^"]+)" achievement/.exec(item.body || '');
    if (m) {
      const name = m[1].trim();
      // badgeType: quiz = super-master / master / pro (older names), exercise = exercise-gold / -silver / -bronze
      const type = str(meta.badgeType);
      const area = /^exercise/.test(type) || /exercise/i.test(name) ? 'exercises'
        : /^(super-master|master|pro)$/.test(type) || /quiz/i.test(name) ? 'quiz' : '';
      const icon = /gold|super-master/i.test(`${name} ${type}`) ? '🥇'
        : /silver|^master$/i.test(name) || type === 'master' ? '🥈'
        : /bronze|^pro$/i.test(name) || type === 'pro' ? '🥉' : '🏆';
      return {
        card: { kind, icon, title: name, tag: 'ACHIEVEMENT UNLOCKED', path: notifPath(item.metadata), coins: 0 },
        text: {
          before: '🎉 Congratulations! You unlocked the ',
          bold: name,
          after: ` badge${area ? ` for this lesson's ${area}` : ''}.\nKeep learning to unlock more! 🚀`,
        },
      };
    }
    // Weekly coding challenge medal
    const problem = str(meta.problemTitle);
    const week = str(meta.weekLabel);
    if (problem && week) {
      const medalIcon = (item.title || '').trim().split(/\s+/)[0] || '🏅';
      const medal = str(meta.badgeType) || 'Medal';
      const details: ActivityCardData['details'] = [];
      if (num(meta.rank)) details.push({ label: 'Rank', value: `#${num(meta.rank)}` });
      if (str(meta.solvedOn)) details.push({ label: 'Solved on', value: str(meta.solvedOn) });
      return {
        card: {
          kind, icon: medalIcon, title: problem, tag: `WEEKLY CHALLENGE · ${medal.toUpperCase()}`,
          path: [{ icon: '🏟️', label: 'Weekly Coding Challenge' }, { icon: '📅', label: week }],
          details: details.length ? details : undefined, coins: num(meta.coins),
        },
        text: { before: '🎉 Congratulations! You won the ', bold: `${medalIcon} ${medal} medal`, after: ' in the Weekly Coding Challenge. See you next week! 💪' },
      };
    }
    return null;
  }

  if (item.type === 'leaderboard_winner') {
    const problem = str(meta.problemTitle);
    const rank = num(meta.rank);
    if (!problem || !rank) return null;
    const path = notifPath(item.metadata);
    return {
      card: {
        kind, icon: '🥇', title: problem, tag: `LEADERBOARD · RANK #${rank}`,
        path: path.length ? path : [{ icon: '🏟️', label: 'Code Arena' }],
        coins: num(meta.coinsAwarded),
      },
      text: { before: '🎉 Congratulations! You reached ', bold: `rank #${rank}`, after: ' on the leaderboard. Keep coding to stay on top! 🚀' },
    };
  }

  if (item.type === 'weekly_streak') {
    const weeks = num(meta.weekNumber);
    const course = str(meta.courseName);
    if (!weeks) return null;
    return {
      card: {
        kind, icon: '🔥', title: `${weeks}-week streak`, tag: 'STREAK ACHIEVED',
        path: course ? [{ icon: '📚', label: course }] : [], coins: 0,
      },
      text: { before: '🔥 Amazing! You learned ', bold: `${weeks} week${weeks === 1 ? '' : 's'} in a row`, after: '. Keep the streak going!' },
    };
  }

  return null;
}

/** Build an ActivityCardData from any NotifItem */
function notifToCard(item: NotifItem): ActivityCardData {
  const solved = solvedProblemNotifCard(item);
  if (solved) return solved;
  const celebration = celebrationNotif(item);
  if (celebration) return celebration.card;
  const meta = item.metadata ?? {};
  const details: ActivityCardData['details'] = [];
  if (typeof meta.score === 'number') details.push({ label: 'Score', value: `${meta.score}%` });
  if (typeof meta.rank === 'number') details.push({ label: 'Rank', value: `#${meta.rank}` });
  if (typeof meta.coins === 'number' && meta.coins !== 0)
    details.push({ label: 'Coins', value: `${meta.coins > 0 ? '+' : ''}${meta.coins}` });
  if (typeof meta.courseName === 'string' && meta.courseName)
    details.push({ label: 'Course', value: meta.courseName });

  const coins =
    typeof meta.coins === 'number' ? meta.coins :
    item.type === 'coins_earned' ? (typeof meta.amount === 'number' ? meta.amount : 0) :
    item.type === 'coins_spent'  ? (typeof meta.amount === 'number' ? -meta.amount : 0) : 0;

  return {
    kind: notifKind(item.type),
    icon: getIcon(item.type),
    title: item.title,
    tag: notifTag(item.type),
    path: notifPath(item.metadata),
    details: details.length ? details : undefined,
    coins,
  };
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < 60000) return 'Just now';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
  if (diff < 172800000) return 'Yesterday';
  return `${Math.floor(diff / 86400000)}d ago`;
}

// ═══════════════════════════════════════════════════════
// NOTIFICATION LIST ITEM — same ActivityCard look
// ═══════════════════════════════════════════════════════

function NotifCard({
  item,
  onPress,
  onDelete,
}: {
  item: NotifItem;
  onPress: (item: NotifItem) => void;
  onDelete: (id: string) => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const card = notifToCard(item);
  return (
    <View style={[styles.cardWrapper, !item.read && styles.cardWrapperUnread]}>
      {/* Unread dot */}
      {!item.read && <View style={styles.unreadDot} />}

      {/* Delete button */}
      <TouchableOpacity
        style={styles.deleteBtn}
        onPress={() => onDelete(item.id)}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
      >
        <Text style={styles.deleteBtnText}>✕</Text>
      </TouchableOpacity>

      {/* Wrap the card in TouchableOpacity so the whole card is tappable
          but no "▶ Practise" label appears (that only shows when onPress
          is passed directly to ActivityCard) */}
      <TouchableOpacity activeOpacity={0.8} onPress={() => onPress(item)}>
        <ActivityCard
          card={card}
          when={timeAgo(item.createdAt)}
        />
      </TouchableOpacity>
    </View>
  );
}

// ═══════════════════════════════════════════════════════
// DETAIL MODAL — ActivityCard + full body text
// ═══════════════════════════════════════════════════════

function NotifDetail({
  item,
  onClose,
}: {
  item: NotifItem;
  onClose: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const card = notifToCard(item);
  const celebrate = celebrationNotif(item)?.text;
  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      {/* Backdrop is a separate layer (tap outside = close); the sheet is a plain View
          so it never takes the finger from the ScrollView (scrolling works). */}
      <View style={styles.overlay}>
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          {/* Close button */}
          <TouchableOpacity
            onPress={onClose}
            style={styles.closeBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text style={styles.closeBtnText}>✕</Text>
          </TouchableOpacity>

          {/* flexShrink: fits inside the sheet's maxHeight and scrolls when longer. */}
          <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={styles.sheetBody} showsVerticalScrollIndicator>

            {/* Same card design as the list */}
            <ActivityCard card={card} when={activityWhen(item.createdAt)} />

            {/* Full notification body below the card — not for "Problem solved": its card
                already shows the problem, where and coins, so the same card shows again only. */}
            {celebrate ? (
              <View style={styles.msgBox}>
                <Text style={styles.msgText}>
                  {celebrate.before}
                  <Text style={{ fontWeight: '800' }}>{celebrate.bold}</Text>
                  {celebrate.after}
                </Text>
              </View>
            ) : !solvedProblemNotifCard(item) && (
              <View style={styles.msgBox}>
                <Text style={styles.msgText}>{item.body}</Text>
              </View>
            )}
          </ScrollView>

          {/* Footer */}
          <View style={styles.sheetFooter}>
            <TouchableOpacity style={styles.sheetFooterBtn} onPress={onClose}>
              <Text style={styles.sheetFooterBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

// ═══════════════════════════════════════════════════════
// NOTIFICATIONS SCREEN
// ═══════════════════════════════════════════════════════

export default function NotificationsScreen() {
  const TH = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const Colors = TH.colors;
  const params = useLocalSearchParams<{ open?: string }>();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<NotifItem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [cert, setCert] = useState<{ code: string; courseTitle?: string; percent?: number } | null>(null);

  const { data, isLoading, refetch } = useNotifications();
  const items = data?.items ?? [];
  const unreadCount = data?.unreadCount ?? 0;
  const loading = isLoading && items.length === 0;

  const loadNotifications = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try { await refetch(); } finally { setRefreshing(false); }
  }, [refetch]);

  const handlePress = useCallback((item: NotifItem) => {
    if (!item.read) {
      patchNotificationsCache(queryClient, (list) => list.map(n => n.id === item.id ? { ...n, read: true } : n));
      markNotifAsRead(item.id);
    }

    if (item.type === 'lesson_question' || item.type === 'lesson_answer') {
      const meta = (item.metadata || {}) as Record<string, unknown>;
      let lessonId = typeof meta.lessonId === 'string' ? meta.lessonId : '';
      if (!lessonId && item.action?.type === 'deeplink' && item.action.target) {
        const m = item.action.target.match(/\/lesson\/([^/?#]+)/);
        if (m) lessonId = m[1];
      }
      if (lessonId) { router.push(`/lesson/${lessonId}?tab=asknow`); return; }
    }

    if (item.type === 'certificate_earned') {
      const meta = (item.metadata || {}) as Record<string, unknown>;
      let code = typeof meta.certificateCode === 'string' ? meta.certificateCode : '';
      if (!code && item.action?.type === 'deeplink' && item.action.target) {
        const m = item.action.target.match(/\/certificate\/([^/?#]+)/);
        if (m) code = m[1];
      }
      if (code) {
        setCert({
          code,
          courseTitle: typeof meta.courseTitle === 'string' ? meta.courseTitle : undefined,
          percent: typeof meta.percent === 'number' ? meta.percent : undefined,
        });
        return;
      }
    }

    setSelected({ ...item, read: true });
  }, [queryClient]);

  useEffect(() => {
    if (!params.open || items.length === 0) return;
    const match = items.find(n => n.id === params.open);
    if (match) handlePress(match);
  }, [params.open, items, handlePress]);

  const handleDelete = useCallback(async (id: string) => {
    patchNotificationsCache(queryClient, (list) => list.filter(n => n.id !== id));
    deleteNotif(id);
  }, [queryClient]);

  const handleMarkAllRead = useCallback(async () => {
    patchNotificationsCache(queryClient, (list) => list.map(n => ({ ...n, read: true })));
    markAllNotifsAsRead();
  }, [queryClient]);

  const handleClearAll = useCallback(() => {
    Alert.alert('Clear All', 'Are you sure you want to delete all notifications?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear', style: 'destructive', onPress: () => {
          queryClient.setQueryData(NOTIFICATIONS_QUERY_KEY, { items: [], nextCursor: null, unreadCount: 0 });
          clearAllNotifs();
        },
      },
    ]);
  }, [queryClient]);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backBtnText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>
          Notifications {unreadCount > 0 ? `(${unreadCount})` : ''}
        </Text>
        <View style={styles.headerActions}>
          {unreadCount > 0 && (
            <TouchableOpacity onPress={handleMarkAllRead} style={styles.headerBtn}>
              <Text style={styles.headerBtnText}>Read all</Text>
            </TouchableOpacity>
          )}
          {items.length > 0 && (
            <TouchableOpacity onPress={handleClearAll} style={[styles.headerBtn, styles.headerBtnDanger]}>
              <Text style={[styles.headerBtnText, styles.headerBtnTextDanger]}>Clear</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Content */}
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={Colors.purple} size="large" />
        </View>
      ) : items.length === 0 ? (
        <View style={styles.center}>
          <EmptyState emoji="🔔" title="No notifications yet" message="You'll see course updates, achievements, and more here." />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={item => item.id}
          renderItem={({ item }) => (
            <NotifCard item={item} onPress={handlePress} onDelete={handleDelete} />
          )}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadNotifications(true)}
              tintColor={Colors.purple}
            />
          }
          contentContainerStyle={styles.list}
        />
      )}

      <CertificateViewer
        code={cert?.code ?? null}
        visible={!!cert}
        onClose={() => setCert(null)}
        info={{ courseTitle: cert?.courseTitle, percent: cert?.percent }}
      />

      {selected && (
        <NotifDetail item={selected} onClose={() => setSelected(null)} />
      )}
    </SafeAreaView>
  );
}

// ═══════════════════════════════════════════════════════
// STYLES
// ═══════════════════════════════════════════════════════

const makeStyles = (t: Theme) => {
  const Colors = t.colors;
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },

  header: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: t.bg('#FFFFFF'),
  },
  backBtn: { paddingRight: 12 },
  backBtnText: { color: Colors.purple, fontSize: 15, fontWeight: '600' },
  headerTitle: { flex: 1, color: t.fg('#1E2233'), fontSize: 18, fontWeight: '800' },
  headerActions: { flexDirection: 'row', gap: 8 },
  headerBtn: {
    paddingHorizontal: 10, paddingVertical: 5,
    borderRadius: 8, backgroundColor: t.bg('rgba(124,58,237,0.12)'),
  },
  headerBtnDanger: { backgroundColor: t.bg('rgba(239,68,68,0.1)') },
  headerBtnText: { color: Colors.purple, fontSize: 13, fontWeight: '600' },
  headerBtnTextDanger: { color: t.fg('#ef4444') },

  list: { padding: 12, paddingBottom: 24 },

  /* Wrapper lets us position the unread dot and delete button over the ActivityCard */
  cardWrapper: {
    position: 'relative',
    marginBottom: 4,
  },
  cardWrapperUnread: {
    borderRadius: 24,
    borderWidth: 1,
    borderColor: t.line('rgba(124,58,237,0.35)'),
  },
  unreadDot: {
    position: 'absolute', zIndex: 10,
    top: 6, right: 6,
    width: 9, height: 9, borderRadius: 5,
    backgroundColor: Colors.purple,
    shadowColor: Colors.purple, shadowOpacity: 0.6, shadowRadius: 4,
    elevation: 4,
  },
  deleteBtn: {
    position: 'absolute', zIndex: 10,
    top: 8, left: 8,
    padding: 6,
    borderRadius: 10,
    backgroundColor: t.bg('rgba(15,23,42,0.072)'),
  },
  deleteBtnText: { color: t.fg('rgba(30,34,51,0.3)'), fontSize: 13, fontWeight: '700' },

  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  emptyIcon: { fontSize: 40, marginBottom: 12 },
  emptyTitle: { color: Colors.text, fontSize: 16, fontWeight: '700', marginBottom: 6 },
  emptySubtitle: { color: Colors.muted, fontSize: 14, textAlign: 'center', lineHeight: 20 },

  /* Detail modal */
  overlay: {
    flex: 1, backgroundColor: t.bg('rgba(0,0,0,0.65)'),
    alignItems: 'center', justifyContent: 'center', padding: 20,
  },
  sheet: {
    width: '100%', maxWidth: 440, maxHeight: '88%',
    backgroundColor: Colors.bg,
    borderRadius: 24, borderWidth: 1, borderColor: Colors.border,
    overflow: 'hidden',
  },
  closeBtn: {
    position: 'absolute', zIndex: 10,
    top: 14, right: 14,
    width: 30, height: 30, borderRadius: 10,
    backgroundColor: t.bg('rgba(15,23,42,0.096)'),
    alignItems: 'center', justifyContent: 'center',
  },
  closeBtnText: { color: t.fg('rgba(30,34,51,0.55)'), fontSize: 14, fontWeight: '700' },
  sheetBody: { padding: 16, paddingTop: 14, paddingBottom: 8 },
  msgBox: {
    marginTop: 12, marginHorizontal: 2,
    padding: 14, borderRadius: 16,
    backgroundColor: t.bg('rgba(15,23,42,0.048)'),
    borderWidth: 1, borderColor: Colors.border,
  },
  msgText: { color: t.fg('rgba(30,34,51,0.75)'), fontSize: 15, lineHeight: 23 },
  sheetFooter: {
    flexDirection: 'row', justifyContent: 'flex-end',
    padding: 14, borderTopWidth: 1, borderTopColor: Colors.border,
  },
  sheetFooterBtn: {
    paddingHorizontal: 20, paddingVertical: 10,
    borderRadius: 12, backgroundColor: t.bg('rgba(15,23,42,0.096)'),
  },
  sheetFooterBtnText: { color: Colors.text, fontSize: 15, fontWeight: '700' },
});
};
