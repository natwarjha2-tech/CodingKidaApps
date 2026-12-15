import { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuthStore } from '@/store';
import { Colors } from '@/theme';

/**
 * One-time rules card above the chat box (lesson chat and live class chat). "Got it" remembers that
 * on this phone for this student. If storage can't be read the card simply stays hidden.
 */
export function ChatRulesNotice() {
  const userId = useAuthStore((s) => s.user?.id) || 'anon';
  const key = `ck_chat_rules_v1:${userId}`;
  const [show, setShow] = useState(false);

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(key)
      .then((v) => { if (alive) setShow(!v); })
      .catch(() => { if (alive) setShow(false); });
    return () => { alive = false; };
  }, [key]);

  if (!show) return null;

  const close = () => {
    setShow(false);
    AsyncStorage.setItem(key, '1').catch(() => {});
  };

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Chat rules</Text>
      <Text style={styles.line}>• Be kind and respectful to everyone.</Text>
      <Text style={styles.line}>• Never share your phone number, address or social media.</Text>
      <Text style={styles.line}>• See a message that is not okay? Tap ⋮ next to it and report it. Our team reviews reports within 24 hours.</Text>
      <TouchableOpacity style={styles.btn} onPress={close} activeOpacity={0.8}>
        <Text style={styles.btnText}>Got it</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: 'rgba(56,189,248,0.10)', borderWidth: 1, borderColor: 'rgba(56,189,248,0.30)',
    borderRadius: 12, padding: 12, marginHorizontal: 10, marginTop: 8,
  },
  title: { color: Colors.text, fontSize: 13, fontWeight: '700', marginBottom: 4 },
  line: { color: Colors.muted, fontSize: 12, lineHeight: 18 },
  btn: { alignSelf: 'flex-start', marginTop: 8, backgroundColor: 'rgba(56,189,248,0.25)', borderRadius: 8, paddingHorizontal: 14, paddingVertical: 6 },
  btnText: { color: Colors.text, fontSize: 12, fontWeight: '700' },
});
