import { useEffect, useRef, useState } from 'react';
import { AppState, Alert, Keyboard } from 'react-native';
import { Stack, useRouter, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import * as ScreenOrientation from 'expo-screen-orientation';
import * as Notifications from 'expo-notifications';
import { useAuthStore } from '@/store';
import { AuthService, AttendanceService, stopCodoVoice } from '@/services';
import { isRememberMeValid, isSessionValid, refreshSession, StorageService, USER_KEY } from '@/services/storage.service';
import { studentApi, apiClient, authApi } from '@/api';
import { setSignedOutHandler, setConsentRequiredHandler } from '@/api/client';
import { useAppTheme } from '@/theme';
import { ConfettiHost } from '@/components/fun';
import { checkForAppUpdate } from '@/services/appUpdate.service';
// Loaded at start for its notification display setting (used by on-phone reminders).
import '@/services/notification.service';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 1000 * 60 * 10,
      gcTime: 1000 * 60 * 60 * 24 * 7,
      refetchOnWindowFocus: false,
      refetchOnMount: 'always',
      placeholderData: (prev: any) => prev,
    },
  },
});

const CACHE_KEY_PREFIX = 'ck_qcache_';
const CACHE_MAX_AGE = 1000 * 60 * 60 * 24 * 7; // 7 days

/**
 * Save entire React Query cache to AsyncStorage (user-specific)
 */
async function persistCache(userId: string) {
  try {
    const cache = queryClient.getQueryCache().getAll();
    const data: Record<string, any> = {};
    for (const query of cache) {
      if (query.state.data && query.state.status === 'success') {
        data[JSON.stringify(query.queryKey)] = query.state.data;
      }
    }
    await AsyncStorage.setItem(CACHE_KEY_PREFIX + userId, JSON.stringify({ data, timestamp: Date.now() }));
  } catch {}
}

/**
 * Restore cached data from AsyncStorage (user-specific) → instant UI
 */
async function restoreCache(userId: string) {
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY_PREFIX + userId);
    if (!raw) return;
    const { data, timestamp } = JSON.parse(raw);
    if (Date.now() - timestamp > CACHE_MAX_AGE) {
      await AsyncStorage.removeItem(CACHE_KEY_PREFIX + userId);
      return;
    }
    for (const [keyStr, value] of Object.entries(data)) {
      const queryKey = JSON.parse(keyStr);
      queryClient.setQueryData(queryKey, value);
    }
  } catch {}
}

/**
 * Clear cache for a specific user (on logout)
 */
async function clearUserCache(userId: string) {
  try {
    await AsyncStorage.removeItem(CACHE_KEY_PREFIX + userId);
  } catch {}
  queryClient.clear();
}

/**
 * Pre-fetch all major data silently after login, then repaint any screen that
 * is already mounted — mirrors the desktop app's "cache-instant + background
 * refresh + auto re-render" (stale-while-revalidate) behaviour so the user
 * never has to pull-to-refresh to see fresh data after login.
 *
 * IMPORTANT: the query keys here MUST match the keys the screens/hooks use, or
 * the prefetch fills a cache nobody reads and the screen never updates. In
 * particular the courses list uses ['courses', category, search] — not just
 * ['courses'] — so we prefetch the exact ['courses','All',''] key.
 */
function _prefetchAllData() {
  // fetchQuery (not prefetchQuery) so we can await + then invalidate to trigger
  // a reactive re-render of any mounted screen once fresh data lands.
  const jobs: Promise<unknown>[] = [
    queryClient.fetchQuery({ queryKey: ['dashboard'], queryFn: () => apiClient.get('/api/student/dashboard?signed=true').then(r => r.data) }),
    queryClient.fetchQuery({ queryKey: ['courses', 'All', ''], queryFn: () => apiClient.get('/api/courses').then(r => r.data) }),
    queryClient.fetchQuery({ queryKey: ['coins'], queryFn: () => apiClient.get('/api/coins').then(r => r.data) }),
    queryClient.fetchQuery({ queryKey: ['achievements'], queryFn: () => apiClient.get('/api/achievements').then(r => r.data) }),
    queryClient.fetchQuery({ queryKey: ['student-progress'], queryFn: () => apiClient.get('/api/student/progress').then(r => r.data) }),
    queryClient.fetchQuery({ queryKey: ['my-orders'], queryFn: () => apiClient.get('/api/student/orders').then(r => r.data) }),
    queryClient.fetchQuery({ queryKey: ['mall'], queryFn: () => apiClient.get('/api/mall').then(r => r.data) }),
    queryClient.fetchQuery({ queryKey: ['app-ratings'], queryFn: () => apiClient.get('/api/feedback/lesson?lessonId=app_rating').then(r => r.data) }),
  ];
  // Each job updates its own cache reactively as it resolves. React Query's
  // useQuery hooks subscribed to these keys will re-render automatically — no
  // manual refresh needed. Failures are swallowed (offline stays on cache).
  jobs.forEach((p) => p.catch(() => {}));
}

function AuthInitializer() {
  const { setAuth, clearAuth, setLoading } = useAuthStore();
  const router = useRouter();
  const pathname = usePathname();
  const pathRef = useRef(pathname);
  useEffect(() => { pathRef.current = pathname; }, [pathname]);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const userId = useAuthStore((s) => s.user?.id);
  const reminded = useRef<string | null>(null);

  // Parent verification: the server says this student must verify a parent first
  // (the deadline passed). Open the verification screen once.
  useEffect(() => {
    let busy = false;
    setConsentRequiredHandler(() => {
      if (busy || pathRef.current.startsWith('/parent-consent')) return;
      busy = true;
      router.replace('/parent-consent' as any);
      setTimeout(() => { busy = false; }, 4000);
    });
    return () => setConsentRequiredHandler(null);
  }, [router]);

  // After sign-in: does this student still need to verify a parent?
  //  - deadline passed  → open the verification screen (the app is on hold until done)
  //  - days left        → one reminder per sign-in, with a "Verify now" button
  useEffect(() => {
    if (!isAuthenticated || !userId) return;
    let cancelled = false;
    studentApi.getConsent()
      .then((c) => {
        if (cancelled || !c.enabled || !c.required || c.verified) return;
        if (pathRef.current.startsWith('/parent-consent')) return;
        if (c.blocked) { router.replace('/parent-consent' as any); return; }
        if (reminded.current === userId) return;
        reminded.current = userId;
        const left = c.daysLeft ?? 0;
        Alert.alert(
          'Parent verification needed',
          `Please ask your parent or guardian to confirm. ${left <= 1 ? 'Today is the last day.' : `You have ${left} days left.`} After that, learning stops until it is done.`,
          [
            { text: 'Later', style: 'cancel' },
            { text: 'Verify now', onPress: () => router.push('/parent-consent' as any) },
          ],
        );
      })
      .catch(() => { /* never block the app because this check failed */ });
    return () => { cancelled = true; };
  }, [isAuthenticated, userId, router]);

  // Device limit: the server signed this phone out (the account is now used on
  // another phone, or an admin unlinked it). Go back to the sign-in screen once.
  useEffect(() => {
    let shown = false;
    setSignedOutHandler((code, message) => {
      if (shown) return;
      shown = true;
      AttendanceService.recordEnd().catch(() => {});
      clearAuth();
      router.replace('/(auth)/login');
      Alert.alert(code === 'APP_UPDATE_REQUIRED' ? 'Update needed' : 'Signed out', message, [
        { text: 'OK', onPress: () => { shown = false; } },
      ]);
    });
    return () => setSignedOutHandler(null);
  }, [clearAuth, router]);

  useEffect(() => {
    const init = async () => {
      try {
        const token = await AuthService.getStoredToken();
        const user = await AuthService.getStoredUser();

        // Check: remember me (30 days) OR active session (1 hour)
        const rememberValid = await isRememberMeValid();
        const sessionValid = await isSessionValid();
        const canAutoLogin = rememberValid || sessionValid;

        if (token && user && canAutoLogin) {
          // Extend session by 1h since user is active
          await refreshSession();

          // Restore user-specific cache from disk FIRST → instant UI (no loading)
          if (user.id) await restoreCache(user.id);

          // Set auth — triggers app render with cached data already in React Query
          setAuth(token, user);

          // Fresh avatar (non-blocking)
          try {
            const avatarRes = await studentApi.getAvatar();
            if (avatarRes?.avatarUrl) {
              const updatedUser = { ...user, avatarUrl: avatarRes.avatarUrl };
              await StorageService.setObject(USER_KEY, updatedUser);
              setAuth(token, updatedUser);
            }
          } catch {}

          // Device limit: confirm this phone is still the student's phone. Older
          // sign-ins get tied to this phone (a new token comes back). If the
          // account moved to another phone, the signed-out handler below runs.
          authApi.checkDevice()
            .then(async (res) => {
              if (res?.token) {
                await StorageService.set('ck_token', res.token);
                setAuth(res.token, user);
              }
            })
            .catch(() => {});

          // Pre-fetch fresh data silently in background (updates cache)
          _prefetchAllData();

          // Phone push notifications are turned off (in-app notifications only), so the app no
          // longer asks for push permission or registers a push token at login.
        } else {
          clearAuth();
        }
      } catch {
        clearAuth();
      }
    };
    init();
  }, []);

  // Handle push notification tap → navigate to correct screen
  useEffect(() => {
    // Notification received while app is in foreground (display only, no nav)
    const foregroundSub = Notifications.addNotificationReceivedListener(() => {
      // Notification shown automatically via setNotificationHandler — no extra action needed
    });

    // Notification tapped by user → open notifications list + auto-open detail popup
    // (NO deep navigation to feature screens — as per product requirement)
    const responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
      try {
        const data = response.notification.request.content.data as {
          notificationId?: string;
          type?: string;
          action?: { type: string; target: string };
        };

        // Sunday "send this week's report" reminder → open My Report directly.
        if (data?.type === 'weekly_report_reminder') {
          setTimeout(() => router.push('/my-report' as any), 300);
          return;
        }

        // Small delay to ensure app is fully ready before navigating
        setTimeout(() => {
          const notifId = data?.notificationId;
          // Open notifications list; if we know the id, auto-open its popup
          router.push((notifId ? `/notifications?open=${notifId}` : '/notifications') as any);
        }, 300);
      } catch {
        // Silent fail — notification tap should never crash the app
      }
    });

    return () => {
      foregroundSub.remove();
      responseSub.remove();
    };
  }, [router]);

  // App usage time tracking + session refresh on foreground
  const appState = useRef(AppState.currentState);
  useEffect(() => {
    AttendanceService.recordStart();
    // New app version on the Play Store? Ask to update (on open, then at most every 6h).
    const updateTimer = setTimeout(() => { checkForAppUpdate(true); }, 3000);
    const sub = AppState.addEventListener('change', (nextState) => {
      if (appState.current === 'active' && nextState.match(/inactive|background/)) {
        // App sent to the background: Codo stops talking on every screen (not resumed).
        stopCodoVoice();
        AttendanceService.recordEnd();
        // Persist query cache to disk when app goes to background
        const user = useAuthStore.getState().user;
        if (user?.id) persistCache(user.id);
      }
      if (appState.current?.match(/inactive|background/) && nextState === 'active') {
        AttendanceService.recordStart();
        // Extend session by 1h when user brings app to foreground
        refreshSession();
        checkForAppUpdate();
      }
      appState.current = nextState;
    });
    return () => { clearTimeout(updateTimer); sub.remove(); };
  }, []);

  return null;
}

export default function RootLayout() {
  // Lock entire app to portrait — video player will unlock to landscape when fullscreen
  useEffect(() => {
    ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
  }, []);

  // Learning time: tell the tracker which screen is open and when the keyboard
  // is up (only learning screens, playing videos and recent touches count).
  const pathname = usePathname();
  const theme = useAppTheme();
  useEffect(() => { AttendanceService.setScreen(pathname); }, [pathname]);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => AttendanceService.setKeyboardOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => AttendanceService.setKeyboardOpen(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  return (
    <GestureHandlerRootView
      style={{ flex: 1 }}
      // Sees every touch first (never takes it), so idle time can be detected.
      onStartShouldSetResponderCapture={() => { AttendanceService.markInput(); return false; }}
      onMoveShouldSetResponderCapture={() => { AttendanceService.markInput(); return false; }}
    >
      <SafeAreaProvider>
        {/* Keyboard handling is OFF app-wide (existing screens keep their current
            behaviour). The live-room screen turns it on while mounted so its chat
            input always sits exactly above the keyboard on every Android device. */}
        <KeyboardProvider enabled={false}>
        <QueryClientProvider client={queryClient}>
          <AuthInitializer />
          {/* Light app → dark status-bar icons. Screens that stay dark (code editor,
              exercise, video, login) set style="light" themselves while open. */}
          <StatusBar style={theme.isDark ? 'light' : 'dark'} />
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.colors.bg } }}>
            <Stack.Screen name="index" options={{ headerShown: false }} />
            <Stack.Screen name="(auth)" />
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="course/[id]" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="lesson/[id]" options={{ animation: 'slide_from_bottom' }} />
            <Stack.Screen name="coding/[exerciseId]" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="final-test/[courseId]" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="draw-it/index" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="code-editor/index" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="code-editor/[problemId]" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="enrolled-courses" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="completed-videos" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="achievements" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="streak-history" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="my-report" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="student-progress" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="refer-earn" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="help-support" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="my-purchases" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="ck-mall" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="about-us" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="rate-us" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="downloads" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="offline-player" options={{ animation: 'slide_from_bottom' }} />
            <Stack.Screen name="change-password" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="delete-account" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="sparks" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="hidden-users" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="edit-profile" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="parent-consent" options={{ animation: 'slide_from_bottom', gestureEnabled: false }} />
            <Stack.Screen name="weekly-challenge" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="leaderboard" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="watchlist" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="notifications" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="live/index" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="live/recordings" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="live/[id]" options={{ animation: 'slide_from_bottom' }} />
          </Stack>
          {/* Confetti layer for celebrations (lesson done, quiz done, challenge solved…) */}
          <ConfettiHost />
        </QueryClientProvider>
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
