/**
 * Friendly empty screen: Codo gently floating, a short title, a hint and an
 * optional button. Replaces plain "Nothing here" text so kids are never stuck.
 */
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Image, StyleSheet, Text, View } from 'react-native';
import { useThemedStyles, type Theme } from '@/theme';
import { PressableScale } from './PressableScale';
import { prefersReducedMotion } from './motion';

const CODO_IMG = require('../../../assets/codo.jpg');

export function EmptyState({ title, message, actionLabel, onAction, emoji }: {
  title: string; message?: string; actionLabel?: string; onAction?: () => void; emoji?: string;
}) {
  const styles = useThemedStyles(makeStyles);
  const float = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (prefersReducedMotion()) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(float, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(float, { toValue: 0, duration: 1400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [float]);

  return (
    <View style={styles.wrap}>
      <Animated.View style={{ transform: [{ translateY: float.interpolate({ inputRange: [0, 1], outputRange: [0, -10] }) }] }}>
        <View style={styles.halo}>
          <Image source={CODO_IMG} style={styles.codo} />
          {!!emoji && <Text style={styles.emoji}>{emoji}</Text>}
        </View>
      </Animated.View>
      <View style={styles.shadow} />
      <Text style={styles.title}>{title}</Text>
      {!!message && <Text style={styles.message}>{message}</Text>}
      {!!actionLabel && !!onAction && (
        <PressableScale style={styles.btn} onPress={onAction}>
          <Text style={styles.btnText}>{actionLabel}</Text>
        </PressableScale>
      )}
    </View>
  );
}

const makeStyles = (t: Theme) => {
  return StyleSheet.create({
  wrap: { alignItems: 'center', paddingVertical: 36, paddingHorizontal: 28 },
  halo: {
    width: 112, height: 112, borderRadius: 56, backgroundColor: t.bg('#EEE9FF'),
    alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: t.line('#FFFFFF'),
    shadowColor: '#6C47FF', shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 4,
  },
  codo: { width: 88, height: 88, borderRadius: 44 },
  emoji: { position: 'absolute', right: -6, top: -6, fontSize: 28 },
  shadow: { width: 70, height: 10, borderRadius: 10, backgroundColor: t.bg('rgba(30,34,51,0.08)'), marginTop: 8 },
  title: { marginTop: 14, color: t.fg('#1E2233'), fontSize: 18, fontWeight: '900', textAlign: 'center' },
  message: { marginTop: 6, color: t.fg('#5C6478'), fontSize: 14.5, lineHeight: 21, textAlign: 'center' },
  btn: {
    marginTop: 18, backgroundColor: t.bg('#6C47FF'), borderRadius: 16, paddingVertical: 13, paddingHorizontal: 26,
    borderBottomWidth: 4, borderBottomColor: t.line('#4B2BD6'),
  },
  btnText: { color: t.fg('#FFFFFF'), fontSize: 15.5, fontWeight: '900' },
});
};
