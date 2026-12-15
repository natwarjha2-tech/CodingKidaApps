import * as FileSystem from 'expo-file-system/legacy';
import { accountApi } from '@/api';
import { serverMessage } from '@/utils/apiErrors';
import { shareFile } from '@/utils/shareFile';

// One fixed name: each download replaces the last one, so copies never pile up in the app's cache.
const FILE_NAME = 'codingkida-my-data.json';

/**
 * "Download my data": fetches everything CodingKida holds about the student
 * (same file the website gives) and opens the share sheet so it can be saved or
 * sent. Throws an Error with the server's reason (e.g. the 3-an-hour limit).
 */
export async function downloadMyData(): Promise<void> {
  let data: Record<string, unknown>;
  try {
    data = await accountApi.exportData();
  } catch (e) {
    throw new Error(serverMessage(e, 'Could not download your data. Please check your internet and try again.'));
  }
  const path = `${FileSystem.cacheDirectory}${FILE_NAME}`;
  await FileSystem.writeAsStringAsync(path, JSON.stringify(data, null, 2));
  await shareFile(path, {
    mimeType: 'application/json',
    UTI: 'public.json',
    dialogTitle: 'Save or share your CodingKida data',
  });
}
