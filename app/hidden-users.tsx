import { useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { EmptyState } from '@/components/fun';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useChatBlocks } from '@/hooks/useChatBlocks';
import { serverMessage } from '@/utils/apiErrors';
import { LightColors as Colors, type Theme, useAppTheme, useThemedStyles } from '@/theme';

/** Students whose chat messages this student chose to hide. Show them again from here. */
export default function HiddenUsersScreen() {
  const TH = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const Colors = TH.colors;
  const { blocks, unblock, isLoading } = useChatBlocks();
  const [busyId, setBusyId] = useState<string | null>(null);

  const show = async (userId: string) => {
    if (busyId) return;
    setBusyId(userId);
    try {
      await unblock(userId);
    } catch (e) {
      Alert.alert('Could not show this user', serverMessage(e, 'Please check your connection and try again.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}><Text style={styles.backBtn}>←</Text></TouchableOpacity>
        <Text style={styles.headerTitle}>Hidden users</Text>
        <View style={{ width: 50 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.sub}>You don't see messages from these students in lesson chats and live classes. They are not told.</Text>
        {isLoading ? (
          <ActivityIndicator color={Colors.primary} style={{ marginTop: 40 }} />
        ) : blocks.length === 0 ? (
          <EmptyState emoji="🙈" title="You haven't hidden anyone." />
        ) : (
          blocks.map((b) => (
            <View key={b.userId} style={styles.row}>
              <Text style={styles.name} numberOfLines={1}>{b.name}</Text>
              <TouchableOpacity style={[styles.btn, busyId === b.userId && styles.btnOff]} onPress={() => show(b.userId)} disabled={!!busyId}>
                <Text style={styles.btnText}>{busyId === b.userId ? '…' : 'Show again'}</Text>
              </TouchableOpacity>
            </View>
          ))
        )}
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
    paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: t.bg('#FFFFFF'),
  },
  backBtn: { color: t.fg('#1E2233'), fontSize: 24, fontWeight: '600', paddingRight: 12, minWidth: 32 },
  headerTitle: { color: t.fg('#1E2233'), fontSize: 18, fontWeight: '800' },
  content: { padding: 16, gap: 10 },
  sub: { color: t.fg('#3F4659'), fontSize: 14, lineHeight: 20, marginBottom: 6 },
  empty: { alignItems: 'center', padding: 40, gap: 8 },
  emptyEmoji: { fontSize: 40 },
  emptyText: { color: Colors.muted, fontSize: 15 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: Colors.card2,
    borderRadius: 14, borderWidth: 1, borderColor: Colors.border, padding: 14,
  },
  name: { flex: 1, color: t.fg('#1E2233'), fontSize: 15, fontWeight: '600' },
  btn: { borderWidth: 1, borderColor: Colors.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
  btnOff: { opacity: 0.5 },
  btnText: { color: t.fg('#1E2233'), fontSize: 13, fontWeight: '700' },
});
};
