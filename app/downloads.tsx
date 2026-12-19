import { useState, useCallback } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import { EmptyState } from '@/components/fun';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DownloadService } from '@/services';
import { PdfViewer } from '@/components/lesson/PdfViewer';
import { useAuthStore } from '@/store';
import { CertificateViewer } from '@/components/finalTest/CertificateViewer';
import {
  listDownloadedCertificates, removeDownloadedCertificate, certificateDisplayName, fillMissingCertificateTitles,
  type DownloadedCertificate,
} from '@/components/finalTest/certificateStore';
import { finalTestApi } from '@/api';
import type { DownloadItem } from '@/services';
import { LightColors as Colors, type Theme, useAppTheme, useThemedStyles } from '@/theme';

export default function DownloadsScreen() {
  const TH = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const Colors = TH.colors;
  const [organized, setOrganized] = useState<Record<string, { courseTitle: string; modules: Record<string, { moduleTitle: string; items: DownloadItem[] }> }>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [totalItems, setTotalItems] = useState(0);
  const [pdfViewerVisible, setPdfViewerVisible] = useState(false);
  const [activePdfUri, setActivePdfUri] = useState('');
  const userId = useAuthStore((s) => s.user?.id);
  const [certs, setCerts] = useState<DownloadedCertificate[]>([]);
  const [openCert, setOpenCert] = useState<DownloadedCertificate | null>(null);

  const loadDownloads = useCallback(async () => {
    setIsLoading(true);
    try {
      await DownloadService.cleanExpired(); // Clean expired first
      const data = await DownloadService.getOrganized();
      setOrganized(data);
      const all = await DownloadService.getAll();
      let certList = await listDownloadedCertificates(userId);
      // Older saves may lack the course name — fetch it once and fix the list.
      if (certList.some((c) => !c.courseTitle)) {
        try {
          const r = await finalTestApi.myCertificates();
          if (await fillMissingCertificateTitles(userId, r.certificates ?? [])) certList = await listDownloadedCertificates(userId);
        } catch { /* offline — names fill in next time */ }
      }
      setCerts(certList);
      setTotalItems(all.length + certList.length);
      DownloadService.notifyExpiringSoon(); // fire & forget — warn about soon-to-expire downloads
    } catch {
      setOrganized({});
    } finally {
      setIsLoading(false);
    }
  }, [userId]);

  useFocusEffect(useCallback(() => { loadDownloads(); }, [loadDownloads]));

  const removeCert = (c: DownloadedCertificate) => {
    Alert.alert('Remove certificate', `Remove "${certificateDisplayName(c.code, c.courseTitle)}" from Downloads?\n\nYour certificate is not deleted — you can download it again any time.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: async () => {
        await removeDownloadedCertificate(userId, c.code);
        loadDownloads();
      }},
    ]);
  };

  const handleRemove = (item: DownloadItem) => {
    Alert.alert('Remove Download', `Remove "${item.lessonTitle}" (${item.type})?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: async () => {
        await DownloadService.remove(item.id);
        loadDownloads();
      }},
    ]);
  };

  // Human-readable file size with proper unit (B / KB / MB / GB). The actual
  // value comes straight from the downloaded file (bytes) — only the unit label
  // is derived, never fabricated. Empty string when size is unknown.
  const formatSize = (bytes?: number) => {
    if (!bytes || bytes <= 0) return '';
    if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${bytes} B`;
  };

  const courseIds = Object.keys(organized);

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.backBtn}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>📥 Downloads</Text>
        <Text style={styles.headerCount}>{totalItems}</Text>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        {isLoading ? (
          <View style={styles.loadingState}>
            <ActivityIndicator color={Colors.primary} size="large" />
            <Text style={styles.loadingText}>Loading downloads...</Text>
          </View>
        ) : courseIds.length === 0 && certs.length === 0 ? (
          <EmptyState emoji="📥" title="No downloads yet" message={'Download lessons from any course for offline access.\nDownloads expire after 30 days.'} />
        ) : (
          <>
          {certs.length > 0 && (
            <View style={styles.courseSection}>
              <View style={styles.courseHeader}>
                <Text style={styles.courseIcon}>🎓</Text>
                <Text style={styles.courseTitle}>Certificates</Text>
              </View>
              <View style={styles.moduleSection}>
                {certs.map((c) => (
                  <View key={c.code} style={styles.itemCard}>
                    <TouchableOpacity style={styles.itemLeft} onPress={() => setOpenCert(c)}>
                      <View style={[styles.itemIcon, { backgroundColor: TH.bg('rgba(251,191,36,0.15)') }]}>
                        <Text style={styles.itemIconText}>🏆</Text>
                      </View>
                      <View style={styles.itemInfo}>
                        <Text style={styles.itemTitle} numberOfLines={2}>{certificateDisplayName(c.code, c.courseTitle)}</Text>
                        <View style={styles.itemMeta}>
                          <Text style={styles.itemType}>Certificate</Text>
                          {typeof c.percent === 'number' ? <Text style={styles.itemQuality}>{c.percent}%</Text> : null}
                          <Text style={styles.itemSize}>{c.code}</Text>
                        </View>
                      </View>
                    </TouchableOpacity>
                    <View style={styles.itemActions}>
                      <TouchableOpacity style={styles.playBtn} onPress={() => setOpenCert(c)}>
                        <Text style={styles.playBtnText}>📖</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.removeBtn} onPress={() => removeCert(c)}>
                        <Text style={styles.removeBtnText}>🗑️</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </View>
            </View>
          )}
          {courseIds.map((courseId) => {
            const course = organized[courseId];
            const moduleKeys = Object.keys(course.modules);

            return (
              <View key={courseId} style={styles.courseSection}>
                {/* Course Header */}
                <View style={styles.courseHeader}>
                  <Text style={styles.courseIcon}>📚</Text>
                  <Text style={styles.courseTitle}>{course.courseTitle}</Text>
                </View>

                {/* Modules */}
                {moduleKeys.map((moduleKey) => {
                  const mod = course.modules[moduleKey];
                  return (
                    <View key={moduleKey} style={styles.moduleSection}>
                      {/* Module Header */}
                      <Text style={styles.moduleTitle}>📁 {mod.moduleTitle}</Text>

                      {/* Items */}
                      {mod.items.map((item) => {
                        const daysLeft = DownloadService.getRemainingDays(item.expiresAt);
                        return (
                          <View key={item.id} style={styles.itemCard}>
                            <TouchableOpacity style={styles.itemLeft} onPress={() => {
                              if (item.type === 'video') {
                                router.push({ pathname: '/offline-player', params: { uri: item.fileUri, title: item.lessonTitle } });
                              } else {
                                setActivePdfUri(item.fileUri);
                                setPdfViewerVisible(true);
                              }
                            }}>
                              <View style={[styles.itemIcon, { backgroundColor: item.type === 'video' ? 'rgba(108,71,255,0.15)' : 'rgba(239,68,68,0.15)' }]}>
                                <Text style={styles.itemIconText}>{item.type === 'video' ? '🎬' : '📄'}</Text>
                              </View>
                              <View style={styles.itemInfo}>
                                <Text style={styles.itemTitle} numberOfLines={1}>{item.lessonTitle}</Text>
                                <View style={styles.itemMeta}>
                                  <Text style={styles.itemType}>{item.type === 'video' ? 'Video' : 'PDF'}</Text>
                                  {item.type === 'video' && item.quality ? (
                                    <Text style={styles.itemQuality}>{item.quality}</Text>
                                  ) : null}
                                  {item.fileSize ? <Text style={styles.itemSize}>{formatSize(item.fileSize)}</Text> : null}
                                  <Text style={[styles.itemExpiry, daysLeft < 7 && { color: Colors.danger }]}>
                                    {daysLeft}d left
                                  </Text>
                                </View>
                              </View>
                            </TouchableOpacity>
                            <View style={styles.itemActions}>
                              <TouchableOpacity style={styles.playBtn} onPress={() => {
                                if (item.type === 'video') {
                                  // Play from local file offline
                                  router.push({ pathname: '/offline-player', params: { uri: item.fileUri, title: item.lessonTitle } });
                                } else {
                                  // Open local PDF in WebView
                                  setActivePdfUri(item.fileUri);
                                  setPdfViewerVisible(true);
                                }
                              }}>
                                <Text style={styles.playBtnText}>{item.type === 'video' ? '▶' : '📖'}</Text>
                              </TouchableOpacity>
                              <TouchableOpacity style={styles.removeBtn} onPress={() => handleRemove(item)}>
                                <Text style={styles.removeBtnText}>🗑️</Text>
                              </TouchableOpacity>
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  );
                })}
              </View>
            );
          })}
          </>
        )}

        <View style={{ height: 32 }} />
      </ScrollView>

      <CertificateViewer
        code={openCert?.code ?? null}
        visible={!!openCert}
        onClose={() => setOpenCert(null)}
        info={{ courseTitle: openCert?.courseTitle, percent: openCert?.percent }}
      />

      {/* PDF Viewer for offline PDFs */}
      <PdfViewer
        visible={pdfViewerVisible}
        pdfUrl={activePdfUri}
        onClose={() => { setPdfViewerVisible(false); setActivePdfUri(''); }}
      />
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
  headerCount: { color: Colors.muted, fontSize: 14, fontWeight: '600', backgroundColor: Colors.card, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
  content: { padding: 16 },

  // Loading/Empty
  loadingState: { alignItems: 'center', padding: 60, gap: 12 },
  loadingText: { color: Colors.muted, fontSize: 15 },
  emptyState: { alignItems: 'center', padding: 60 },
  emptyEmoji: { fontSize: 48, marginBottom: 16 },
  emptyTitle: { color: t.fg('#1E2233'), fontSize: 16, fontWeight: '700', marginBottom: 8 },
  emptyText: { color: Colors.muted, fontSize: 14, textAlign: 'center', lineHeight: 21 },

  // Course
  courseSection: { marginBottom: 24 },
  courseHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  courseIcon: { fontSize: 18 },
  courseTitle: { color: t.fg('#1E2233'), fontSize: 15, fontWeight: '700', flex: 1 },

  // Module
  moduleSection: { marginLeft: 12, marginBottom: 12 },
  moduleTitle: { color: Colors.purple, fontSize: 13, fontWeight: '600', marginBottom: 8 },

  // Item
  itemCard: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: Colors.card2, borderRadius: 14, padding: 12,
    marginBottom: 8, borderWidth: 1, borderColor: Colors.border,
  },
  itemLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  itemIcon: { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  itemIconText: { fontSize: 18 },
  itemInfo: { flex: 1 },
  itemTitle: { color: t.fg('#1E2233'), fontSize: 14, fontWeight: '600', marginBottom: 4 },
  itemMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, rowGap: 4 },
  itemType: { color: Colors.muted, fontSize: 12 },
  itemQuality: {
    color: Colors.purple, fontSize: 11.5, fontWeight: '700',
    backgroundColor: t.bg('rgba(108,71,255,0.12)'), borderRadius: 5, paddingHorizontal: 6, paddingVertical: 1, overflow: 'hidden',
  },
  itemSize: { color: Colors.muted, fontSize: 12 },
  itemExpiry: { color: Colors.success, fontSize: 12, fontWeight: '600' },
  itemActions: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  playBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.primaryLight, alignItems: 'center', justifyContent: 'center' },
  playBtnText: { fontSize: 15, color: Colors.primary },
  removeBtn: { padding: 8 },
  removeBtnText: { fontSize: 16 },
});
};
