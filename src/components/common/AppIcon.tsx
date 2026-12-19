/**
 * Simple line icons drawn with react-native-svg (already a dependency, so no new
 * package or native rebuild). 24×24 grid, stroke style like Material / Lucide icons.
 */
import React from 'react';
import Svg, { Path, Circle, Rect } from 'react-native-svg';

export type AppIconName = 'home' | 'book' | 'codo' | 'user' | 'back' | 'chevron';

export function AppIcon({
  name,
  size = 24,
  color = '#1E2233',
  strokeWidth = 2,
  filled = false,
}: {
  name: AppIconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
  /** Solid version (used for the active tab). */
  filled?: boolean;
}) {
  const p = { stroke: color, strokeWidth, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  const fill = filled ? color : 'none';
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {name === 'home' && (
        <>
          <Path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9.5Z" {...p} fill={fill} />
          {filled && <Path d="M9 21v-6h6v6" stroke="#FFFFFF" strokeWidth={strokeWidth} strokeLinejoin="round" />}
        </>
      )}
      {name === 'book' && (
        <>
          <Path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5v-15Z" {...p} fill={fill} />
          <Path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H20v-3" {...p} />
          {filled && <Path d="M8 8h8M8 11.5h5" stroke="#FFFFFF" strokeWidth={strokeWidth} strokeLinecap="round" />}
          {!filled && <Path d="M8 8h8M8 11.5h5" {...p} />}
        </>
      )}
      {name === 'codo' && (
        <>
          <Rect x="4" y="7" width="16" height="12" rx="4" {...p} fill={fill} />
          <Path d="M12 7V4M10 4h4" {...p} />
          <Circle cx="9" cy="13" r="1.4" fill={filled ? '#FFFFFF' : color} />
          <Circle cx="15" cy="13" r="1.4" fill={filled ? '#FFFFFF' : color} />
          <Path d="M2 12v3M22 12v3" {...p} />
        </>
      )}
      {name === 'user' && (
        <>
          <Circle cx="12" cy="8" r="4" {...p} fill={fill} />
          <Path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" {...p} fill={fill} />
        </>
      )}
      {name === 'back' && <Path d="M15 5 8 12l7 7" {...p} />}
      {name === 'chevron' && <Path d="m9 5 7 7-7 7" {...p} />}
    </Svg>
  );
}
