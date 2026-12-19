import { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, Alert, TextInput, ActivityIndicator, KeyboardAvoidingView, Platform, Image, Animated } from 'react-native';
import { PressableScale } from '@/components/fun';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useQuery } from '@tanstack/react-query';
import { useAuth, useDashboard, useCoins, useWeeklyStreakCount, useRefreshAll } from '@/hooks';
import { useProfilePhoto } from '@/hooks/useProfilePhoto';
import { Colors, useThemedStyles, type Theme, useAppTheme, useThemeMode, setThemeMode, THEME_SWITCH_ENABLED } from '@/theme';
import { apiClient, studentApi, achievementsApi } from '@/api';
import { CoinsModal } from '@/components/common/CoinsModal';
import { getUnreadCount } from '@/services/notification.service';
import { ProfileVerification } from '@/components/common/ProfileVerification';
import { FunBanner } from '@/components/common/FunBanner';

// Profile-section lavender palette (per provided color spec).
const L_BASE = {
  bg: '#F1F0FF',          // Main app background — Very Soft Lavender
  ink: '#151A2E',         // Text — Deep Navy
  sub: '#68718A',         // Secondary text — Muted Blue-Gray
  blue: '#6538FF', blueSoft: '#E3DEFF',   // primary → Bright Purple; soft card → Soft Lavender
  purple: '#6538FF', purpleSoft: '#E3DEFF',
  green: '#22C55E', greenSoft: '#E4F8EC',
  amber: '#F5A623', amberSoft: '#FFF3DC', pink: '#F0316E', pinkSoft: '#FCE4EE',
  line: '#E6E3FA',        // soft lavender border
  card: '#FFFFFF',        // Cards — white on lavender (settings-list style)
};

type MenuItem = { emoji: string; label: string; sub: string; color: string; count?: number };

// Settings grouped by purpose (the layout used by Google, Duolingo, Khan Academy…).
// Same items and the same screens as before — only grouped, with a short hint each.
const MENU_GROUPS: { title: string; items: MenuItem[] }[] = [
  {
    title: 'Learning',
    items: [
      { emoji: '📊', label: 'My Report', sub: 'Your learning report', color: Colors.primary },
      { emoji: '📈', label: 'Student Progress', sub: 'Lessons, quizzes and scores', color: Colors.success },
      { emoji: '📚', label: 'Course History', sub: 'Your courses', color: Colors.warning },
    ],
  },
  {
    title: 'Rewards',
    items: [
      { emoji: '🏪', label: 'CK Mall', sub: 'Use your coins', color: Colors.coin },
      { emoji: '🎁', label: 'Refer & Earn', sub: 'Invite friends, earn coins', color: Colors.success },
    ],
  },
  {
    title: 'Account & privacy',
    items: [
      { emoji: '🔒', label: 'Change Password', sub: 'Keep your account safe', color: Colors.purple },
      { emoji: '🙈', label: 'Hidden users', sub: 'Students you hid in chat', color: Colors.muted },
    ],
  },
  {
    title: 'Help & about',
    items: [
      { emoji: '❤️', label: 'Help & Support', sub: 'Chat, email or call us', color: Colors.secondary },
      { emoji: '⭐', label: 'Rate Us', sub: 'Tell us what you think', color: Colors.warning },
      { emoji: 'ℹ️', label: 'About Us', sub: 'CodingKida, terms and privacy', color: Colors.muted },
    ],
  },
];

export default function ProfileScreen() {
  const styles = useThemedStyles(makeStyles);
  const L = useAppTheme().adapt(L_BASE);
  const { user, logout } = useAuth();
  const queryClient = useQueryClient();

  // Real backend data for top bar
  const { data: coinsData } = useCoins();
  const totalCoins = coinsData?.totalCoins ?? 0;
  const [coinsModalVisible, setCoinsModalVisible] = useState(false);
  const [notifUnread, setNotifUnread] = useState(0);
  const themeMode = useThemeMode();
  useEffect(() => { getUnreadCount().then(setNotifUnread).catch(() => {}); }, []);
  const { refreshAll, refreshing, spin } = useRefreshAll();

  // Kept as before: these also keep the dashboard / streak / achievements data
  // warm for the screens that show them.
  useWeeklyStreakCount();
  useDashboard();
  useQuery({
    queryKey: ['achievements'],
    queryFn: () => achievementsApi.get(),
    staleTime: 1000 * 60 * 5,
  });

  // Real profile (for joined date) — GET /api/student returns user.createdAt + enrolledSince
  const { data: profileData } = useQuery({
    queryKey: ['student-profile'],
    queryFn: () => studentApi.getProfile(),
    staleTime: 1000 * 60 * 10,
  });

  // Joined date — real backend value (createdAt / enrolledSince); hidden if unavailable
  const joinedDate = (() => {
    const s: any = profileData?.student;
    const raw = s?.createdAt ?? s?.enrolledSince ?? (user as any)?.createdAt;
    if (!raw) return null;
    const d = new Date(raw);
    if (isNaN(d.getTime())) return null;
    return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  })();

  // Pre-fetch data for sub-pages so they open instantly (no loading spinner)
  useEffect(() => {
    queryClient.prefetchQuery({
      queryKey: ['student-progress'],
      queryFn: () => apiClient.get('/api/student/progress').then(r => r.data),
      staleTime: 1000 * 60 * 5,
    });
    queryClient.prefetchQuery({
      queryKey: ['my-orders'],
      queryFn: () => apiClient.get('/api/student/orders').then(r => r.data),
      staleTime: 1000 * 60 * 5,
    });
    queryClient.prefetchQuery({
      queryKey: ['mall'],
      queryFn: () => apiClient.get('/api/mall').then(r => r.data),
      staleTime: 1000 * 60 * 2,
    });
    queryClient.prefetchQuery({
      queryKey: ['app-ratings'],
      queryFn: () => apiClient.get('/api/feedback/lesson?lessonId=app_rating').then(r => r.data),
      staleTime: 1000 * 60 * 2,
    });
  }, []);

  // Profile photo: add / replace / remove (shared with Edit Profile)
  const { avatarUri, uploading, handleAvatarPress } = useProfilePhoto();

  const [showChangePassword, setShowChangePassword] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  const handleLogout = () => {
    Alert.alert('Logout', 'Are you sure you want to logout?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Logout', style: 'destructive', onPress: logout },
    ]);
  };

  const handleChangePassword = async () => {
    if (!currentPassword || !newPassword || !confirmPassword) {
      Alert.alert('Error', 'Please fill all fields.');
      return;
    }
    if (newPassword.length < 6) {
      Alert.alert('Error', 'New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert('Error', 'Passwords do not match.');
      return;
    }
    setChangingPassword(true);
    try {
      await apiClient.post('/api/auth/change-password', {
        currentPassword,
        newPassword,
      });
      Alert.alert('Success', 'Password changed successfully!');
      setShowChangePassword(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Failed to change password.';
      Alert.alert('Error', msg);
    } finally {
      setChangingPassword(false);
    }
  };

  const handleMenuPress = (label: string) => {
    switch (label) {
      case 'Change Password':
        router.push('/change-password');
        break;
      case 'My Report':
        router.push('/my-report');
        break;
      case 'Student Progress':
        router.push('/student-progress');
        break;
      case 'Hidden users':
        router.push('/hidden-users' as any);
        break;
      case 'Course History':
        router.push('/my-purchases');
        break;
      case 'CK Mall':
        router.push('/ck-mall');
        break;
      case 'Refer & Earn':
        router.push('/refer-earn');
        break;
      case 'About Us':
        router.push('/about-us');
        break;
      case 'Rate Us':
        router.push('/rate-us');
        break;
      case 'Help & Support':
        router.push('/help-support');
        break;
      case 'Delete Account':
        router.push('/delete-account' as any);
        break;
      default:
        break;
    }
  };

  const initial = user?.name?.charAt(0).toUpperCase() ?? 'U';

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>

      {/* Top bar — dashboard-consistent (no avatar) */}
      <View style={styles.topbar}>
        <View>
          <Text style={styles.logo}>Coding<Text style={styles.lk}>K</Text><Text style={styles.li}>i</Text><Text style={styles.ld}>d</Text><Text style={styles.la}>a</Text></Text>
          <Text style={styles.tagline}>Learn  •  Practice  •  Grow</Text>
        </View>
        <View style={styles.topActions}>
          <PressableScale style={styles.coinPill} onPress={() => setCoinsModalVisible(true)} activeOpacity={0.7} accessibilityLabel="Coins">
            <Text style={styles.coinTxt}>🪙 {totalCoins}</Text>
          </PressableScale>
          <PressableScale style={[styles.iconBtn, styles.iconBtnAmber]} onPress={() => router.push('/leaderboard')} activeOpacity={0.7} accessibilityLabel="Leaderboard">
            <Text>🏆</Text>
          </PressableScale>
          <PressableScale style={styles.iconBtn} onPress={refreshAll} disabled={refreshing} activeOpacity={0.7}>
            <Animated.Text style={{ transform: [{ rotate: spin }] }}>🔄</Animated.Text>
          </PressableScale>
          <PressableScale style={styles.iconBtn} onPress={() => router.push('/notifications')} activeOpacity={0.7} accessibilityLabel="Notifications">
            <Text>🔔</Text>
            {notifUnread > 0 && (
              <View style={styles.bellBadge}><Text style={styles.bellBadgeText}>{notifUnread > 99 ? '99+' : notifUnread}</Text></View>
            )}
          </PressableScale>
        </View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">

        {/* Heading + Keep Learning pill */}
        <View style={styles.headRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.pageTitle}>😊 My Profile</Text>
          </View>
          <View style={styles.klPill}><Text style={styles.klText}>Keep Learning{'\n'}Keep Growing 🚀</Text></View>
        </View>

        {/* Profile header card — centred photo, name, status, actions */}
        <View style={styles.profileCard}>
          <View style={styles.profileBand}><FunBanner /></View>
          <PressableScale
            style={styles.avatarWrap}
            onPress={handleAvatarPress}
            disabled={uploading}
            accessibilityLabel={avatarUri ? 'Change or remove profile photo' : 'Add profile photo'}
          >
            <View style={styles.avatar}>
              {avatarUri ? (
                <Image source={{ uri: avatarUri }} style={styles.avatarImg} />
              ) : (
                <Text style={styles.avatarText}>{initial}</Text>
              )}
              {uploading && (
                <View style={styles.avatarUploadingOverlay}>
                  <ActivityIndicator color="#fff" size="small" />
                </View>
              )}
            </View>
            <View style={styles.cameraBtn}>
              <Text style={{ fontSize: 13 }}>📷</Text>
            </View>
          </PressableScale>

          <Text style={styles.profileName} numberOfLines={1}>{user?.name ?? '—'}</Text>
          <Text style={styles.profileEmail} numberOfLines={1}>{user?.email ?? '—'}</Text>

          <View style={styles.badgeRow}>
            {/* Profile status: Verified / Unverified (tap Unverified to verify) */}
            <ProfileVerification variant="badge" />
            {/* Joined — only when backend provides the date (never fabricated).
                Uses 🎓 (not the 📅 emoji, whose artwork always shows "Jul 17"). */}
            {joinedDate && (
              <View style={styles.joinedChip}>
                <Text style={styles.joinedChipText}>🎓 Joined {joinedDate}</Text>
              </View>
            )}
          </View>

          <View style={styles.profileBtnRow}>
            <PressableScale style={[styles.profileBtn, styles.viewProfileBtn]} onPress={() => router.push({ pathname: '/edit-profile', params: { mode: 'view' } })}>
              <Text style={[styles.profileBtnText, styles.viewProfileText]}>👁️  View Profile</Text>
            </PressableScale>
            <PressableScale style={[styles.profileBtn, styles.editProfileBtn]} onPress={() => router.push('/edit-profile')}>
              <Text style={[styles.profileBtnText, styles.editProfileText]}>✏️  Edit Profile</Text>
            </PressableScale>
          </View>
        </View>

        {/* Enrolled Courses & Achievements previews removed here — they already
            live on the Dashboard, so showing them again on Profile was a
            duplicate. The menu below links to the full pages. */}

        {/* Light / Dark. ("Same as phone" needs app.json userInterfaceStyle "automatic"; add it after testing native inputs on a dark phone.) */}
        {THEME_SWITCH_ENABLED && (
        <View style={styles.group}>
          <Text style={styles.groupTitle}>APP</Text>
          <View style={styles.groupCard}>
              <View style={styles.menuItem}>
                <View style={[styles.menuIconWrap, { backgroundColor: `${Colors.primary}20` }]}>
                  <Text style={styles.menuEmoji}>🌗</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.menuLabel}>Theme</Text>
                  <View style={styles.themeRow}>
                    {([['light', '☀️ Light'], ['dark', '🌙 Dark']] as const).map(([m, label]) => (
                      <PressableScale
                        key={m}
                        style={[styles.themePill, themeMode === m && styles.themePillOn]}
                        onPress={() => setThemeMode(m)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: themeMode === m }}
                      >
                        <Text style={[styles.themePillText, themeMode === m && styles.themePillTextOn]}>{label}</Text>
                      </PressableScale>
                    ))}
                  </View>
                </View>
              </View>
          </View>
        </View>
        )}

        {/* Grouped settings list */}
        {MENU_GROUPS.map((group) => (
          <View key={group.title} style={styles.group}>
            <Text style={styles.groupTitle}>{group.title.toUpperCase()}</Text>
            <View style={styles.groupCard}>
              {group.items.map((item, i) => (
                <View key={item.label}>
                  <PressableScale
                    style={[styles.menuItem, i > 0 && styles.menuItemDivider]}
                    onPress={() => handleMenuPress(item.label)}
                    activeOpacity={0.6}
                  >
                    <View style={[styles.menuIconWrap, { backgroundColor: `${item.color}20` }]}>
                      <Text style={styles.menuEmoji}>{item.emoji}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.menuLabel}>{item.label}</Text>
                      <Text style={styles.menuSub} numberOfLines={1}>{item.sub}</Text>
                    </View>
                    {item.count !== undefined && (
                      <View style={styles.menuCount}><Text style={styles.menuCountText}>{item.count}</Text></View>
                    )}
                    <Text style={styles.menuArrow}>
                      {item.label === 'Change Password' && showChangePassword ? '⌄' : '›'}
                    </Text>
                  </PressableScale>

                  {/* Expandable Change Password Form */}
                  {item.label === 'Change Password' && showChangePassword && (
                    <View style={styles.changePasswordForm}>
                      <TextInput
                        style={styles.pwInput}
                        placeholder="Current Password"
                        placeholderTextColor={Colors.muted}
                        secureTextEntry
                        value={currentPassword}
                        onChangeText={setCurrentPassword}
                      />
                      <TextInput
                        style={styles.pwInput}
                        placeholder="New Password"
                        placeholderTextColor={Colors.muted}
                        secureTextEntry
                        value={newPassword}
                        onChangeText={setNewPassword}
                      />
                      <TextInput
                        style={styles.pwInput}
                        placeholder="Confirm New Password"
                        placeholderTextColor={Colors.muted}
                        secureTextEntry
                        value={confirmPassword}
                        onChangeText={setConfirmPassword}
                      />
                      <PressableScale
                        style={styles.pwSubmitBtn}
                        onPress={handleChangePassword}
                        disabled={changingPassword}
                      >
                        {changingPassword ? (
                          <ActivityIndicator color="#fff" size="small" />
                        ) : (
                          <Text style={styles.pwSubmitText}>Update Password</Text>
                        )}
                      </PressableScale>
                    </View>
                  )}
                </View>
              ))}
            </View>
          </View>
        ))}

        {/* Logout */}
        <PressableScale style={styles.logoutBtn} onPress={handleLogout}>
          <Text style={styles.logoutEmoji}>🚪</Text>
          <Text style={styles.logoutText}>Logout</Text>
        </PressableScale>

        {/* Delete account — kept apart at the bottom, as app stores expect */}
        <PressableScale style={styles.deleteRow} onPress={() => handleMenuPress('Delete Account')}>
          <Text style={styles.deleteText}>🗑️  Delete Account</Text>
        </PressableScale>

        <View style={{ height: 32 }} />
      </ScrollView>
      </KeyboardAvoidingView>

      {/* Coins Modal — same shared modal as Dashboard (consistent behaviour) */}
      <CoinsModal visible={coinsModalVisible} onClose={() => setCoinsModalVisible(false)} />
    </SafeAreaView>
  );
}

// Light values for module-level helpers; components/styles use the themed copy.
const L = L_BASE;

const makeStyles = (t: Theme) => {
  const L = t.adapt(L_BASE);
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: L.bg },

  // Top bar
  topbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 6, paddingBottom: 6 },
  logo: { fontSize: 20, fontWeight: '900', color: L.ink },
  lk: { color: t.fg('#FA0514') }, li: { color: t.fg('#FCCE02') }, ld: { color: t.fg('#9BE900') }, la: { color: t.fg('#42C900') },
  tagline: { fontSize: 11.5, fontWeight: '600', color: L.sub, marginTop: 1, letterSpacing: 0.3 },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  coinPill: { backgroundColor: t.bg('#FFF3D6'), borderRadius: 16, paddingHorizontal: 10, paddingVertical: 5 },
  coinTxt: { fontSize: 13.5, fontWeight: '900', color: t.fg('#8A6D00') },
  iconBtnAmber: { backgroundColor: t.bg('#FFF3DC') },
  bellBadge: { position: 'absolute', top: -3, right: -3, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: t.bg('#ef4444'), alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3, borderWidth: 1.5, borderColor: t.line('#fff') },
  bellBadgeText: { color: t.fg('#fff'), fontSize: 11, fontWeight: '700' },
  iconBtn: { width: 32, height: 32, borderRadius: 11, backgroundColor: L.blueSoft, alignItems: 'center', justifyContent: 'center' },

  // Heading + keep-learning pill
  headRow: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12, gap: 10 },
  pageTitle: { fontSize: 24, fontWeight: '900', color: L.ink },
  klPill: { backgroundColor: L.purpleSoft, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 },
  klText: { color: L.purple, fontSize: 12, fontWeight: '800', textAlign: 'center', lineHeight: 15.5 },

  // Profile header card
  profileCard: {
    marginHorizontal: 16, marginBottom: 18,
    backgroundColor: L.card,
    borderRadius: 24, paddingHorizontal: 16, paddingBottom: 18, paddingTop: 44,
    alignItems: 'center', overflow: 'hidden',
    borderWidth: 1, borderColor: L.line,
    shadowColor: '#6C47FF', shadowOpacity: 0.12, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 4,
  },
  // Colourful brand banner behind the photo (purple → pink with bubbles & sparkles)
  profileBand: { position: 'absolute', top: 0, left: 0, right: 0, height: 96, overflow: 'hidden', backgroundColor: t.bg('#6C47FF') },
  avatarWrap: { position: 'relative', marginBottom: 10 },
  avatar: {
    width: 96, height: 96, borderRadius: 48,
    backgroundColor: t.bg('#6C47FF'),
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 4, borderColor: t.line('#fff'), overflow: 'hidden',
    shadowColor: '#3B1E9E', shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 6,
  },
  avatarImg: { width: '100%', height: '100%' },
  avatarText: { fontSize: 32, fontWeight: '800', color: t.fg('#fff') },
  avatarUploadingOverlay: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: t.bg('rgba(0,0,0,0.55)'),
    alignItems: 'center', justifyContent: 'center',
  },
  cameraBtn: {
    position: 'absolute', bottom: 0, right: 0,
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: t.bg('#FFD23F'),
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 3, borderColor: t.line('#fff'), elevation: 7,
  },
  profileName: { fontSize: 20, fontWeight: '800', color: L.ink, textAlign: 'center' },
  profileEmail: { color: L.sub, fontSize: 14, marginTop: 2, textAlign: 'center' },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 10 },
  joinedChip: { backgroundColor: L.purpleSoft, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4 },
  joinedChipText: { color: L.purple, fontSize: 12, fontWeight: '800' },
  profileBtnRow: { flexDirection: 'row', gap: 10, marginTop: 14, alignSelf: 'stretch' },
  profileBtn: { flex: 1, borderRadius: 12, paddingVertical: 11, alignItems: 'center', borderWidth: 1 },
  profileBtnText: { fontSize: 14, fontWeight: '800' },
  viewProfileBtn: { backgroundColor: t.bg('#F4F3FB'), borderColor: L.line },
  viewProfileText: { color: L.ink },
  editProfileBtn: { backgroundColor: L.blue, borderColor: L.blue },
  editProfileText: { color: t.fg('#fff') },

  // Grouped settings list
  group: { paddingHorizontal: 16, marginBottom: 16 },
  groupTitle: { color: L.sub, fontSize: 12, fontWeight: '800', letterSpacing: 0.8, marginBottom: 6, marginLeft: 4 },
  groupCard: {
    backgroundColor: L.card, borderRadius: 16,
    borderWidth: 1, borderColor: L.line, overflow: 'hidden',
  },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  menuItemDivider: { borderTopWidth: 1, borderTopColor: t.line('#EFEDFA') },
  menuIconWrap: {
    width: 38, height: 38, borderRadius: 11,
    alignItems: 'center', justifyContent: 'center',
  },
  menuEmoji: { fontSize: 17 },
  menuLabel: { color: L.ink, fontSize: 15, fontWeight: '700' },
  menuSub: { color: L.sub, fontSize: 12.5, marginTop: 1 },
  menuCount: { backgroundColor: L.amberSoft, borderRadius: 10, minWidth: 24, paddingHorizontal: 8, paddingVertical: 2, alignItems: 'center', marginRight: 6 },
  menuCountText: { color: t.fg('#8A6D00'), fontSize: 13, fontWeight: '800' },
  menuArrow: { color: L.sub, fontSize: 22 },
  themeRow: { flexDirection: 'row', gap: 6, marginTop: 8 },
  themePill: { flex: 1, borderRadius: 12, paddingVertical: 7, alignItems: 'center', borderWidth: 1, borderColor: L.line, backgroundColor: L.card },
  themePillOn: { backgroundColor: L.blue, borderColor: L.blue },
  themePillText: { color: L.ink, fontSize: 12.5, fontWeight: '800' },
  themePillTextOn: { color: '#FFFFFF' },

  // Change Password form
  changePasswordForm: {
    backgroundColor: t.bg('#F8F7FF'),
    padding: 16,
    borderTopWidth: 1, borderTopColor: L.line,
    gap: 12,
  },
  pwInput: {
    backgroundColor: t.bg('#F3F4F8'),
    borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12,
    color: L.ink, fontSize: 15,
    borderWidth: 1, borderColor: L.line,
  },
  pwSubmitBtn: {
    backgroundColor: L.blue,
    borderRadius: 10, paddingVertical: 14,
    alignItems: 'center', justifyContent: 'center',
  },
  pwSubmitText: { color: t.fg('#fff'), fontSize: 15, fontWeight: '700' },

  // Logout
  logoutBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
    marginHorizontal: 16, marginTop: 4,
    backgroundColor: L.pinkSoft,
    borderRadius: 14, padding: 15,
    borderWidth: 1, borderColor: t.line('#F8D3DF'),
  },
  logoutEmoji: { fontSize: 18 },
  logoutText: { color: L.pink, fontSize: 15, fontWeight: '800' },

  // Delete account
  deleteRow: { alignSelf: 'center', marginTop: 14, paddingVertical: 8, paddingHorizontal: 16 },
  deleteText: { color: t.fg('#DC2626'), fontSize: 14, fontWeight: '700' },
});
};
