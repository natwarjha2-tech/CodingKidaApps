import { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuthStore } from '@/store';
import { type Theme, useThemedStyles, DarkTheme } from '@/theme';

const darkCache = new WeakMap<object, unknown>();
function darkStylesOf<T>(factory: (t: Theme) => T, t: Theme): T {
  let s = darkCache.get(factory) as T | undefined;
  if (!s) { s = factory(t); darkCache.set(factory, s); }
  return s;
}

/**
 * One-time rules card above the chat box (lesson chat and live class chat). "Got it" remembers that
 * on this phone for this student. If storage can't be read the card simply stays hidden.
 * Colours follow Light / Dark (the text used to be light grey, unreadable on the white theme).
 */
export function ChatRulesNotice({ alwaysDark }: { alwaysDark?: boolean } = {}) {
  // The live room is dark in both themes, so it always uses the dark look.
  const themed = useThemedStyles(makeStyles);
  const styles = alwaysDark ? darkStylesOf(makeStyles, DarkTheme) : themed;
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

const makeStyles = (t: Theme) => {
  const Colors = t.colors;
  return StyleSheet.create({
    card: {
      backgroundColor: t.isDark ? 'rgba(56,189,248,0.10)' : '#EFF8FF',
      borderWidth: 1, borderColor: t.isDark ? 'rgba(56,189,248,0.30)' : '#BAE0FD',
      borderRadius: 12, padding: 12, marginHorizontal: 10, marginTop: 8,
    },
    title: { color: Colors.ink, fontSize: 14, fontWeight: '700', marginBottom: 4 },
    line: { color: t.isDark ? Colors.muted : '#3F4659', fontSize: 13, lineHeight: 19 },
    btn: {
      alignSelf: 'flex-start', marginTop: 8, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 6,
      backgroundColor: t.isDark ? 'rgba(56,189,248,0.25)' : '#0284C7',
    },
    btnText: { color: t.isDark ? Colors.ink : '#FFFFFF', fontSize: 13, fontWeight: '700' },
  });
};
