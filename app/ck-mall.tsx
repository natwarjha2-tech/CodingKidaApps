import { useState, useRef } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, ActivityIndicator, Alert, TextInput, type ScrollViewInstance } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/api';
import { coinCard } from '@/utils/activityCard.util';
import { ActivityCard, activityWhen } from '@/components/common/ActivityCard';
import type { CoinTransaction } from '@/types';
import { LightColors as Colors, type Theme, useAppTheme, useThemedStyles } from '@/theme';

type CoinTx = CoinTransaction;

/** Offer types the app lets a student redeem. Empty on purpose until the server grants them (see the filter below). */
const REDEEMABLE_OFFER_TYPES: readonly string[] = [];

export default function CKMallScreen() {
  const TH = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const Colors = TH.colors;
  const queryClient = useQueryClient();
  const [couponCode, setCouponCode] = useState('');
  const [couponMsg, setCouponMsg] = useState<{ text: string; success: boolean } | null>(null);
  const [applying, setApplying] = useState(false);
  const [redeemingId, setRedeemingId] = useState<string | null>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const [historyY, setHistoryY] = useState(0);

  // Fetch mall data (balance + offers)
  const { data, isLoading } = useQuery({
    queryKey: ['mall'],
    queryFn: async () => {
      const res = await apiClient.get<{ success: boolean; balance: number; offers: any[] }>('/api/mall');
      return res.data;
    },
    staleTime: 1000 * 60 * 2,
  });

  const balance = data?.balance ?? 0;
  // Only offers the server really delivers are shown. Discount offers need a purchase (the app
  // sells nothing), and "free_access", "reward" and "session" only take coins today: nothing grants
  // the course, frame or session yet. Add an offer's `type` to REDEEMABLE_OFFER_TYPES when it works.
  const offers = (data?.offers ?? []).filter((o: any) => REDEEMABLE_OFFER_TYPES.includes(o.type));

  // Redemption history — coin transactions (earned/spent). Mirrors desktop.
  const { data: coinsData } = useQuery({
    queryKey: ['coins'],
    queryFn: async () => {
      const res = await apiClient.get<{ success: boolean; transactions: CoinTx[] }>('/api/coins');
      return res.data;
    },
    staleTime: 1000 * 60 * 2,
  });
  // Redemption history = only coins SPENT (redeemed on offers/discounts).
  // Earned coins (quiz rewards etc.) belong in "My Coins", not here.
  const transactions: CoinTx[] = (coinsData?.transactions ?? []).filter((t) => t.type === 'SPENT');

  // Apply a friend's referral code → the student earns coins. The server also accepts
  // discount coupons on the same call; the app never talks about discounts or checkout,
  // so a coupon is simply reported as "code accepted".
  const handleApplyCoupon = async () => {
    const code = couponCode.trim();
    if (!code) { setCouponMsg({ text: 'Please enter a referral code', success: false }); return; }
    setApplying(true);
    setCouponMsg(null);
    try {
      const res = await apiClient.post<{
        success: boolean; message: string;
        coupon?: { discount: number };
        referral?: { coinsAwarded: number };
      }>('/api/mall/redeem', { couponCode: code });

      if (res.data?.success) {
        if (res.data.coupon) {
          setCouponMsg({ text: '✅ Code accepted.', success: true });
        } else {
          // Referral code applied → coins awarded to this user.
          setCouponMsg({ text: `✅ ${res.data.message}`, success: true });
          queryClient.invalidateQueries({ queryKey: ['coins'] });
          queryClient.invalidateQueries({ queryKey: ['referral'] });
        }
        queryClient.invalidateQueries({ queryKey: ['mall'] });
        setCouponCode('');
      } else {
        setCouponMsg({ text: `❌ ${res.data?.message || 'Invalid referral code'}`, success: false });
      }
    } catch (err: any) {
      setCouponMsg({ text: `❌ ${err?.response?.data?.message || 'Failed to apply'}`, success: false });
    } finally {
      setApplying(false);
    }
  };

  // Redeem offer with coins
  const handleRedeemOffer = async (offer: any) => {
    Alert.alert('Redeem Offer', `Redeem ${offer.coinsRequired} coins for "${offer.title}"?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Redeem', onPress: async () => {
        setRedeemingId(offer.id);
        try {
          const res = await apiClient.post<{ success: boolean; message: string; newBalance: number }>('/api/mall/redeem', { offerId: offer.id });
          if (res.data?.success) {
            Alert.alert('🎉 Success', `${res.data.message}\nNew balance: ${res.data.newBalance} coins`);
            queryClient.invalidateQueries({ queryKey: ['mall'] });
            queryClient.invalidateQueries({ queryKey: ['coins'] });
          } else {
            Alert.alert('Error', res.data?.message || 'Could not redeem.');
          }
        } catch (err: any) {
          Alert.alert('Error', err?.response?.data?.message || 'Failed to redeem.');
        } finally {
          setRedeemingId(null);
        }
      }},
    ]);
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.backBtn}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>🛍️ CK Mall</Text>
        <View style={{ width: 50 }} />
      </View>

      <ScrollView ref={scrollRef} showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        {isLoading ? (
          <View style={styles.loadingState}>
            <ActivityIndicator color={Colors.primary} size="large" />
            <Text style={styles.loadingText}>Loading mall...</Text>
          </View>
        ) : (
          <>
            {/* Coin Balance */}
            <View style={styles.balanceCard}>
              <Text style={styles.balanceValue}>🪙 {balance}</Text>
              <Text style={styles.balanceLabel}>Your Coin Balance</Text>
              <TouchableOpacity
                style={styles.historyBtn}
                onPress={() => scrollRef.current?.scrollTo({ y: historyY, animated: true })}
                activeOpacity={0.8}
                accessibilityLabel="View redemption history"
              >
                <Text style={styles.historyBtnText}>🕘 View History</Text>
              </TouchableOpacity>
            </View>

            {/* Coupon / Referral Code Section (mirrors desktop) */}
            <View style={styles.couponCard}>
              <Text style={styles.couponTitle}>🤝 Have a friend's referral code?</Text>
              <Text style={styles.couponSub}>Enter your friend's referral code to earn 50 coins.</Text>
              <View style={styles.couponRow}>
                <TextInput
                  style={styles.couponInput}
                  placeholder="Referral code"
                  placeholderTextColor={Colors.muted}
                  value={couponCode}
                  onChangeText={setCouponCode}
                  autoCapitalize="characters"
                  numberOfLines={1}
                />
                <TouchableOpacity style={styles.couponBtn} onPress={handleApplyCoupon} disabled={applying}>
                  {applying ? (
                    <ActivityIndicator color={TH.fg('#fff')} size="small" />
                  ) : (
                    <Text style={styles.couponBtnText}>Apply</Text>
                  )}
                </TouchableOpacity>
              </View>
              {couponMsg && (
                <Text style={[styles.couponMsg, { color: couponMsg.success ? Colors.success : Colors.danger }]}>
                  {couponMsg.text}
                </Text>
              )}
            </View>

            {/* Redeem with Coins */}
            <Text style={styles.sectionTitle}>🎁 Redeem with Coins</Text>
            {offers.length === 0 ? (
              <View style={styles.emptyState}>
                <Text style={styles.emptyEmoji}>🏪</Text>
                <Text style={styles.emptyText}>No offers available yet. Check back soon!</Text>
              </View>
            ) : (
              <View style={styles.offersGrid}>
                {offers.map((offer: any) => (
                  <View key={offer.id} style={[styles.offerCard, !offer.available && { opacity: 0.5 }]}>
                    <Text style={styles.offerIcon}>{offer.icon || '🎁'}</Text>
                    <Text style={styles.offerTitle}>{offer.title}</Text>
                    <Text style={styles.offerDesc}>{offer.description}</Text>
                    <TouchableOpacity
                      style={[styles.redeemBtn, !offer.available && styles.redeemBtnDisabled]}
                      onPress={() => handleRedeemOffer(offer)}
                      disabled={!offer.available || redeemingId === offer.id}
                    >
                      {redeemingId === offer.id ? (
                        <ActivityIndicator color={TH.fg('#000')} size="small" />
                      ) : (
                        <Text style={[styles.redeemBtnText, !offer.available && styles.redeemBtnTextDisabled]}>
                          🪙 {offer.coinsRequired} Coins
                        </Text>
                      )}
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            )}

            {/* Redemption / Discount history (mirrors desktop CK Mall) */}
            <View onLayout={(e) => setHistoryY(e.nativeEvent.layout.y)}>
              <Text style={styles.sectionTitle}>📜 Redemption History</Text>
              <Text style={styles.historySub}>Your redeemed rewards and coin activity.</Text>

              {transactions.length === 0 ? (
                <View style={styles.historyEmpty}>
                  <Text style={styles.historyEmptyText}>No redemptions yet.</Text>
                </View>
              ) : (
                <View style={styles.historyList}>
                  {/* Coin transactions — most recent first */}
                  {transactions.map((tx, i) => (
                    <ActivityCard key={tx.id ?? i} card={coinCard(tx)} when={activityWhen(tx.createdAt)} />
                  ))}
                </View>
              )}
            </View>
          </>
        )}
        <View style={{ height: 32 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (t: Theme) => {
  const Colors = t.colors;
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: t.bg('#FFFFFF'),
  },
  backBtn: { color: t.fg('#1E2233'), fontSize: 24, fontWeight: '600', paddingRight: 12, minWidth: 32 },
  headerTitle: { color: t.fg('#1E2233'), fontSize: 18, fontWeight: '800' },
  content: { padding: 16 },
  loadingState: { alignItems: 'center', padding: 60, gap: 12 },
  loadingText: { color: Colors.muted, fontSize: 15 },
  emptyState: { alignItems: 'center', padding: 40 },
  emptyEmoji: { fontSize: 40, marginBottom: 12 },
  emptyText: { color: Colors.muted, fontSize: 14, textAlign: 'center' },

  // Balance
  balanceCard: {
    backgroundColor: t.bg('rgba(245,158,11,0.08)'), borderRadius: 16, padding: 24,
    alignItems: 'center', marginBottom: 16,
    borderWidth: 1, borderColor: t.line('rgba(245,158,11,0.2)'),
  },
  balanceValue: { fontSize: 28, fontWeight: '800', color: Colors.coin, marginBottom: 4 },
  balanceLabel: { color: Colors.muted, fontSize: 14 },
  historyBtn: {
    marginTop: 14, backgroundColor: t.bg('rgba(245,158,11,0.15)'),
    borderWidth: 1, borderColor: t.line('rgba(245,158,11,0.35)'),
    borderRadius: 20, paddingHorizontal: 18, paddingVertical: 8,
  },
  historyBtnText: { color: Colors.coin, fontSize: 14, fontWeight: '700' },

  // Redemption history
  historySub: { color: Colors.muted, fontSize: 13, marginTop: 4, marginBottom: 14 },
  historyEmpty: {
    backgroundColor: t.bg('rgba(15,23,42,0.024)'), borderWidth: 1, borderColor: t.line('rgba(15,23,42,0.096)'),
    borderStyle: 'dashed', borderRadius: 14, padding: 22, alignItems: 'center',
  },
  historyEmptyText: { color: Colors.muted, fontSize: 14, textAlign: 'center' },
  historyList: { gap: 4 },
  historyBadge: {
    backgroundColor: t.bg('rgba(34,197,94,0.15)'), borderWidth: 1, borderColor: t.line('rgba(34,197,94,0.35)'),
    borderRadius: 20, paddingHorizontal: 12, paddingVertical: 4,
  },
  historyBadgeText: { color: Colors.success, fontSize: 13, fontWeight: '800' },

  // Coupon
  couponCard: {
    backgroundColor: Colors.card2, borderRadius: 16, padding: 18,
    marginBottom: 20, borderWidth: 1, borderColor: Colors.border,
  },
  couponTitle: { color: t.fg('#1E2233'), fontSize: 15, fontWeight: '700', marginBottom: 4 },
  couponSub: { color: Colors.muted, fontSize: 12.5, marginBottom: 12, lineHeight: 17 },
  couponRow: { flexDirection: 'row', gap: 8, alignItems: 'stretch' },
  couponInput: {
    flex: 1, minWidth: 0, backgroundColor: t.bg('rgba(15,23,42,0.048)'),
    borderWidth: 1, borderColor: t.line('rgba(15,23,42,0.12)'), borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 12, color: t.fg('#1E2233'), fontSize: 14,
    textTransform: 'uppercase',
  },
  couponBtn: {
    backgroundColor: Colors.primary, borderRadius: 10,
    paddingHorizontal: 16, justifyContent: 'center', alignItems: 'center',
  },
  couponBtnText: { color: t.fg('#fff'), fontSize: 15, fontWeight: '700' },
  couponMsg: { marginTop: 8, fontSize: 13, fontWeight: '600' },

  // Offers
  sectionTitle: { color: t.fg('#1E2233'), fontSize: 15, fontWeight: '700', marginBottom: 14 },
  offersGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  offerCard: {
    width: '47%', backgroundColor: Colors.card2, borderRadius: 16, padding: 16,
    borderWidth: 1, borderColor: Colors.border,
  },
  offerIcon: { fontSize: 28, marginBottom: 8 },
  offerTitle: { color: t.fg('#1E2233'), fontSize: 14, fontWeight: '700', marginBottom: 4 },
  offerDesc: { color: Colors.muted, fontSize: 12, marginBottom: 12, lineHeight: 17 },
  redeemBtn: {
    backgroundColor: t.bg('#f59e0b'),
    borderRadius: 8, paddingVertical: 10, alignItems: 'center',
  },
  redeemBtnDisabled: { backgroundColor: t.bg('rgba(15,23,42,0.096)') },
  redeemBtnText: { color: t.fg('#000'), fontSize: 13, fontWeight: '700' },
  redeemBtnTextDisabled: { color: Colors.muted },
});
};
