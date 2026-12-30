import { useCallback } from 'react';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuthStore, useCourseStore } from '@/store';
import { AuthService } from '@/services';
import { StorageService, USER_KEY } from '@/services/storage.service';
import { studentApi, authApi } from '@/api';
import type { ReplaceDevice } from '@/api/auth.api';
import { deregisterDevice, clearNotifState, registerPushToken } from '@/services/notification.service';
import type { LoginPayload, SignupPayload } from '@/types';

export const useAuth = () => {
  const { token, user, isAuthenticated, isLoading, setAuth, clearAuth, setLoading } =
    useAuthStore();
  const queryClient = useQueryClient();

  const login = useCallback(
    async (payload: LoginPayload, rememberMe = false, replace?: ReplaceDevice) => {
      setLoading(true);
      try {
        const { token, user } = await AuthService.login(payload, rememberMe, replace);
        // New session: drop the previous student's in-memory lesson (Continue Learning).
        useCourseStore.getState().reset();

        // Check if different user logged in — clear old cache
        const prevCacheRaw = await AsyncStorage.getItem('ck_qcache_last_user');
        if (prevCacheRaw && prevCacheRaw !== user.id) {
          // Different user — clear previous user's cache
          await AsyncStorage.removeItem('ck_qcache_' + prevCacheRaw);
          queryClient.clear();
        }
        await AsyncStorage.setItem('ck_qcache_last_user', user.id);

        // Fetch fresh avatar
        let finalUser = user;
        try {
          const avatarRes = await studentApi.getAvatar();
          if (avatarRes?.avatarUrl) {
            finalUser = { ...user, avatarUrl: avatarRes.avatarUrl };
            await StorageService.setObject(USER_KEY, finalUser);
          }
        } catch {}

        setAuth(token, finalUser);
        router.replace('/(tabs)/dashboard');
      } finally {
        setLoading(false);
      }
    },
    [setAuth, setLoading, queryClient]
  );

  // Passwordless OTP login: verify OTP → establish session → go to dashboard.
  // Reuses the same post-login flow as password login (cache isolation + avatar).
  const loginWithOtp = useCallback(
    async (email: string, otp: string, rememberMe = true, replace?: ReplaceDevice) => {
      setLoading(true);
      try {
        const data = await authApi.verifyOtp(email, otp, replace);
        if (!data.success || !data.token) throw new Error(data.message ?? 'Invalid OTP.');
        const user = data.user;

        await AuthService.loginWithToken(data.token, user, rememberMe);
        // New session: drop the previous student's in-memory lesson (Continue Learning).
        useCourseStore.getState().reset();

        // Different-user cache isolation (same as password login)
        const prevCacheRaw = await AsyncStorage.getItem('ck_qcache_last_user');
        if (prevCacheRaw && prevCacheRaw !== user.id) {
          await AsyncStorage.removeItem('ck_qcache_' + prevCacheRaw);
          queryClient.clear();
        }
        await AsyncStorage.setItem('ck_qcache_last_user', user.id);

        // Fresh avatar (non-blocking)
        let finalUser = user;
        try {
          const avatarRes = await studentApi.getAvatar();
          if (avatarRes?.avatarUrl) {
            finalUser = { ...user, avatarUrl: avatarRes.avatarUrl };
            await StorageService.setObject(USER_KEY, finalUser);
          }
        } catch {}

        setAuth(data.token, finalUser);
        // Account just created by this OTP sign-in: ask for notifications for the welcome push.
        if (data.isNewUser) registerPushToken().catch(() => {});
        router.replace('/(tabs)/dashboard');
      } finally {
        setLoading(false);
      }
    },
    [setAuth, setLoading, queryClient]
  );

  const signup = useCallback(
    async (payload: SignupPayload) => {
      setLoading(true);
      try {
        queryClient.clear(); // New user — always fresh
        const { token, user, consent } = await AuthService.signup(payload);
        // New session: drop the previous student's in-memory lesson (Continue Learning).
        useCourseStore.getState().reset();
        await AsyncStorage.setItem('ck_qcache_last_user', user.id);
        setAuth(token, user);
        // New account only: ask for notifications so the welcome push can arrive (non-blocking).
        registerPushToken().catch(() => {});
        // Under 18: the parent must be verified before anything else.
        if (consent?.required && !consent.verified) router.replace('/parent-consent' as any);
        else router.replace('/(tabs)/dashboard');
      } finally {
        setLoading(false);
      }
    },
    [setAuth, setLoading, queryClient]
  );

  const logout = useCallback(async () => {
    // Deactivate device push token + clear notification sync state (non-blocking)
    deregisterDevice().catch(() => {});
    clearNotifState().catch(() => {});
    // Clear ALL cached queries on logout so the next user (on the same device)
    // never sees the previous user's coins / achievements / progress. Prevents
    // the "rewards without attempting" illusion. Backend awards are unaffected.
    queryClient.clear();
    await AsyncStorage.removeItem('ck_qcache_last_user');
    await AuthService.logout();
    clearAuth();
    router.replace('/(auth)/login');
  }, [clearAuth, queryClient]);

  return { token, user, isAuthenticated, isLoading, login, loginWithOtp, signup, logout };
};
