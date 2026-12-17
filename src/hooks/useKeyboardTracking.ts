import { useCallback } from 'react';
import { useFocusEffect } from 'expo-router';
import { useKeyboardController } from 'react-native-keyboard-controller';

/**
 * Turns on react-native-keyboard-controller while this screen is on top (it is off
 * app-wide in app/_layout.tsx, so other screens keep their own keyboard behaviour).
 * Needed on Android: the app is edge-to-edge (Expo SDK 54+), so the window no longer
 * resizes for the keyboard; the library's KeyboardAvoidingView measures the real keyboard.
 */
export function useKeyboardTracking() {
  const { setEnabled } = useKeyboardController();
  useFocusEffect(useCallback(() => {
    setEnabled(true);
    return () => setEnabled(false);
  }, [setEnabled]));
}
