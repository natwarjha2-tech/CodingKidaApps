/**
 * Entrance animation: content gently rises and fades in. Use `delay` to stagger
 * a list of cards (e.g. 0, 60, 120 ms) so a screen "builds up" playfully.
 * Runs once on mount; with Reduce motion on, content just appears.
 */
import React, { useEffect, useRef } from 'react';
import { Animated, type ViewStyle, type StyleProp } from 'react-native';
import { prefersReducedMotion } from './motion';

export function FadeInUp({ children, delay = 0, distance = 14, style }: {
  children: React.ReactNode; delay?: number; distance?: number; style?: StyleProp<ViewStyle>;
}) {
  const reduced = prefersReducedMotion();
  const v = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) return;
    Animated.timing(v, { toValue: 1, duration: 380, delay, useNativeDriver: true }).start();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Animated.View
      style={[style, {
        opacity: v,
        transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] }) }],
      }]}
    >
      {children}
    </Animated.View>
  );
}
