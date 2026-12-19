/**
 * Colourful brand banner (purple → pink gradient with soft bubbles and stars).
 * Playful for children but clean enough to look professional. Drawn with
 * react-native-svg (already installed). Fills its parent; place it absolutely.
 */
import React, { useId } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Defs, LinearGradient, Stop, Rect, Circle, Path } from 'react-native-svg';

export function FunBanner({
  from = '#6C47FF',
  via = '#9B4DFF',
  to = '#EC4899',
}: { from?: string; via?: string; to?: string }) {
  const id = `fb${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  // A 4-point "sparkle" star centred at (x, y) with radius r.
  const star = (x: number, y: number, r: number) =>
    `M${x} ${y - r} Q${x} ${y} ${x + r} ${y} Q${x} ${y} ${x} ${y + r} Q${x} ${y} ${x - r} ${y} Q${x} ${y} ${x} ${y - r}Z`;
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" viewBox="0 0 360 110" preserveAspectRatio="xMidYMid slice">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={from} />
          <Stop offset="0.55" stopColor={via} />
          <Stop offset="1" stopColor={to} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="360" height="110" fill={`url(#${id})`} />
      {/* soft bubbles */}
      <Circle cx="30" cy="18" r="34" fill="#FFFFFF" opacity={0.10} />
      <Circle cx="330" cy="96" r="46" fill="#FFFFFF" opacity={0.10} />
      <Circle cx="300" cy="10" r="14" fill="#FFD23F" opacity={0.55} />
      <Circle cx="70" cy="92" r="9" fill="#4ADE80" opacity={0.6} />
      <Circle cx="250" cy="70" r="6" fill="#FFFFFF" opacity={0.35} />
      {/* sparkles */}
      <Path d={star(105, 28, 8)} fill="#FFFFFF" opacity={0.75} />
      <Path d={star(268, 40, 6)} fill="#FFE08A" opacity={0.9} />
      <Path d={star(195, 16, 4)} fill="#FFFFFF" opacity={0.6} />
      <Path d={star(40, 60, 5)} fill="#FFE08A" opacity={0.8} />
    </Svg>
  );
}
