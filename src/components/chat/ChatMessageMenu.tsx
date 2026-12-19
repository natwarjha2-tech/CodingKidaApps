import { useEffect, useState } from 'react';
import {
  Modal, View, Text, TouchableOpacity, TextInput, StyleSheet, ScrollView, ActivityIndicator, Alert,
  KeyboardAvoidingView, Platform,
} from 'react-native';
import { chatApi, type ChatKind } from '@/api';
import { serverMessage } from '@/utils/apiErrors';
import { REPORT_REASONS, REPORT_NOTE_MAX } from '@/utils/chatReportReasons';
import { LightColors as Colors, type Theme, useAppTheme, useThemedStyles } from '@/theme';

export interface MenuTarget {
  kind: ChatKind;
  messageId: string;
  senderId: string;
  senderName: string;
  /** false for teachers/instructors: they can be reported but not hidden. */
  canHide: boolean;
}

type Props = {
  target: MenuTarget | null;
  onClose: () => void;
  /** Called after a report was sent, so the screen can stop showing that message to the reporter. */
  onReported: (messageId: string) => void;
  /** Hide this sender's messages (own screen only). Rejects with an error when it can't be done. */
  onHide: (userId: string) => Promise<void>;
};

/**
 * The ⋮ menu of a chat message (lesson chat and live class chat): Report, or hide this person's
 * messages. Reporting asks for a reason first; "Other" lets the student write their own words.
 */
export function ChatMessageMenu({ target, onClose, onReported, onHide }: Props) {
  const TH = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const Colors = TH.colors;
  const [step, setStep] = useState<'menu' | 'reasons'>('menu');
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  // Every time a different message is opened, start from the first step.
  useEffect(() => {
    setStep('menu'); setReason(null); setNote(''); setBusy(false);
  }, [target?.messageId]);

  if (!target) return null;

  const send = async () => {
    if (!reason || busy) return;
    if (reason === 'other' && !note.trim()) {
      Alert.alert('Tell us more', 'Please write a few words about what is wrong with this message.');
      return;
    }
    setBusy(true);
    try {
      const r = await chatApi.report(target.kind, target.messageId, reason, reason === 'other' ? note.trim() : undefined);
      onReported(target.messageId);
      onClose();
      Alert.alert('Thank you', r.message || 'Our team will look at this message within 24 hours.');
    } catch (e) {
      Alert.alert('Could not report', serverMessage(e, 'Could not send your report. Please check your connection and try again.'));
    } finally {
      setBusy(false);
    }
  };

  const hide = () => {
    Alert.alert(
      `Hide ${target.senderName}'s messages?`,
      "You won't see their messages in chats. They are not told, and you can show them again from Profile → Hidden users.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Hide',
          style: 'destructive',
          onPress: async () => {
            try {
              await onHide(target.senderId);
              onClose();
            } catch (e) {
              Alert.alert('Could not hide', serverMessage(e, 'Could not hide this user. Please check your connection and try again.'));
            }
          },
        },
      ],
    );
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.backdrop}>
        <TouchableOpacity style={styles.fill} activeOpacity={1} onPress={onClose} />
        <View style={styles.sheet}>
          {step === 'menu' ? (
            <>
              <Text style={styles.title}>Message from {target.senderName}</Text>
              <TouchableOpacity style={styles.row} onPress={() => setStep('reasons')}>
                <Text style={styles.rowText}>🚩  Report this message</Text>
              </TouchableOpacity>
              {target.canHide && (
                <TouchableOpacity style={styles.row} onPress={hide}>
                  <Text style={styles.rowText}>🙈  Hide {target.senderName}'s messages</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={styles.cancel} onPress={onClose}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <Text style={styles.title}>Why are you reporting this?</Text>
              <ScrollView style={{ maxHeight: 340 }} keyboardShouldPersistTaps="handled">
                {REPORT_REASONS.map((r) => (
                  <TouchableOpacity key={r.code} style={styles.reasonRow} onPress={() => setReason(r.code)}>
                    <View style={[styles.radio, reason === r.code && styles.radioOn]} />
                    <Text style={styles.reasonText}>{r.label}</Text>
                  </TouchableOpacity>
                ))}
                {reason === 'other' && (
                  <TextInput
                    style={styles.input}
                    value={note}
                    onChangeText={setNote}
                    placeholder="Write what is wrong with this message"
                    placeholderTextColor={Colors.muted}
                    multiline
                    maxLength={REPORT_NOTE_MAX}
                  />
                )}
              </ScrollView>
              <Text style={styles.hint}>Our team reviews every report within 24 hours. The other student is not told who reported.</Text>
              <TouchableOpacity style={[styles.send, (!reason || busy) && styles.sendOff]} onPress={send} disabled={!reason || busy}>
                {busy ? <ActivityIndicator color={TH.fg('#fff')} size="small" /> : <Text style={styles.sendText}>Send report</Text>}
              </TouchableOpacity>
              <TouchableOpacity style={styles.cancel} onPress={() => setStep('menu')} disabled={busy}>
                <Text style={styles.cancelText}>Back</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const makeStyles = (t: Theme) => {
  const Colors = t.colors;
  return StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: t.bg('rgba(0,0,0,0.5)') },
  fill: { flex: 1 },
  sheet: { backgroundColor: Colors.card2, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18, paddingBottom: 28 },
  title: { color: t.fg('#1E2233'), fontSize: 16, fontWeight: '700', marginBottom: 12 },
  row: { paddingVertical: 14, borderTopWidth: 1, borderTopColor: Colors.border },
  rowText: { color: t.fg('#1E2233'), fontSize: 15, fontWeight: '600' },
  cancel: { alignItems: 'center', paddingVertical: 14, marginTop: 4 },
  cancelText: { color: Colors.muted, fontSize: 15, fontWeight: '600' },
  reasonRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopWidth: 1, borderTopColor: Colors.border },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: Colors.muted },
  radioOn: { borderColor: Colors.primary, backgroundColor: Colors.primary },
  reasonText: { flex: 1, color: t.fg('#1E2233'), fontSize: 15 },
  input: {
    backgroundColor: t.bg('rgba(15,23,42,0.06)'), borderWidth: 1, borderColor: Colors.border, borderRadius: 10,
    padding: 12, color: t.fg('#1E2233'), fontSize: 15, minHeight: 80, textAlignVertical: 'top', marginTop: 8,
  },
  hint: { color: Colors.muted, fontSize: 13, lineHeight: 19, marginTop: 10 },
  send: { backgroundColor: Colors.primary, borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 12 },
  sendOff: { opacity: 0.5 },
  sendText: { color: t.fg('#fff'), fontSize: 15, fontWeight: '700' },
});
};
