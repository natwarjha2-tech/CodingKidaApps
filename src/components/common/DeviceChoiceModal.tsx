/**
 * Device limit (like Hotstar): after "Use this phone", the student picks which
 * of their other phones to sign out. The sign-in then continues with the same
 * password or email code. Used by the login screen only.
 */
import { useEffect, useState } from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { Colors } from '@/theme';

/** A registered device the server lets the student sign out (from a DEVICE_LIMIT answer). */
export interface DeviceChoice {
  deviceId: string;
  name: string;
  platform: string;
  kind: string;
  lastSeenAt: string;
}

const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
};

const icon = (d: DeviceChoice) => (d.platform === 'web' ? '🌐' : d.kind === 'mobile' ? '📱' : '💻');

export function DeviceChoiceModal({
  visible, devices, switchesLeft, onChoose, onCancel,
}: {
  visible: boolean;
  devices: DeviceChoice[];
  switchesLeft: number | null;
  onChoose: (deviceId: string) => void;
  onCancel: () => void;
}) {
  const [selected, setSelected] = useState('');
  useEffect(() => { if (visible) setSelected(''); }, [visible]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={s.backdrop}>
        <View style={s.card}>
          <Text style={s.title}>Choose a phone to sign out</Text>
          <Text style={s.sub}>
            To use CodingKida on this phone, first sign out from one of these. You will stay signed in here with the same password or code.
          </Text>
          <ScrollView style={s.list} contentContainerStyle={{ gap: 8 }}>
            {devices.map((d) => {
              const on = selected === d.deviceId;
              return (
                <TouchableOpacity
                  key={d.deviceId}
                  style={[s.row, on && s.rowOn]}
                  onPress={() => setSelected(d.deviceId)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                >
                  <View style={[s.radio, on && s.radioOn]}>{on && <View style={s.dot} />}</View>
                  <Text style={s.icon}>{icon(d)}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={s.name} numberOfLines={1}>{d.name || 'Unknown device'}</Text>
                    {!!when(d.lastSeenAt) && <Text style={s.seen}>Last used {when(d.lastSeenAt)}</Text>}
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          {switchesLeft !== null && (
            <Text style={s.note}>
              You can change your phone {switchesLeft} more time{switchesLeft === 1 ? '' : 's'} this month.
            </Text>
          )}
          <View style={s.buttons}>
            <TouchableOpacity style={[s.btn, s.btnGhost]} onPress={onCancel}>
              <Text style={s.btnGhostText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.btn, s.btnMain, !selected && s.btnOff]}
              disabled={!selected}
              onPress={() => onChoose(selected)}
            >
              <Text style={s.btnMainText}>Sign out & continue</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: Colors.overlay, justifyContent: 'center', padding: 20 },
  card: { backgroundColor: Colors.cardAlt, borderRadius: 18, padding: 18, borderWidth: 1, borderColor: Colors.border, maxHeight: '85%' },
  title: { color: Colors.white, fontSize: 17, fontWeight: '800', marginBottom: 6 },
  sub: { color: Colors.muted, fontSize: 13, lineHeight: 18, marginBottom: 14 },
  list: { flexGrow: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg2 },
  rowOn: { borderColor: Colors.primary, backgroundColor: Colors.primaryLight },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: Colors.muted, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: Colors.primary },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Colors.primary },
  icon: { fontSize: 20 },
  name: { color: Colors.text, fontSize: 14, fontWeight: '700' },
  seen: { color: Colors.muted, fontSize: 12, marginTop: 2 },
  note: { color: Colors.muted, fontSize: 12, marginTop: 12 },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 16 },
  btn: { flex: 1, borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  btnGhost: { backgroundColor: Colors.bg2, borderWidth: 1, borderColor: Colors.border },
  btnGhostText: { color: Colors.text, fontSize: 14, fontWeight: '700' },
  btnMain: { backgroundColor: Colors.primary },
  btnOff: { opacity: 0.5 },
  btnMainText: { color: Colors.white, fontSize: 14, fontWeight: '800' },
});
