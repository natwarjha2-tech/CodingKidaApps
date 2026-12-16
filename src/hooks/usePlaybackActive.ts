import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { stopCodoVoice } from '@/services';

/**
 * For screens that play sound or video (Codo voice, the lesson video).
 *
 * A pushed screen or another tab does NOT unmount this screen, so unmount
 * cleanups never run while the student is on another page. This hook:
 *  - stops Codo voice as soon as the screen loses focus (it is not replayed on return;
 *    the student taps "Listen" again);
 *  - returns `true` only while the screen is focused AND the app is in the foreground,
 *    so a video can use `paused={!active}` (it resumes when the student comes back).
 *
 * Stopping Codo voice when the app goes to the background is done once for the whole
 * app in app/_layout.tsx.
 */
export function usePlaybackActive(): boolean {
  const [focused, setFocused] = useState(true);
  const [appActive, setAppActive] = useState(
    AppState.currentState !== 'background' && AppState.currentState !== 'inactive',
  );

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => {
        setFocused(false);
        stopCodoVoice();
      };
    }, []),
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => setAppActive(state === 'active'));
    return () => sub.remove();
  }, []);

  return focused && appActive;
}
