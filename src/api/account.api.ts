import { apiClient } from './client';

export const accountApi = {
  /**
   * Everything CodingKida holds about the signed-in student (DPDP right to access).
   * The server limits it to 3 downloads an hour and answers 429 with the reason.
   * Many tables are read, so it gets a longer timeout than the usual 15 s.
   */
  exportData: () =>
    apiClient
      .get<Record<string, unknown>>('/api/account/export', { timeout: 60000 })
      .then((r) => r.data),
};
