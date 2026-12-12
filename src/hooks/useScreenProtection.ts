import { useCallback } from 'react';
import { useFocusEffect } from 'expo-router';

/**
 * Block screenshots / screen recording (Android FLAG_SECURE, iOS 13+) while the
 * calling screen is FOCUSED. Re-allowed when the screen blurs (another screen
 * pushed on top, e.g. a certificate that is allowed to be captured) or unmounts.
 *
 * `key` keeps this independent of other users of expo-screen-capture (PdfViewer
 * uses the default key): capture stays blocked until every key is re-allowed,
 * so closing a PDF inside a protected screen does not lift this protection.
 *
 * Same guarded lazy require as PdfViewer, so a build without the native module
 * skips protection instead of crashing the screen.
 */
export function useScreenProtection(key: string) {
  useFocusEffect(
    useCallback(() => {
      let ScreenCapture: typeof import('expo-screen-capture') | null = null;
      try {
        ScreenCapture = require('expo-screen-capture');
      } catch {
        ScreenCapture = null;
      }
      ScreenCapture?.preventScreenCaptureAsync?.(key).catch(() => {});
      return () => {
        ScreenCapture?.allowScreenCaptureAsync?.(key).catch(() => {});
      };
    }, [key])
  );
}
