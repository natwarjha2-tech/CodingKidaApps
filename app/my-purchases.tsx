import { useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, ActivityIndicator, TextInput } from 'react-native';
import { EmptyState } from '@/components/fun';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/api';
import { LightColors as Colors, type Theme, useAppTheme, useThemedStyles } from '@/theme';

const PER_PAGE = 6;

function formatDate(dateStr?: string): string {
  if (!dateStr) return '';
  return new Date(dateStr).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

// Course logo emoji by title (mobile version of desktop _ordCourseLogo)
function courseLogo(title?: string): { emoji: string; bg: string } {
  const ct = (title || '').toLowerCase().trim();
  if (ct.includes('java') && !ct.includes('javascript')) return { emoji: '☕', bg: 'rgba(249,115,22,0.12)' };
  if (ct.includes('python')) return { emoji: '🐍', bg: 'rgba(16,185,129,0.12)' };
  if (ct === 'c' || ct.startsWith('c ') || ct.includes('c programming') || ct.includes('c lang')) return { emoji: '⚙️', bg: 'rgba(34,211,238,0.12)' };
  if (ct.includes('javascript') || ct.includes(' js')) return { emoji: '📜', bg: 'rgba(251,191,36,0.12)' };
  if (ct.includes('html') || ct.includes('web')) return { emoji: '🌐', bg: 'rgba(239,68,68,0.12)' };
  if (ct.includes('react')) return { emoji: '⚛️', bg: 'rgba(34,211,238,0.12)' };
  return { emoji: '📚', bg: 'rgba(139,92,246,0.1)' };
}

interface OrderRow { id: string; status: string; courseId?: string; courseTitle?: string; createdAt: string }

/**
 * Course history: which courses were added to this account, and when.
 *
 * The app sells nothing (Google Play Payments policy), so this screen shows no amounts, totals,
 * order numbers, or failed / pending payments. Only courses that are really on the account
 * (status "success") are listed. The data and the route are unchanged, so the website, the
 * desktop app and links into this screen keep working.
 */
export default function MyPurchasesScreen() {
  const TH = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const Colors = TH.colors;
  const { data, isLoading } = useQuery({
    queryKey: ['my-orders'],
    queryFn: async () => {
      const res = await apiClient.get<{ success: boolean; orders: OrderRow[] }>('/api/student/orders');
      return res.data;
    },
    staleTime: 1000 * 60 * 5,
  });

  const added = useMemo(() => (data?.orders ?? []).filter((o) => o.status === 'success'), [data]);

  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'latest' | 'oldest'>('latest');
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    const list = q ? added.filter((o) => (o.courseTitle || '').toLowerCase().includes(q)) : added;
    return [...list].sort((a, b) => {
      const d = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      return sort === 'oldest' ? d : -d;
    });
  }, [added, search, sort]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * PER_PAGE, safePage * PER_PAGE);
  const showFrom = filtered.length === 0 ? 0 : (safePage - 1) * PER_PAGE + 1;
  const showTo = Math.min(safePage * PER_PAGE, filtered.length);

  const applyControls = (fn: () => void) => { fn(); setPage(1); };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.backBtn}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>🧾 Course History</Text>
        <View style={{ width: 50 }} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {isLoading ? (
          <View style={styles.loadingState}>
            <ActivityIndicator color={Colors.primary} size="large" />
            <Text style={styles.loadingText}>Loading...</Text>
          </View>
        ) : added.length === 0 ? (
          <EmptyState emoji="📚" title="No courses yet" message="Courses added to your account appear here." />
        ) : (
          <>
            <View style={styles.statCard}>
              <Text style={[styles.statValue, { color: Colors.success }]}>{added.length}</Text>
              <Text style={styles.statLabel}>Course{added.length === 1 ? '' : 's'} on your account</Text>
            </View>

            <View style={styles.searchWrap}>
              <Text style={styles.searchIcon}>🔍</Text>
              <TextInput
                style={styles.searchInput}
                placeholder="Search by course"
                placeholderTextColor={Colors.muted}
                value={search}
                onChangeText={(t) => applyControls(() => setSearch(t))}
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>

            <View style={styles.historyHead}>
              <Text style={styles.historyTitle}>History</Text>
              <TouchableOpacity
                style={styles.sortBtn}
                onPress={() => applyControls(() => setSort((s) => (s === 'latest' ? 'oldest' : 'latest')))}
              >
                <Text style={styles.sortText}>{sort === 'latest' ? 'Latest First' : 'Oldest First'} ⇅</Text>
              </TouchableOpacity>
            </View>

            {pageRows.length === 0 ? (
              <View style={styles.noResults}>
                <Text style={styles.noResultsText}>No courses found. Try a different search.</Text>
              </View>
            ) : (
              pageRows.map((row) => {
                const logo = courseLogo(row.courseTitle);
                return (
                  <View key={row.id} style={styles.rowCard}>
                    <View style={[styles.rowIcon, { backgroundColor: logo.bg }]}>
                      <Text style={{ fontSize: 20 }}>{logo.emoji}</Text>
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.rowTitle} numberOfLines={1}>{row.courseTitle || 'Course'}</Text>
                      <Text style={styles.rowDate}>Added on {formatDate(row.createdAt)}</Text>
                      {row.courseId ? (
                        <TouchableOpacity onPress={() => router.push(`/course/${row.courseId}`)}>
                          <Text style={styles.viewDetails}>Open course ›</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                    <Text style={styles.rowStatus}>✓ Added</Text>
                  </View>
                );
              })
            )}

            <View style={styles.footer}>
              <Text style={styles.footerText}>
                Showing {showFrom} to {showTo} of {filtered.length}
              </Text>
              {totalPages > 1 && (
                <View style={styles.pagination}>
                  <TouchableOpacity
                    style={[styles.pageBtn, safePage <= 1 && styles.pageBtnDisabled]}
                    disabled={safePage <= 1}
                    onPress={() => setPage(safePage - 1)}
                  >
                    <Text style={styles.pageBtnText}>‹</Text>
                  </TouchableOpacity>
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                    <TouchableOpacity
                      key={p}
                      style={[styles.pageBtn, p === safePage && styles.pageBtnActive]}
                      onPress={() => setPage(p)}
                    >
                      <Text style={[styles.pageBtnText, p === safePage && { color: TH.fg('#fff') }]}>{p}</Text>
                    </TouchableOpacity>
                  ))}
                  <TouchableOpacity
                    style={[styles.pageBtn, safePage >= totalPages && styles.pageBtnDisabled]}
                    disabled={safePage >= totalPages}
                    onPress={() => setPage(safePage + 1)}
                  >
                    <Text style={styles.pageBtnText}>›</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          </>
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
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: t.bg('#FFFFFF'),
  },
  backBtn: { color: t.fg('#1E2233'), fontSize: 24, fontWeight: '600', paddingRight: 12, minWidth: 32 },
  headerTitle: { color: t.fg('#1E2233'), fontSize: 18, fontWeight: '800' },
  content: { padding: 16 },
  loadingState: { alignItems: 'center', padding: 60, gap: 12 },
  loadingText: { color: Colors.muted, fontSize: 15 },
  emptyState: { alignItems: 'center', padding: 60 },
  emptyEmoji: { fontSize: 48, marginBottom: 16 },
  emptyTitle: { color: t.fg('#1E2233'), fontSize: 16, fontWeight: '700', marginBottom: 8 },
  emptyText: { color: Colors.muted, fontSize: 14, textAlign: 'center' },

  statCard: {
    backgroundColor: Colors.card2, borderRadius: 14, padding: 16, marginBottom: 16,
    alignItems: 'center', borderWidth: 1, borderColor: Colors.border,
  },
  statValue: { fontSize: 20, fontWeight: '800', marginBottom: 4 },
  statLabel: { color: Colors.muted, fontSize: 13 },

  searchWrap: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: Colors.card2, borderRadius: 12,
    paddingHorizontal: 12, borderWidth: 1, borderColor: Colors.border, marginBottom: 16,
  },
  searchIcon: { fontSize: 15 },
  searchInput: { flex: 1, color: t.fg('#1E2233'), fontSize: 15, paddingVertical: 11 },

  historyHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  historyTitle: { color: t.fg('#1E2233'), fontSize: 15, fontWeight: '700' },
  sortBtn: {
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8,
    backgroundColor: t.bg('rgba(15,23,42,0.06)'), borderWidth: 1, borderColor: Colors.border,
  },
  sortText: { color: Colors.muted, fontSize: 13, fontWeight: '600' },

  rowCard: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 12,
    backgroundColor: Colors.card2, borderRadius: 14, padding: 14,
    marginBottom: 10, borderWidth: 1, borderColor: Colors.border, borderLeftWidth: 3, borderLeftColor: Colors.success,
  },
  rowIcon: {
    width: 42, height: 42, borderRadius: 12,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  rowTitle: { color: t.fg('#1E2233'), fontSize: 15, fontWeight: '700', marginBottom: 3 },
  rowDate: { color: Colors.muted, fontSize: 12, marginBottom: 4 },
  viewDetails: { color: Colors.primary, fontSize: 13, fontWeight: '600' },
  rowStatus: { color: Colors.success, fontSize: 12, fontWeight: '700' },

  noResults: { alignItems: 'center', padding: 30 },
  noResultsText: { color: Colors.muted, fontSize: 14, textAlign: 'center' },

  footer: { marginTop: 8, alignItems: 'center', gap: 12 },
  footerText: { color: Colors.muted, fontSize: 13 },
  pagination: { flexDirection: 'row', gap: 6, flexWrap: 'wrap', justifyContent: 'center' },
  pageBtn: {
    minWidth: 34, height: 34, borderRadius: 8, paddingHorizontal: 8,
    backgroundColor: t.bg('rgba(15,23,42,0.06)'), borderWidth: 1, borderColor: Colors.border,
    alignItems: 'center', justifyContent: 'center',
  },
  pageBtnActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  pageBtnDisabled: { opacity: 0.4 },
  pageBtnText: { color: t.fg('#1E2233'), fontSize: 14, fontWeight: '600' },
});
};
