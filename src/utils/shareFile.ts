import { Alert } from 'react-native';

// expo-sharing is loaded lazily so a build without the native module doesn't crash.
function loadSharing(): typeof import('expo-sharing') | null {
  try { return require('expo-sharing'); } catch { return null; }
}

/**
 * Opens the system share sheet for a file already saved on the phone. Tells the
 * student (instead of crashing) when this build has no sharing support.
 */
export async function shareFile(
  path: string,
  opts: { mimeType: string; UTI: string; dialogTitle: string },
): Promise<void> {
  const Sharing = loadSharing();
  if (!Sharing || !(await Sharing.isAvailableAsync().catch(() => false))) {
    Alert.alert('Share', 'Sharing is not available in this version of the app. Please update the app.');
    return;
  }
  await Sharing.shareAsync(path, opts);
}
