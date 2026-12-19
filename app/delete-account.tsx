import { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert, ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Linking } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiClient } from '@/api';
import { useAuth } from '@/hooks';
import { downloadMyData } from '@/services/accountExport.service';
import { LightColors as Colors, type Theme, useAppTheme, useThemedStyles } from '@/theme';

/**
 * Delete account (required by Google Play and the App Store): explain what
 * happens → type DELETE → confirm with a code sent to the account email →
 * signed out; the account is deleted after 30 days unless the student signs in.
 */
export default function DeleteAccountScreen() {
  const TH = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const Colors = TH.colors;
  const { logout } = useAuth();
  const [step, setStep] = useState<'intro' | 'code'>('intro');
  const [confirmText, setConfirmText] = useState('');
  const [reason, setReason] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Same as the website: a copy of the student's data before they decide to delete.
  const exportData = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      await downloadMyData();
    } catch (err: any) {
      Alert.alert('Could not download your data', err?.message || 'Please try again.');
    } finally {
      setExporting(false);
    }
  };

  const sendCode = async () => {
    setBusy(true);
    try {
      const r = await apiClient.post<{ sentTo: string }>('/api/account/delete/send-code', {});
      setSentTo(r.data.sentTo || 'your email');
      setStep('code');
    } catch (err: any) {
      Alert.alert('Could not send the code', err?.message || 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = () => {
    Alert.alert(
      'Delete your account?',
      'You will be signed out of all devices. Your account is deleted permanently after 30 days unless you sign in again before then.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete account',
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            try {
              const r = await apiClient.post<{ scheduledFor: string }>('/api/account/delete', {
                code: code.trim(), reason, channel: 'app',
              });
              const when = r.data.scheduledFor
                ? new Date(r.data.scheduledFor).toLocaleDateString('en-IN', { dateStyle: 'long' })
                : 'in 30 days';
              Alert.alert('Account deletion scheduled', `Your account will be deleted on ${when}. Sign in again before then to keep it.`);
              await logout();
            } catch (err: any) {
              Alert.alert('Could not delete', err?.message || 'Please try again.');
              setBusy(false);
            }
          },
        },
      ],
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.backBtn}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Delete Account</Text>
        <View style={{ width: 50 }} />
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.exportCard}>
            <Text style={styles.exportText}>Want a copy of your data first? Download everything we hold about your account.</Text>
            <TouchableOpacity style={[styles.exportBtn, exporting && styles.disabled]} onPress={exportData} disabled={exporting}>
              {exporting ? <ActivityIndicator color={TH.fg('#fff')} size="small" /> : <Text style={styles.exportBtnText}>⬇ Download my data</Text>}
            </TouchableOpacity>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>⚠️ Before you delete your account</Text>
            <Text style={styles.point}>• You are signed out of all your devices straight away.</Text>
            <Text style={styles.point}>• Your account is permanently deleted after 30 days. Sign in again before then to restore it.</Text>
            <Text style={styles.point}>• We delete your profile, email, phone, parent details, photo, notifications, chat messages and saved code.</Text>
            <Text style={styles.point}>• Your progress, coins, badges, certificates and the courses on your account can't be recovered.</Text>
            <Text style={styles.point}>• Records the law asks us to keep are kept without your name or email.</Text>

            {step === 'intro' ? (
              <>
                <Text style={styles.label}>Why are you leaving? (optional)</Text>
                <TextInput
                  style={[styles.input, { minHeight: 70, textAlignVertical: 'top' }]}
                  multiline
                  maxLength={500}
                  placeholder="Tell us what we could do better"
                  placeholderTextColor={Colors.muted}
                  value={reason}
                  onChangeText={setReason}
                />
                <Text style={styles.label}>Type DELETE to continue</Text>
                <TextInput
                  style={styles.input}
                  autoCapitalize="characters"
                  placeholder="DELETE"
                  placeholderTextColor={Colors.muted}
                  value={confirmText}
                  onChangeText={setConfirmText}
                />
                <TouchableOpacity
                  style={[styles.dangerBtn, (busy || confirmText.trim().toUpperCase() !== 'DELETE') && styles.disabled]}
                  onPress={sendCode}
                  disabled={busy || confirmText.trim().toUpperCase() !== 'DELETE'}
                >
                  {busy ? <ActivityIndicator color={TH.fg('#fff')} size="small" /> : <Text style={styles.dangerText}>Send confirmation code to my email</Text>}
                </TouchableOpacity>
              </>
            ) : (
              <>
                <Text style={styles.label}>Enter the 6-digit code we sent to {sentTo}</Text>
                <TextInput
                  style={[styles.input, styles.codeInput]}
                  keyboardType="number-pad"
                  maxLength={6}
                  placeholder="••••••"
                  placeholderTextColor={Colors.muted}
                  value={code}
                  onChangeText={(t) => setCode(t.replace(/\D/g, ''))}
                />
                <TouchableOpacity
                  style={[styles.dangerBtn, (busy || code.length !== 6) && styles.disabled]}
                  onPress={confirmDelete}
                  disabled={busy || code.length !== 6}
                >
                  {busy ? <ActivityIndicator color={TH.fg('#fff')} size="small" /> : <Text style={styles.dangerText}>Delete my account</Text>}
                </TouchableOpacity>
                <TouchableOpacity onPress={sendCode} disabled={busy} style={{ alignSelf: 'center', marginTop: 12 }}>
                  <Text style={styles.link}>Send a new code</Text>
                </TouchableOpacity>
              </>
            )}
          </View>

          <TouchableOpacity onPress={() => Linking.openURL('https://www.codingkida.com/delete-account?embed=1')} style={{ alignSelf: 'center', marginTop: 16 }}>
            <Text style={styles.link}>You can also do this on our website</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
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
  content: { padding: 16 },
  exportCard: { backgroundColor: Colors.card2, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: Colors.border, marginBottom: 16 },
  exportText: { color: t.fg('#3F4659'), fontSize: 14, lineHeight: 21, marginBottom: 12 },
  exportBtn: { backgroundColor: Colors.primary, borderRadius: 10, paddingVertical: 12, alignItems: 'center', borderBottomWidth: 4, borderBottomColor: t.line('#4B2BD6') },
  exportBtnText: { color: t.fg('#fff'), fontSize: 15, fontWeight: '700' },
  card: { backgroundColor: Colors.card2, borderRadius: 16, padding: 20, borderWidth: 1, borderColor: t.line('rgba(239,68,68,0.35)') },
  cardTitle: { color: t.fg('#1E2233'), fontSize: 16, fontWeight: '700', marginBottom: 12 },
  point: { color: t.fg('#3F4659'), fontSize: 14, lineHeight: 21, marginBottom: 6 },
  label: { color: Colors.muted, fontSize: 13, fontWeight: '600', marginBottom: 6, marginTop: 16 },
  input: {
    backgroundColor: t.bg('rgba(15,23,42,0.06)'), borderWidth: 1, borderColor: Colors.border,
    borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, color: t.fg('#1E2233'), fontSize: 15,
  },
  codeInput: { textAlign: 'center', fontSize: 20, letterSpacing: 8, fontWeight: '800' },
  dangerBtn: { backgroundColor: t.bg('#DC2626'), borderRadius: 10, paddingVertical: 14, alignItems: 'center', marginTop: 20 },
  dangerText: { color: t.fg('#fff'), fontSize: 15, fontWeight: '700' },
  disabled: { opacity: 0.5 },
  link: { color: Colors.primary, fontSize: 14, fontWeight: '600' },
});
};
