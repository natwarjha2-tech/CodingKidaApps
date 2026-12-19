/**
 * Full-screen confetti burst. Mount <ConfettiHost /> once (root layout); fire it
 * from anywhere with celebrate('small' | 'big'). Pieces fall, sway and spin, then
 * the layer removes itself. Touches pass through (pointerEvents="none").
 */
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, Easing, StyleSheet, View } from 'react-native';
import { onCelebrate, type CelebrateKind } from './motion';

const COLORS = ['#FF4D6D', '#FFD23F', '#4ADE80', '#2F6BFF', '#A855F7', '#F97316', '#22D3EE'];

type Piece = {
  x: number; size: number; color: string; round: boolean;
  fall: Animated.Value; drift: number; spin: number; delay: number; duration: number;
};

function makePieces(kind: CelebrateKind): Piece[] {
  const { width } = Dimensions.get('window');
  const n = kind === 'big' ? 70 : 36;
  return Array.from({ length: n }, (_, i) => ({
    x: Math.random() * width,
    size: 7 + Math.random() * 8,
    color: COLORS[i % COLORS.length],
    round: Math.random() < 0.35,
    fall: new Animated.Value(0),
    drift: (Math.random() - 0.5) * 120,
    spin: (Math.random() < 0.5 ? -1 : 1) * (360 + Math.random() * 540),
    delay: Math.random() * (kind === 'big' ? 500 : 250),
    duration: 1700 + Math.random() * 1100,
  }));
}

export function ConfettiHost() {
  const [pieces, setPieces] = useState<Piece[] | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => onCelebrate((kind) => {
    const ps = makePieces(kind);
    setPieces(ps);
    Animated.parallel(ps.map((p) => Animated.timing(p.fall, {
      toValue: 1, duration: p.duration, delay: p.delay, easing: Easing.in(Easing.quad), useNativeDriver: true,
    }))).start();
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setPieces(null), 3400);
  }), []);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  if (!pieces) return null;
  const { height } = Dimensions.get('window');
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 9999, elevation: 9999 }]}>
      {pieces.map((p, i) => (
        <Animated.View
          key={i}
          style={{
            position: 'absolute', left: p.x, top: -24,
            width: p.size, height: p.round ? p.size : p.size * 0.5,
            borderRadius: p.round ? p.size / 2 : 2, backgroundColor: p.color,
            opacity: p.fall.interpolate({ inputRange: [0, 0.85, 1], outputRange: [1, 1, 0] }),
            transform: [
              { translateY: p.fall.interpolate({ inputRange: [0, 1], outputRange: [0, height + 40] }) },
              { translateX: p.fall.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, p.drift, p.drift * 0.4] }) },
              { rotate: p.fall.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${p.spin}deg`] }) },
            ],
          }}
        />
      ))}
    </View>
  );
}
