import { apiClient } from './client';

export const downloadsApi = {
  /**
   * Take one of today's offline video downloads (3 a day per student, the same
   * rule as the website and desktop). The server answers 429 with the reason
   * when the day's limit is used up; downloading the same lesson again on the
   * same day does not use another one.
   */
  claim: (lessonId: string) =>
    apiClient
      .post<{ success: boolean; allowed: boolean; left: number }>('/api/downloads/claim', {
        lessonId,
        platform: 'mobile',
      })
      .then((r) => r.data),
};
