import { useEffect, useRef } from 'react';
import { Tabs, Redirect } from 'expo-router';
import { View, Text, StyleSheet, Animated } from 'react-native';
import { useThemedStyles, useAppTheme, type Theme } from '@/theme';
import { prefersReducedMotion } from '@/components/fun';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuthStore } from '@/store';
import { AppIcon, type AppIconName } from '@/components/common/AppIcon';

// Each tab has its own bright colour (child-friendly, still clean): coloured icon
// when idle, solid colour pill + white icon when selected.
const TAB_COLORS: Record<string, string> = {
  home: '#2F6BFF',
  book: '#F97316',
  codo: '#7A3BFF',
  user: '#EC4899',
};
const LABEL = '#3F4659';

function TabIcon({ icon, label, focused }: { icon: AppIconName; label: string; focused: boolean }) {
  const styles = useThemedStyles(makeStyles);
  const color = TAB_COLORS[icon] ?? '#7A3BFF';
  // Playful bounce when a tab becomes selected (skipped with Reduce motion).
  const scale = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!focused || prefersReducedMotion()) return;
    scale.setValue(0.82);
    Animated.spring(scale, { toValue: 1, friction: 4, tension: 140, useNativeDriver: true }).start();
  }, [focused, scale]);
  return (
    <View style={styles.tabIcon}>
      <Animated.View style={[styles.pill, focused && styles.pillActive, focused && { backgroundColor: color, shadowColor: color }, { transform: [{ scale }] }]}>
        <AppIcon name={icon} size={focused ? 24 : 23} color={focused ? '#FFFFFF' : color} strokeWidth={focused ? 2.3 : 2.1} />
      </Animated.View>
      <Text style={[styles.label, focused && { color, fontWeight: '800' }]} numberOfLines={1}>{label}</Text>
    </View>
  );
}

export default function TabsLayout() {
  const { isAuthenticated, isLoading } = useAuthStore();
  const insets = useSafeAreaInsets();
  const t = useAppTheme();

  if (!isLoading && !isAuthenticated) {
    return <Redirect href="/(auth)/login" />;
  }

  // Dynamic bottom padding based on device safe area (gesture bar)
  const bottomPadding = Math.max(insets.bottom, 8) + 4;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: t.bg('#FFFFFF'),
          // Dark: shadows don't show, so a hairline edge separates the bar from the page.
          borderTopWidth: t.isDark ? 1 : 0,
          borderTopColor: t.colors.border,
          borderTopLeftRadius: 22,
          borderTopRightRadius: 22,
          height: 68 + bottomPadding,
          paddingBottom: bottomPadding,
          paddingTop: 8,
          // Soft lift so the bar stands out from the page
          shadowColor: t.isDark ? '#000000' : '#3B1E9E',
          shadowOpacity: t.isDark ? 0.4 : 0.12,
          shadowRadius: 14,
          shadowOffset: { width: 0, height: -4 },
          elevation: 16,
        },
        tabBarActiveTintColor: '#7A3BFF',
        tabBarInactiveTintColor: t.isDark ? t.colors.muted : LABEL,
        ...(t.isDark ? { sceneStyle: { backgroundColor: t.colors.bg } } : {}),
      }}
    >
      <Tabs.Screen
        name="dashboard"
        options={{
          tabBarIcon: ({ focused }) => <TabIcon icon="home" label="Home" focused={focused} />,
          tabBarLabel: () => null,
        }}
      />
      <Tabs.Screen
        name="courses"
        options={{
          tabBarIcon: ({ focused }) => <TabIcon icon="book" label="Courses" focused={focused} />,
          tabBarLabel: () => null,
        }}
      />
      <Tabs.Screen
        name="ai-mentor"
        options={{
          tabBarIcon: ({ focused }) => <TabIcon icon="codo" label="AI" focused={focused} />,
          tabBarLabel: () => null,
          // While typing to Codo the tab bar steps aside, so the message box sits right above the keyboard.
          tabBarHideOnKeyboard: true,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          tabBarIcon: ({ focused }) => <TabIcon icon="user" label="Profile" focused={focused} />,
          tabBarLabel: () => null,
        }}
      />
    </Tabs>
  );
}

const makeStyles = (t: Theme) => {
  return StyleSheet.create({
  tabIcon: { alignItems: 'center', justifyContent: 'center', paddingTop: 2, width: 78 },
  pill: { width: 58, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  pillActive: { shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 5 },
  // Dark: idle labels in calm lavender-grey so the selected (coloured) tab stands out.
  label: { fontSize: 12.5, marginTop: 4, color: t.isDark ? t.colors.muted : LABEL, fontWeight: '700', textAlign: 'center' },
});
};
