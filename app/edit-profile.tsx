import { useState, useEffect, type ReactNode } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert, ActivityIndicator, ScrollView, KeyboardAvoidingView, Platform, Switch, Image } from 'react-native';
import { type Theme, useAppTheme, useThemedStyles } from '@/theme';
import { normalizeWhatsAppNumber } from '@/utils/weeklyReport.util';
import { FunBanner } from '@/components/common/FunBanner';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { studentApi } from '@/api';
import { useAuthStore } from '@/store';
import { useProfilePhoto } from '@/hooks/useProfilePhoto';

// Same lavender palette as the Profile tab, so Profile → Edit Profile feels like one place.
const L_BASE = {
  bg: '#F1F0FF', ink: '#151A2E', sub: '#68718A', faint: '#9AA1B5',
  blue: '#6538FF', blueSoft: '#E3DEFF',
  green: '#16A34A', greenSoft: '#E4F8EC',
  amber: '#B45309', amberSoft: '#FFF3DC',
  line: '#E6E3FA', card: '#FFFFFF', field: '#F7F6FD',
  whatsapp: '#25D366',
};

// Same values the website profile saves, so both show the same choice.
const GENDERS: { value: string; label: string }[] = [
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
  { value: 'other', label: 'Other' },
  { value: 'prefer-not-to-say', label: 'Prefer not to say' },
];
const genderLabel = (v: string) => GENDERS.find((g) => g.value === v.trim().toLowerCase())?.label ?? v;

export default function EditProfileScreen() {
  const TH = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const L = TH.adapt(L_BASE);
  const user = useAuthStore((s) => s.user);
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const viewOnly = mode === 'view';
  const { avatarUri, uploading, handleAvatarPress } = useProfilePhoto();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [studentName, setStudentName] = useState('');
  const [studentDob, setStudentDob] = useState('');
  const [studentGrade, setStudentGrade] = useState('');
  const [studentGender, setStudentGender] = useState('');
  const [studentSchool, setStudentSchool] = useState('');
  const [parentName, setParentName] = useState('');
  const [parentEmail, setParentEmail] = useState('');
  const [parentContact, setParentContact] = useState('');
  // Weekly report to the parent on WhatsApp (opt-in). `initialConsent` lets us
  // send the field only when the student changed it.
  const [reportConsent, setReportConsent] = useState(false);
  const [initialConsent, setInitialConsent] = useState(false);
  // The parent verified the SAVED parent email (parent check) → the report also goes there.
  const [savedEmail, setSavedEmail] = useState('');
  const [emailVerified, setEmailVerified] = useState(false);
  // Parent WhatsApp verification (one-time code)
  const [savedContact, setSavedContact] = useState('');
  const [verif, setVerif] = useState<{ verified: boolean; phoneLast4: string | null; testMode: boolean }>({ verified: false, phoneLast4: null, testMode: false });
  const [codeSent, setCodeSent] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [devCode, setDevCode] = useState<string | null>(null);
  const [verifBusy, setVerifBusy] = useState<'send' | 'confirm' | null>(null);

  useEffect(() => {
    loadProfile();
  }, []);

  const loadProfile = async () => {
    try {
      const res = await studentApi.getProfile();
      const s = res.student;
      setName(s.name || '');
      setEmail(s.email || '');
      // Older accounts never saved a separate student name: show the name given at sign-up.
      setStudentName(s.studentName || s.name || '');
      setStudentDob(s.studentDob || '');
      setStudentGrade(s.studentGrade || '');
      setStudentGender(s.studentGender || '');
      setStudentSchool(s.studentSchool || '');
      setParentName(s.parentName || '');
      setParentEmail(s.parentEmail || '');
      setParentContact(s.parentContact || '');
      const ext = s as {
        parentReportConsent?: boolean;
        parentVerification?: { verified: boolean; phoneLast4: string | null; testMode: boolean };
        parentEmailVerified?: boolean; // older backends don't send it → treated as not verified
      };
      const c = !!ext.parentReportConsent;
      setReportConsent(c);
      setInitialConsent(c);
      setSavedContact(s.parentContact || '');
      setSavedEmail(s.parentEmail || '');
      setEmailVerified(!!ext.parentEmailVerified);
      if (ext.parentVerification) setVerif(ext.parentVerification);
    } catch {} finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!name.trim()) {
      Alert.alert('Error', 'Account name is required.');
      return;
    }
    if (parentContact.trim() && !normalizeWhatsAppNumber(parentContact)) {
      Alert.alert('Check the number', 'Enter the parent’s WhatsApp number with 10 digits, for example +91 98765 43210.');
      return;
    }
    setSaving(true);
    try {
      await studentApi.updateProfile({
        name: name.trim(),
        studentName: studentName.trim(),
        studentDob,
        studentGrade,
        studentGender,
        studentSchool: studentSchool.trim(),
        parentName: parentName.trim(),
        parentEmail: parentEmail.trim(),
        parentContact: parentContact.trim(),
        ...(reportConsent !== initialConsent ? { parentReportConsent: reportConsent } : {}),
      } as any);
      Alert.alert('Success ✅', 'Profile updated!', [
        { text: 'OK', onPress: () => router.back() },
      ]);
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to save profile.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator size="large" color={L.blue} />
        </View>
      </SafeAreaView>
    );
  }

  // ── Parent WhatsApp verification ───────────────────────────────────────────
  const typedNumber = normalizeWhatsAppNumber(parentContact);
  const savedNumber = normalizeWhatsAppNumber(savedContact);
  const numberSaved = !!typedNumber && typedNumber === savedNumber; // the server verifies the SAVED number
  const showVerified = verif.verified && numberSaved;
  // Typed email still equals the saved, verified one (editing it asks for a new check).
  const showEmailVerified = emailVerified && parentEmail.trim().toLowerCase() === savedEmail.trim().toLowerCase();
  const canSwitchReport = showVerified || showEmailVerified;

  const sendCode = async () => {
    setVerifBusy('send');
    try {
      const r = await studentApi.sendParentCode();
      setCodeSent(true);
      setCodeInput('');
      setDevCode(r.devCode ?? null);
      Alert.alert('Code sent', r.testMode
        ? 'Test mode: no WhatsApp message was sent. The code is shown on screen.'
        : `We sent a 6-digit code to your parent’s WhatsApp (${r.sentTo}). Ask them to read it out to you.`);
    } catch (e) {
      Alert.alert('Could not send the code', (e as Error)?.message || 'Please try again.');
    } finally {
      setVerifBusy(null);
    }
  };

  const confirmCode = async () => {
    if (!/^\d{6}$/.test(codeInput.trim())) { Alert.alert('Enter the code', 'The code has 6 digits.'); return; }
    setVerifBusy('confirm');
    try {
      await studentApi.confirmParentCode(codeInput.trim());
      setCodeSent(false); setCodeInput(''); setDevCode(null);
      Alert.alert('Verified ✅', 'Your parent’s WhatsApp is verified. Your weekly report will now be sent to them every week.');
      await loadProfile();
    } catch (e) {
      Alert.alert('Code not accepted', (e as Error)?.message || 'Please try again.');
    } finally {
      setVerifBusy(null);
    }
  };

  const initial = (name || user?.name || 'U').charAt(0).toUpperCase();

  /** One labelled field: an input when editing, a read-only value when viewing. */
  const field = ({
    label, value, onChange, placeholder, keyboardType, autoCapitalize, locked, hint, half,
  }: {
    label: string; value: string; onChange?: (v: string) => void; placeholder?: string;
    keyboardType?: 'default' | 'email-address' | 'phone-pad'; autoCapitalize?: 'none' | 'sentences' | 'words';
    locked?: boolean; hint?: string; half?: boolean;
  }) => (
    <View style={[styles.field, half && styles.fieldHalf]}>
      <Text style={styles.label}>{label}{locked ? '  🔒' : ''}</Text>
      {viewOnly || locked ? (
        <Text style={[styles.value, !value && styles.valueEmpty, locked && !viewOnly && styles.valueLocked]} selectable>
          {value || 'Not added'}
        </Text>
      ) : (
        <TextInput
          style={styles.input}
          placeholder={placeholder}
          placeholderTextColor={L.faint}
          value={value}
          onChangeText={onChange}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
        />
      )}
      {!!hint && !viewOnly && <Text style={styles.hint}>{hint}</Text>}
    </View>
  );

  const section = ({ icon, title, sub, children }: { icon: string; title: string; sub: string; children: ReactNode }) => (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <View style={styles.sectionIcon}><Text style={{ fontSize: 17 }}>{icon}</Text></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.sectionTitle}>{title}</Text>
          <Text style={styles.sectionSub}>{sub}</Text>
        </View>
      </View>
      {children}
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={10} style={styles.headerSide} accessibilityLabel="Back">
          <Text style={styles.backBtn}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>
          {viewOnly ? 'View Profile' : 'Edit Profile'}
        </Text>
        <View style={[styles.headerSide, { alignItems: 'flex-end' }]}>
          {viewOnly ? (
            <TouchableOpacity onPress={() => router.replace('/edit-profile')} hitSlop={10}>
              <Text style={styles.editBtn}>Edit</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity onPress={handleSave} disabled={saving} hitSlop={10}>
              <Text style={[styles.saveBtn, saving && { opacity: 0.5 }]}>
                {saving ? '...' : 'Save'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>

          {/* Photo + who this account is */}
          <View style={styles.hero}>
            <View style={styles.heroBand}><FunBanner /></View>
            <TouchableOpacity
              onPress={handleAvatarPress}
              disabled={viewOnly || uploading}
              activeOpacity={0.8}
              accessibilityLabel={avatarUri ? 'Change or remove profile photo' : 'Add profile photo'}
            >
              <View style={styles.avatar}>
                {avatarUri ? (
                  <Image source={{ uri: avatarUri }} style={styles.avatarImg} />
                ) : (
                  <Text style={styles.avatarText}>{initial}</Text>
                )}
                {uploading && (
                  <View style={styles.avatarOverlay}><ActivityIndicator color={TH.fg('#fff')} /></View>
                )}
              </View>
              {!viewOnly && (
                <View style={styles.cameraBadge}><Text style={{ fontSize: 13 }}>📷</Text></View>
              )}
            </TouchableOpacity>
            <Text style={styles.heroName} numberOfLines={1}>{name || '—'}</Text>
            <Text style={styles.heroEmail} numberOfLines={1}>{email}</Text>
            {!viewOnly && (
              <TouchableOpacity onPress={handleAvatarPress} disabled={uploading} hitSlop={8}>
                <Text style={styles.heroLink}>{avatarUri ? 'Change or remove photo' : 'Add a profile photo'}</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Student Information */}
          {section({ icon: '🎓', title: 'Student information', sub: 'Name, class and school', children: (<>
            {field({ label: 'Student Name', value: studentName, onChange: setStudentName, placeholder: "Student's full name", autoCapitalize: 'words' })}
            <View style={styles.row}>
              {field({ half: true, label: 'Date of Birth', value: studentDob, onChange: setStudentDob, placeholder: 'dd-mm-yyyy' })}
              {field({ half: true, label: 'Class', value: studentGrade, onChange: setStudentGrade, placeholder: 'e.g. Class 8' })}
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Gender</Text>
              {viewOnly ? (
                <Text style={[styles.value, !studentGender && styles.valueEmpty]}>{studentGender ? genderLabel(studentGender) : 'Not added'}</Text>
              ) : (
                <View style={styles.chips}>
                  {GENDERS.map((g) => {
                    const on = studentGender.trim().toLowerCase() === g.value;
                    return (
                      <TouchableOpacity key={g.value} style={[styles.chip, on && styles.chipOn]} onPress={() => setStudentGender(g.value)} activeOpacity={0.7}>
                        <Text style={[styles.chipText, on && styles.chipTextOn]}>{g.label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
            </View>
            {field({ label: 'School Name', value: studentSchool, onChange: setStudentSchool, placeholder: 'School/Institution name' })}
          </>) })}

          {/* Parent/Guardian Information */}
          {section({ icon: '👨‍👩‍👧', title: 'Parent / guardian', sub: 'Who we contact about your learning', children: (<>
            {field({ label: 'Parent Name', value: parentName, onChange: setParentName, placeholder: 'Parent full name', autoCapitalize: 'words' })}
            {/* Full width so a long email is never cut off */}
            {field({ label: 'Parent Email', value: parentEmail, onChange: setParentEmail, placeholder: 'parent@email.com', keyboardType: 'email-address', autoCapitalize: 'none' })}
            {field({ label: 'Parent Contact Number', value: parentContact, onChange: setParentContact, placeholder: '+91 9876543210', keyboardType: 'phone-pad' })}

            {/* Weekly report to the parent: by email once the parent email OR WhatsApp is verified,
                and on WhatsApp only for a VERIFIED number. */}
            <View style={styles.consentBox}>
              <Text style={styles.consentTitle}>📊 Weekly report to my parent</Text>
              {canSwitchReport && (
                <>
                  {showEmailVerified && <Text style={styles.okText}>✅ Parent’s email verified</Text>}
                  {showVerified && <Text style={styles.okText}>✅ Parent’s WhatsApp verified (•••• {verif.phoneLast4})</Text>}
                  <View style={styles.consentRow}>
                    <Text style={[styles.hint, { flex: 1, marginTop: 0 }]}>
                      {`Send my progress once a week to my parent’s ${
                        showVerified && showEmailVerified ? 'email and WhatsApp' : showVerified ? 'WhatsApp' : 'email'
                      }. Your parent can stop it any time.`}
                    </Text>
                    <Switch value={reportConsent} onValueChange={setReportConsent} disabled={viewOnly} trackColor={{ true: L.blue }} />
                  </View>
                </>
              )}
              {showVerified ? null : viewOnly ? (
                <Text style={styles.hint}>WhatsApp not verified yet. Open Edit Profile to verify your parent’s WhatsApp number.</Text>
              ) : !typedNumber ? (
                <Text style={styles.hint}>Enter your parent’s WhatsApp number above, save, and then verify it to {canSwitchReport ? 'also get' : 'send them'} your weekly report on WhatsApp.</Text>
              ) : !numberSaved ? (
                <Text style={styles.hint}>Tap Save at the top first. Then come back here to verify this number.</Text>
              ) : (
                <>
                  <Text style={styles.hint}>
                    We will WhatsApp a 6-digit code to your parent. When they read it out and you type it here, the weekly report is also sent on WhatsApp.
                  </Text>
                  {codeSent && (
                    <View style={styles.codeRow}>
                      <TextInput
                        style={[styles.input, styles.codeInput]}
                        placeholder="6-digit code"
                        placeholderTextColor={L.faint}
                        value={codeInput}
                        onChangeText={(t) => setCodeInput(t.replace(/\D/g, '').slice(0, 6))}
                        keyboardType="number-pad"
                        maxLength={6}
                      />
                      <TouchableOpacity style={[styles.verifyBtn, verifBusy === 'confirm' && { opacity: 0.6 }]} onPress={confirmCode} disabled={!!verifBusy}>
                        <Text style={styles.verifyBtnText}>{verifBusy === 'confirm' ? '…' : 'Confirm'}</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                  {!!devCode && <Text style={styles.devText}>Test mode — your code is {devCode}</Text>}
                  <TouchableOpacity style={[styles.verifyBtn, styles.verifyBtnWide, verifBusy === 'send' && { opacity: 0.6 }]} onPress={sendCode} disabled={!!verifBusy}>
                    <Text style={styles.verifyBtnText}>{verifBusy === 'send' ? 'Sending…' : codeSent ? 'Send a new code' : 'Verify parent’s WhatsApp'}</Text>
                  </TouchableOpacity>
                </>
              )}
            </View>
          </>) })}

          {/* Account Settings */}
          {section({ icon: '⚙️', title: 'Account', sub: 'How you appear and sign in', children: (<>
            {field({ label: 'Account Name (Display Name)', value: name, onChange: setName, placeholder: 'Your display name', autoCapitalize: 'words' })}
            {field({ label: 'Account Email', value: email, locked: true, hint: 'Email cannot be changed' })}
          </>) })}

          <View style={{ height: viewOnly ? 24 : 12 }} />
        </ScrollView>

        {/* Sticky action at the bottom (thumb reach) */}
        <View style={styles.footer}>
          {viewOnly ? (
            <TouchableOpacity style={styles.primaryBtn} onPress={() => router.replace('/edit-profile')} activeOpacity={0.85}>
              <Text style={styles.primaryBtnText}>✏️  Edit Profile</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity style={[styles.primaryBtn, saving && { opacity: 0.6 }]} onPress={handleSave} disabled={saving} activeOpacity={0.85}>
              {saving ? <ActivityIndicator color={TH.fg('#fff')} /> : <Text style={styles.primaryBtnText}>Save changes</Text>}
            </TouchableOpacity>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// Light values for module-level helpers; components/styles use the themed copy.
const L = L_BASE;

const makeStyles = (t: Theme) => {
  const L = t.adapt(L_BASE);
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: L.bg },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 12,
    backgroundColor: L.bg, borderBottomWidth: 1, borderBottomColor: L.line,
  },
  headerSide: { width: 56 },
  backBtn: { color: L.blue, fontSize: 22, fontWeight: '700' },
  headerTitle: { color: L.ink, fontSize: 17, fontWeight: '800' },
  saveBtn: { color: L.blue, fontSize: 15, fontWeight: '800' },
  editBtn: { color: L.blue, fontSize: 15, fontWeight: '800' },
  content: { padding: 16 },

  // Photo header
  // Same colourful banner card as the Profile tab
  hero: {
    alignItems: 'center', marginBottom: 18, marginTop: 4, paddingTop: 44, paddingBottom: 18,
    borderRadius: 24, overflow: 'hidden', backgroundColor: t.bg('#FFFFFF'), borderWidth: 1, borderColor: L.line,
  },
  heroBand: { position: 'absolute', top: 0, left: 0, right: 0, height: 96, overflow: 'hidden', backgroundColor: t.bg('#6C47FF') },
  avatar: {
    width: 96, height: 96, borderRadius: 48, backgroundColor: t.bg('#6C47FF'),
    alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
    borderWidth: 4, borderColor: t.line('#fff'),
    shadowColor: L.blue, shadowOpacity: 0.15, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 3,
  },
  avatarImg: { width: '100%', height: '100%' },
  avatarText: { color: t.fg('#fff'), fontSize: 36, fontWeight: '800' },
  avatarOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: t.bg('rgba(0,0,0,0.5)'), alignItems: 'center', justifyContent: 'center' },
  cameraBadge: {
    position: 'absolute', right: 0, bottom: 2, width: 30, height: 30, borderRadius: 15,
    backgroundColor: t.bg('#FFD23F'), borderWidth: 3, borderColor: t.line('#fff'), alignItems: 'center', justifyContent: 'center', elevation: 7,
  },
  heroName: { color: L.ink, fontSize: 19, fontWeight: '800', marginTop: 10 },
  heroEmail: { color: L.sub, fontSize: 14, marginTop: 2 },
  heroLink: { color: L.blue, fontSize: 14, fontWeight: '700', marginTop: 8 },

  // Section cards
  section: {
    backgroundColor: L.card, borderRadius: 18, padding: 16,
    marginBottom: 14, borderWidth: 1, borderColor: L.line,
  },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  sectionIcon: { width: 38, height: 38, borderRadius: 11, backgroundColor: L.blueSoft, alignItems: 'center', justifyContent: 'center' },
  sectionTitle: { color: L.ink, fontSize: 15, fontWeight: '800' },
  sectionSub: { color: L.sub, fontSize: 13, marginTop: 1 },

  // Fields
  field: { marginBottom: 12 },
  fieldHalf: { flex: 1, marginBottom: 0 },
  row: { flexDirection: 'row', gap: 12, marginBottom: 12 },
  label: { color: L.sub, fontSize: 13, fontWeight: '700', marginBottom: 6 },
  input: {
    backgroundColor: L.field, borderWidth: 1, borderColor: L.line,
    borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12,
    color: L.ink, fontSize: 15,
  },
  value: { color: L.ink, fontSize: 15, fontWeight: '600', paddingVertical: 2 },
  valueEmpty: { color: L.faint, fontWeight: '500', fontStyle: 'italic' },
  valueLocked: {
    backgroundColor: t.bg('#F1F1F5'), borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12,
    color: L.sub, fontSize: 15, overflow: 'hidden',
  },
  hint: { color: L.sub, fontSize: 12.5, marginTop: 5, lineHeight: 17 },

  // Gender chips
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: L.line, backgroundColor: L.field },
  chipOn: { backgroundColor: L.blue, borderColor: L.blue },
  chipText: { color: L.ink, fontSize: 14, fontWeight: '600' },
  chipTextOn: { color: t.fg('#fff'), fontWeight: '800' },

  // Weekly report / WhatsApp verification
  consentBox: { marginTop: 4, paddingTop: 14, borderTopWidth: 1, borderTopColor: L.line, gap: 8 },
  consentRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  consentTitle: { color: L.ink, fontSize: 15, fontWeight: '800' },
  okText: { color: L.green, fontSize: 13.5, fontWeight: '700' },
  codeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  codeInput: { flex: 1, letterSpacing: 4, textAlign: 'center', fontSize: 16, fontWeight: '800' },
  verifyBtn: { backgroundColor: L.whatsapp, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12, alignItems: 'center' },
  verifyBtnWide: { alignSelf: 'stretch' },
  verifyBtnText: { color: t.fg('#fff'), fontSize: 14.5, fontWeight: '800' },
  devText: { color: L.amber, fontSize: 13, fontWeight: '700' },

  // Bottom action
  footer: {
    paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12,
    backgroundColor: L.bg, borderTopWidth: 1, borderTopColor: L.line,
  },
  primaryBtn: { backgroundColor: L.blue, borderRadius: 14, paddingVertical: 15, alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { color: t.fg('#fff'), fontSize: 15, fontWeight: '800' },
});
};
