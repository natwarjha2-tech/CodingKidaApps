import { apiClient } from './client';
import type { AuthResponse, LoginPayload, SignupPayload } from '@/types';
import { getDeviceInfo } from '@/services/device.service';

/**
 * Device limit: the student confirmed "use this phone instead".
 * `replaceDeviceId` = the phone they chose to sign out. Without it (older
 * server), the server signs out the phone used least recently.
 */
export type ReplaceDevice = { replaceDeviceId?: string };

/** Body fields for a sign-in that may replace a device. */
const replaceFields = (replace?: ReplaceDevice) =>
  replace ? { replaceDevice: true, replaceDeviceId: replace.replaceDeviceId } : { replaceDevice: false };

export const authApi = {
  login: async (payload: LoginPayload, replace?: ReplaceDevice) => {
    const device = await getDeviceInfo();
    return apiClient
      .post<AuthResponse>('/api/auth/login', { ...payload, device, ...replaceFields(replace) })
      .then((r) => r.data);
  },

  signup: async (payload: SignupPayload) => {
    const device = await getDeviceInfo();
    return apiClient.post<AuthResponse>('/api/auth/signup', { ...payload, device }).then((r) => r.data);
  },

  changePassword: (currentPassword: string, newPassword: string) =>
    apiClient
      .post('/api/auth/change-password', { currentPassword, newPassword })
      .then((r) => r.data),

  forgotPassword: (email: string) =>
    apiClient.post('/api/auth/forgot-password', { email }).then((r) => r.data),

  // Passwordless email OTP login (mirrors desktop)
  sendOtp: (email: string) =>
    apiClient
      .post<{ success: boolean; message?: string }>('/api/auth/send-otp', { email })
      .then((r) => r.data),

  verifyOtp: async (email: string, otp: string, replace?: ReplaceDevice) => {
    const device = await getDeviceInfo();
    return apiClient
      .post<AuthResponse>('/api/auth/verify-otp', { email, otp, device, ...replaceFields(replace) })
      .then((r) => r.data);
  },

  /**
   * App start with a saved sign-in: confirms this phone is still the student's
   * phone. May return a new token (older sign-ins get tied to this phone).
   */
  checkDevice: async () => {
    const device = await getDeviceInfo();
    return apiClient
      .post<{ success: boolean; token?: string }>('/api/auth/device', { device })
      .then((r) => r.data);
  },
};
