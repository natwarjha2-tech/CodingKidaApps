// ═══════════════════════════════════════════════════════════════════════════
// App update prompt.
// GET /api/app-config gives { androidLatestVersion, androidMinVersion } (server env
// APP_ANDROID_LATEST_VERSION / APP_ANDROID_MIN_VERSION). They are compared with this
// build's version (app.json "version", e.g. "1.0.0"):
//   below min    → "Update required" (only an Update button; asked again on every open)
//   below latest → "New version available" (Later / Update; asked once per new version)
// Empty values or any error → nothing is shown, the app works as before.
// ═══════════════════════════════════════════════════════════════════════════
import { Alert, Linking, Platform } from 'react-native';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiClient } from '@/api';

const SKIPPED_KEY = 'ck_update_skipped_version';
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000; // at most every 6 hours (app opens)

let lastCheck = 0;
let showing = false;

/** -1 when a < b, 0 when equal, 1 when a > b ("1.0.10" > "1.0.9"). */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

function openStore() {
  const pkg = Constants.expoConfig?.android?.package || 'com.codingkida.app';
  Linking.openURL(`market://details?id=${pkg}`).catch(() => {
    Linking.openURL(`https://play.google.com/store/apps/details?id=${pkg}`).catch(() => {});
  });
}

const valid = (v: unknown): v is string => typeof v === 'string' && /^\d+(\.\d+)*$/.test(v.trim());

/** Check for a newer app version and ask the student to update. Never throws. */
export async function checkForAppUpdate(force = false): Promise<void> {
  if (Platform.OS !== 'android' || showing) return;
  if (!force && Date.now() - lastCheck < CHECK_EVERY_MS) return;
  lastCheck = Date.now();
  try {
    const current = String(Constants.expoConfig?.version ?? '');
    if (!valid(current)) return;
    const res = await apiClient.get<{ success: boolean; androidLatestVersion?: string; androidMinVersion?: string }>('/api/app-config');
    const latest = res.data?.androidLatestVersion;
    const min = res.data?.androidMinVersion;

    if (valid(min) && compareVersions(current, min) < 0) {
      showing = true;
      lastCheck = 0; // ask again on the next open until updated
      Alert.alert(
        'Update required',
        'This version of CodingKida is too old. Please update the app to keep learning.',
        [{ text: 'Update', onPress: () => { showing = false; openStore(); } }],
        { cancelable: false },
      );
      return;
    }

    if (valid(latest) && compareVersions(current, latest) < 0) {
      const skipped = await AsyncStorage.getItem(SKIPPED_KEY).catch(() => null);
      if (skipped === latest) return;
      showing = true;
      Alert.alert(
        'New version available 🎉',
        'A new version of CodingKida is ready with improvements and fixes. Update now?',
        [
          { text: 'Later', style: 'cancel', onPress: () => { showing = false; AsyncStorage.setItem(SKIPPED_KEY, latest).catch(() => {}); } },
          { text: 'Update', onPress: () => { showing = false; openStore(); } },
        ],
        { cancelable: false },
      );
    }
  } catch {
    // offline / endpoint missing: no prompt
  }
}
