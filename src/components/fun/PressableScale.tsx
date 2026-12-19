/**
 * Drop-in replacement for TouchableOpacity that gives a soft "squish" when
 * pressed (scale 0.96 → spring back), like game-style kids' apps. Same props as
 * TouchableOpacity, so swapping it in changes only the feel, not the behaviour.
 */
import React, { useRef } from 'react';
import { Animated, TouchableOpacity, type TouchableOpacityProps, type GestureResponderEvent } from 'react-native';
import { prefersReducedMotion } from './motion';

const AnimatedTouchable = Animated.createAnimatedComponent(TouchableOpacity);

export function PressableScale({ style, onPressIn, onPressOut, activeOpacity = 0.92, scaleTo = 0.96, ...rest }: TouchableOpacityProps & { scaleTo?: number }) {
  const scale = useRef(new Animated.Value(1)).current;
  const to = scaleTo;

  const animate = (v: number) => {
    if (prefersReducedMotion()) return;
    Animated.spring(scale, { toValue: v, useNativeDriver: true, speed: 40, bounciness: v === 1 ? 10 : 0 }).start();
  };

  return (
    <AnimatedTouchable
      {...rest}
      activeOpacity={activeOpacity}
      style={[style, { transform: [{ scale }] }]}
      onPressIn={(e: GestureResponderEvent) => { animate(to); onPressIn?.(e); }}
      onPressOut={(e: GestureResponderEvent) => { animate(1); onPressOut?.(e); }}
    />
  );
}
