import { useState, useEffect, useRef } from 'react';
import { StatusBar } from 'expo-status-bar';
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, ScrollView, Alert, Image,
  Keyboard, Platform, type ScrollViewInstance } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/hooks';
import { authApi } from '@/api';
import { Colors } from '@/theme';
import { StorageService } from '@/services';
import type { ReplaceDevice } from '@/api/auth.api';
import { DeviceChoiceModal, type DeviceChoice } from '@/components/common/DeviceChoiceModal';

// Securely stored (expo-secure-store, OS-encrypted) remembered credentials so
// the next launch prefills email + password and the user can log in directly.
const SAVED_LOGIN_KEY = 'ck_saved_login';

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const { login, loginWithOtp, isLoading } = useAuth();
  const scrollRef = useRef<ScrollViewInstance>(null);
  // Device limit: the "choose a phone to sign out" list (null = closed).
  const [deviceChoice, setDeviceChoice] = useState<{
    devices: DeviceChoice[];
    switchesLeft: number | null;
    onChoose: (deviceId: string) => void;
    onCancel: () => void;
  } | null>(null);

  // OTP (passwordless) login flow
  const [otpMode, setOtpMode] = useState(false);
  const [otpStep, setOtpStep] = useState<'email' | 'verify'>('email');
  const [otpEmail, setOtpEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpMsg, setOtpMsg] = useState<{ text: string; success: boolean } | null>(null);

  const resetOtp = () => {
    setOtpStep('email');
    setOtpEmail('');
    setOtpCode('');
    setOtpMsg(null);
    setOtpBusy(false);
  };

  const handleSendOtp = async () => {
    const em = otpEmail.trim();
    if (!em || !em.includes('@')) {
      setOtpMsg({ text: 'Please enter a valid email address.', success: false });
      return;
    }
    setOtpBusy(true);
    setOtpMsg(null);
    try {
      const data = await authApi.sendOtp(em);
      if (data.success) {
        setOtpStep('verify');
        setOtpMsg({ text: `OTP sent to ${em}. Check your inbox.`, success: true });
      } else {
        setOtpMsg({ text: data.message || 'Failed to send OTP.', success: false });
      }
    } catch (err: any) {
      // Server messages (e.g. "Too many codes requested…") have a status; no status = no connection.
      setOtpMsg({ text: err?.status ? (err.message || 'Failed to send OTP.') : 'Network error. Please check your connection.', success: false });
    } finally {
      setOtpBusy(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (!otpCode.trim() || otpCode.trim().length !== 6) {
      setOtpMsg({ text: 'Please enter the 6-digit OTP.', success: false });
      return;
    }
    setOtpBusy(true);
    setOtpMsg(null);
    try {
      await loginWithOtp(otpEmail.trim(), otpCode.trim(), true);
    } catch (err: any) {
      if (err?.code === 'DEVICE_LIMIT') {
        // The code is still valid: ask, then sign in again with the same code.
        askReplaceDevice(err, async (replace) => {
          try {
            await loginWithOtp(otpEmail.trim(), otpCode.trim(), true, replace);
          } catch (e: any) {
            if (e?.code === 'DEVICE_LIMIT') { setOtpBusy(false); handleVerifyOtp(); return; } // list changed: ask again
            setOtpMsg({ text: e?.message || 'Could not sign in.', success: false });
            setOtpBusy(false);
          }
        }, () => setOtpBusy(false));
        return;
      }
      setOtpMsg({ text: err?.message || 'Invalid OTP.', success: false });
      setOtpBusy(false);
    }
  };

  // Device limit: this account is already on its allowed phones. Step 1: ask.
  // Step 2 (like Hotstar): pick which phone to sign out. An older server sends
  // no list; then the server signs out the phone used least recently.
  const askReplaceDevice = (err: any, onConfirm: (replace: ReplaceDevice) => void, onCancel?: () => void) => {
    const left = typeof err?.data?.switchesLeft === 'number' ? err.data.switchesLeft : null;
    const devices: DeviceChoice[] = Array.isArray(err?.data?.devices) ? err.data.devices : [];
    const note = left !== null ? `\n\nYou can change your device ${left} more time${left === 1 ? '' : 's'} this month.` : '';
    Alert.alert('Use CodingKida on this phone?', `${err?.message ?? ''}${note}`, [
      { text: 'Cancel', style: 'cancel', onPress: onCancel },
      {
        text: 'Use this phone',
        onPress: () => {
          if (devices.length === 0) { onConfirm({}); return; }
          setDeviceChoice({
            devices,
            switchesLeft: left,
            onChoose: (replaceDeviceId) => { setDeviceChoice(null); onConfirm({ replaceDeviceId }); },
            onCancel: () => { setDeviceChoice(null); onCancel?.(); },
          });
        },
      },
    ]);
  };

  // Prefill saved credentials on mount (if the user ticked "Remember me"
  // previously). Fills email + password and checks the box so they can log in
  // directly or edit the values.
  useEffect(() => {
    StorageService.getObject<{ email?: string; password?: string }>(SAVED_LOGIN_KEY)
      .then((saved) => {
        if (saved && saved.email) {
          setEmail(saved.email);
          if (saved.password) setPassword(saved.password);
          setRememberMe(true);
        }
      })
      .catch(() => {});
  }, []);

  // Listen for keyboard show/hide to add bottom padding
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (e) => {
      setKeyboardHeight(e.endCoordinates.height);
      // Auto scroll to bottom so all form content is visible
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const handleLogin = async () => {
    if (!email.trim() || !password.trim()) {
      Alert.alert('Error', 'Please enter email and password.');
      return;
    }
    const doLogin = async (replace?: ReplaceDevice) => {
      await login({ email: email.trim(), password: password.trim() }, rememberMe, replace);
      // On success, save (or clear) credentials for next-launch autofill.
      // Stored in OS-encrypted secure storage. Only saved when "Remember me"
      // is ticked; otherwise any previously-saved copy is removed.
      try {
        if (rememberMe) {
          await StorageService.setObject(SAVED_LOGIN_KEY, { email: email.trim(), password: password.trim() });
        } else {
          await StorageService.delete(SAVED_LOGIN_KEY);
        }
      } catch { /* non-fatal */ }
    };
    try {
      await doLogin();
    } catch (err: any) {
      if (err?.code === 'DEVICE_LIMIT') {
        askReplaceDevice(err, (replace) => {
          doLogin(replace).catch((e: any) => {
            if (e?.code === 'DEVICE_LIMIT') { handleLogin(); return; } // list changed: ask again
            Alert.alert(e?.code === 'DEVICE_SWITCH_LIMIT' ? 'Device limit reached' : 'Login Failed', e?.message ?? 'Please try again.');
          });
        });
        return;
      }
      Alert.alert(err?.code === 'DEVICE_SWITCH_LIMIT' ? 'Device limit reached' : 'Login Failed', err.message ?? 'Please try again.');
    }
  };

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      <View style={styles.blob1} />
      <View style={styles.blob2} />
      <View style={styles.blob3} />

      <SafeAreaView style={{ flex: 1 }}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[styles.scrollContent, { paddingBottom: keyboardHeight > 0 ? keyboardHeight : 40 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
          <View style={styles.content}>
            {/* Logo */}
            <View style={styles.logoRow}>
              <Image
                source={require('../../assets/icon.png')}
                style={styles.logoImage}
                resizeMode="contain"
              />
            </View>

            {/* Welcome Back heading */}
            <View style={styles.heroRow}>
              <Text style={styles.heroTitle}>
                Welcome <Text style={styles.heroAccent}>Back!</Text>
              </Text>
            </View>

            {/* Subtitle with dot decorators */}
            <View style={styles.subtitleRow}>
              <View style={styles.subtitleDot} />
              <Text style={styles.subtitleText}>Continue your coding journey</Text>
              <View style={styles.subtitleDot} />
            </View>

            {/* Login Card */}
            <View style={styles.card}>
              {!otpMode ? (
                <>
                  {/* Email */}
                  <View style={styles.formGroup}>
                    <Text style={styles.label}>Email</Text>
                    <View style={styles.inputWrapper}>
                      <Text style={styles.inputIcon}>✉️</Text>
                      <TextInput
                        style={styles.input}
                        placeholder="you@example.com"
                        placeholderTextColor="#64748b"
                        value={email}
                        onChangeText={setEmail}
                        keyboardType="email-address"
                        autoCapitalize="none"
                        autoCorrect={false}
                      />
                    </View>
                  </View>

                  {/* Password */}
                  <View style={styles.formGroup}>
                    <Text style={styles.label}>Password</Text>
                    <View style={styles.inputWrapper}>
                      <Text style={styles.inputIcon}>🔒</Text>
                      <TextInput
                        style={[styles.input, { paddingRight: 48 }]}
                        placeholder="••••••••"
                        placeholderTextColor="#64748b"
                        value={password}
                        onChangeText={setPassword}
                        secureTextEntry={!showPassword}
                      />
                      <TouchableOpacity
                        style={styles.eyeBtn}
                        onPress={() => setShowPassword(!showPassword)}
                      >
                        <Text style={{ fontSize: 16 }}>{showPassword ? '🙈' : '👁️'}</Text>
                      </TouchableOpacity>
                    </View>
                  </View>

                  {/* Remember me (left) + Forgot password (right): one row, like most apps */}
                  <View style={styles.optionsRow}>
                    <TouchableOpacity
                      style={styles.rememberRow}
                      onPress={() => setRememberMe(!rememberMe)}
                      activeOpacity={0.7}
                    >
                      <View style={[styles.checkbox, rememberMe && styles.checkboxChecked]}>
                        {rememberMe && <Text style={styles.checkmark}>✓</Text>}
                      </View>
                      <Text style={styles.rememberText}>Remember me</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => router.push('/(auth)/forgot-password')} hitSlop={8}>
                      <Text style={styles.forgotText}>Forgot password?</Text>
                    </TouchableOpacity>
                  </View>

                  {/* Login Button */}
                  <TouchableOpacity
                    style={[styles.loginBtn, isLoading && styles.loginBtnDisabled]}
                    onPress={handleLogin}
                    disabled={isLoading}
                  >
                    <Text style={styles.loginBtnText}>
                      {isLoading ? '⏳ Logging in...' : 'Log In  →'}
                    </Text>
                  </TouchableOpacity>

                  {/* "or" divider, then the password-free option */}
                  <View style={styles.orRow}>
                    <View style={styles.orLine} />
                    <Text style={styles.orText}>or</Text>
                    <View style={styles.orLine} />
                  </View>
                  <TouchableOpacity onPress={() => { setOtpMode(true); resetOtp(); }} style={styles.otpBtn} activeOpacity={0.8}>
                    <Text style={styles.otpToggleText}>📧 Log in with email code</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  {/* OTP Email */}
                  <View style={styles.formGroup}>
                    <Text style={styles.label}>Email</Text>
                    <View style={styles.inputWrapper}>
                      <Text style={styles.inputIcon}>✉️</Text>
                      <TextInput
                        style={styles.input}
                        placeholder="you@example.com"
                        placeholderTextColor="#64748b"
                        value={otpEmail}
                        onChangeText={setOtpEmail}
                        keyboardType="email-address"
                        autoCapitalize="none"
                        autoCorrect={false}
                        editable={otpStep === 'email'}
                      />
                    </View>
                  </View>

                  {/* OTP Code (step 2) */}
                  {otpStep === 'verify' && (
                    <View style={styles.formGroup}>
                      <Text style={styles.label}>Enter 6-digit OTP</Text>
                      <View style={styles.inputWrapper}>
                        <Text style={styles.inputIcon}>🔢</Text>
                        <TextInput
                          style={styles.input}
                          placeholder="••••••"
                          placeholderTextColor="#64748b"
                          value={otpCode}
                          onChangeText={(t) => setOtpCode(t.replace(/[^0-9]/g, '').slice(0, 6))}
                          keyboardType="number-pad"
                          maxLength={6}
                        />
                      </View>
                    </View>
                  )}

                  {/* OTP message */}
                  {otpMsg && (
                    <Text style={[styles.otpMsg, { color: otpMsg.success ? Colors.success : Colors.danger }]}>
                      {otpMsg.text}
                    </Text>
                  )}

                  {/* Action button: Send OTP / Verify */}
                  <TouchableOpacity
                    style={[styles.loginBtn, (otpBusy || isLoading) && styles.loginBtnDisabled]}
                    onPress={otpStep === 'email' ? handleSendOtp : handleVerifyOtp}
                    disabled={otpBusy || isLoading}
                  >
                    <Text style={styles.loginBtnText}>
                      {otpStep === 'email'
                        ? (otpBusy ? '⏳ Sending OTP...' : '📧 Send OTP')
                        : ((otpBusy || isLoading) ? '⏳ Verifying...' : '✓ Verify OTP')}
                    </Text>
                  </TouchableOpacity>

                  {/* Cancel — back to password login */}
                  <TouchableOpacity onPress={() => { setOtpMode(false); resetOtp(); }} style={styles.forgotRow}>
                    <Text style={styles.forgotText}>Cancel — use password login instead</Text>
                  </TouchableOpacity>
                </>
              )}
            </View>
          </View>
        </ScrollView>

        {/* Sign up — pinned to the bottom so it is always visible without
            scrolling (like Instagram). Hidden while the keyboard is open. */}
        {keyboardHeight === 0 && (
          <View style={styles.signupBar}>
            <Text style={styles.signupText}>Don&apos;t have an account?</Text>
            <TouchableOpacity
              style={styles.signupBtn}
              onPress={() => router.push('/(auth)/signup')}
              activeOpacity={0.8}
            >
              <Text style={styles.signupBtnText}>Create new account</Text>
            </TouchableOpacity>
          </View>
        )}
      </SafeAreaView>
      <DeviceChoiceModal
        visible={!!deviceChoice}
        devices={deviceChoice?.devices ?? []}
        switchesLeft={deviceChoice?.switchesLeft ?? null}
        onChoose={(id) => deviceChoice?.onChoose(id)}
        onCancel={() => deviceChoice?.onCancel()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0d0b1e' },
  blob1: { position: 'absolute', width: 300, height: 300, borderRadius: 150, backgroundColor: '#3730a3', top: -100, left: -80, opacity: 0.35 },
  blob2: { position: 'absolute', width: 250, height: 250, borderRadius: 125, backgroundColor: '#4338ca', bottom: -80, right: -50, opacity: 0.3 },
  blob3: { position: 'absolute', width: 200, height: 200, borderRadius: 100, backgroundColor: '#6366f1', top: '40%', right: -60, opacity: 0.2 },
  // Compact spacing so the whole form fits on one screen on most phones (like Instagram);
  // the screen still scrolls on very small phones or while the keyboard is open.
  content: { paddingHorizontal: 20, paddingVertical: 12 },
  scrollContent: { flexGrow: 1, justifyContent: 'center' },

  logoRow: { alignItems: 'center', marginBottom: 8 },
  logoImage: { width: 72, height: 72, borderRadius: 36 },

  heroRow: { alignItems: 'center', marginBottom: 4 },
  heroTitle: { fontSize: 26, fontWeight: '800', color: '#fff' },
  heroAccent: { color: '#7c3aed', fontWeight: '800' },

  subtitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: 16, gap: 8 },
  subtitleDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#7c3aed' },
  subtitleText: { color: '#94a3b8', fontSize: 14 },

  card: {
    backgroundColor: '#1a1830', borderRadius: 16,
    padding: 20, marginBottom: 8,
  },

  formGroup: { marginBottom: 14 },
  label: { fontSize: 14, fontWeight: '700', color: '#e2e8f0', marginBottom: 6 },
  inputWrapper: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
    borderRadius: 10, overflow: 'hidden',
  },
  inputIcon: { paddingHorizontal: 12, fontSize: 15 },
  input: { flex: 1, paddingVertical: 12, paddingRight: 12, color: '#fff', fontSize: 15 },
  eyeBtn: { padding: 12 },

  optionsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  rememberRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  checkbox: {
    width: 20, height: 20, borderRadius: 5,
    borderWidth: 2, borderColor: '#7c3aed',
    alignItems: 'center', justifyContent: 'center',
  },
  checkboxChecked: { backgroundColor: '#7c3aed' },
  checkmark: { color: '#fff', fontSize: 13, fontWeight: '700' },
  rememberText: { color: '#94a3b8', fontSize: 14 },

  loginBtn: {
    backgroundColor: '#7c3aed', borderRadius: 10,
    paddingVertical: 15, alignItems: 'center', marginTop: 4,
  },
  loginBtnDisabled: { opacity: 0.6 },
  loginBtnText: { color: '#fff', fontSize: 16, fontWeight: '700', letterSpacing: 0.5 },

  forgotRow: { alignItems: 'center', marginTop: 14 },
  forgotText: { color: Colors.primary, fontSize: 14, fontWeight: '600' },

  orRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 12 },
  orLine: { flex: 1, height: 1, backgroundColor: 'rgba(255,255,255,0.1)' },
  orText: { color: '#64748b', fontSize: 13 },
  otpBtn: {
    alignItems: 'center', paddingVertical: 12, borderRadius: 10,
    borderWidth: 1, borderColor: 'rgba(167,139,250,0.45)',
  },
  otpToggleText: { color: '#a78bfa', fontSize: 14, fontWeight: '700' },
  otpMsg: { fontSize: 13, fontWeight: '600', marginBottom: 12, textAlign: 'center' },

  signupBar: {
    paddingHorizontal: 20, paddingTop: 12, paddingBottom: 12,
    borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.08)',
    backgroundColor: '#0d0b1e', alignItems: 'center', gap: 8,
  },
  signupText: { color: '#94a3b8', fontSize: 14 },
  signupBtn: {
    alignSelf: 'stretch', alignItems: 'center',
    borderWidth: 1.5, borderColor: '#7c3aed', borderRadius: 10, paddingVertical: 12,
  },
  signupBtnText: { color: '#a78bfa', fontSize: 15, fontWeight: '700' },
});
