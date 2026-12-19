/**
 * Shared motion helpers for the kid-friendly UI.
 * Uses React Native's built-in Animated (native driver) — no extra library.
 * Respects the phone's "Reduce motion" accessibility setting.
 */
import { AccessibilityInfo } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

let reduceMotion = false;
AccessibilityInfo.isReduceMotionEnabled?.()
  .then((v) => { reduceMotion = !!v; })
  .catch(() => {});
AccessibilityInfo.addEventListener?.('reduceMotionChanged', (v: boolean) => { reduceMotion = !!v; });

// A test build briefly had an in-app "Fun animations" switch; clear any saved
// choice so it can't keep animations off now that the switch is gone.
AsyncStorage.removeItem('ck.funAnimations').catch(() => {});

/** true when the user asked the phone to reduce motion — skip big animations. */
export const prefersReducedMotion = () => reduceMotion;

// ── Celebrate (confetti) — a tiny global event bus so any screen can fire it ──
export type CelebrateKind = 'small' | 'big';
type Listener = (kind: CelebrateKind) => void;
const listeners = new Set<Listener>();

/** Fire confetti over the whole app (ConfettiHost in the root layout draws it). */
export function celebrate(kind: CelebrateKind = 'small') {
  if (reduceMotion) return;
  listeners.forEach((l) => l(kind));
}

export function onCelebrate(l: Listener): () => void {
  listeners.add(l);
  return () => { listeners.delete(l); };
}
