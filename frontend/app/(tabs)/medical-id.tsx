import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  AccessibilityModeButton,
  AccessibilityText as Text,
  AccessibilityTextInput as TextInput,
} from '@/lib/accessibilityMode';
import { RACING_FONT, RACING_THEME } from '@/lib/appTheme';
import {
  ageFromDateOfBirth,
  BLOOD_TYPES,
  EMPTY_MEDICAL_ID,
  getMedicalId,
  hasSeenAndroidEmergencyNote,
  markAndroidEmergencyNoteSeen,
  MedicalId,
  saveMedicalId,
} from '@/lib/medicalId';
import MedicalIdCard from '@/components/MedicalIdCard';

type FieldKey = Exclude<keyof MedicalId, 'updatedAt' | 'bloodType'>;

const FIELDS: {
  key: FieldKey;
  label: string;
  placeholder: string;
  multiline?: boolean;
  keyboardType?: 'default' | 'phone-pad' | 'numbers-and-punctuation';
}[] = [
  { key: 'name', label: 'Full name', placeholder: 'First and last name' },
  { key: 'dateOfBirth', label: 'Date of birth', placeholder: 'MM/DD/YYYY', keyboardType: 'numbers-and-punctuation' },
  { key: 'allergies', label: 'Allergies', placeholder: 'e.g. Penicillin, bee stings — or "None"', multiline: true },
  { key: 'medications', label: 'Medications', placeholder: 'Name and dose', multiline: true },
  { key: 'conditions', label: 'Medical conditions', placeholder: 'e.g. Diabetes, asthma, past concussion', multiline: true },
  { key: 'emergencyContactName', label: 'Emergency contact name', placeholder: 'Who should be called' },
  { key: 'emergencyContactPhone', label: 'Emergency contact phone', placeholder: '(555) 555-5555', keyboardType: 'phone-pad' },
  { key: 'notes', label: 'Notes for paramedics', placeholder: 'e.g. Organ donor, metal plate in left wrist', multiline: true },
];

export default function MedicalIdScreen() {
  const router = useRouter();
  const [medicalId, setMedicalId] = useState<MedicalId>({ ...EMPTY_MEDICAL_ID });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMessage, setSavedMessage] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [showLockScreenNote, setShowLockScreenNote] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;
      setSavedMessage('');
      void Promise.all([getMedicalId(), hasSeenAndroidEmergencyNote()]).then(([value, seenNote]) => {
        if (!isMounted) {
          return;
        }
        setMedicalId(value);
        // iOS has its own Medical ID in the Health app; this note is for Android (and web previews).
        setShowLockScreenNote(Platform.OS !== 'ios' && !seenNote);
        setLoading(false);
      });
      return () => {
        isMounted = false;
      };
    }, [])
  );

  const update = (key: keyof MedicalId, value: string) => {
    setSavedMessage('');
    setMedicalId((current) => ({ ...current, [key]: value }));
  };

  const save = async () => {
    setSaving(true);
    try {
      const next = await saveMedicalId(medicalId);
      setMedicalId(next);
      setSavedMessage('Saved on this phone. It shows after you tap CALL 911.');
    } catch (error) {
      console.error('Could not save Medical ID:', error);
      Alert.alert('Could not save', 'Your Medical ID was not saved. Please try again.');
      setSavedMessage('Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const dismissNote = () => {
    setShowLockScreenNote(false);
    void markAndroidEmergencyNoteSeen();
  };

  const age = ageFromDateOfBirth(medicalId.dateOfBirth);

  if (loading) {
    return (
      <SafeAreaView style={[styles.container, styles.center]}>
        <ActivityIndicator color={RACING_THEME.primary} size="large" />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => (router.canGoBack() ? router.back() : router.navigate('/profile'))}
          style={styles.iconButton}
        >
          <Ionicons name="arrow-back" size={24} color={RACING_THEME.text} />
        </TouchableOpacity>
        <Text style={styles.title}>MEDICAL ID</Text>
        <AccessibilityModeButton />
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.intro}>
            Shown full-screen to paramedics after you tap CALL 911 on the Crash screen. Stored only on this phone.
          </Text>

          {showLockScreenNote && (
            <View style={styles.noteCard} accessibilityRole="summary">
              <Ionicons name="phone-portrait-outline" size={22} color={RACING_THEME.accent} />
              <View style={styles.noteCopy}>
                <Text style={styles.noteTitle}>Also add it to your lock screen</Text>
                <Text style={styles.noteText}>
                  Responders can’t open this app if your phone is locked. Android has its own Emergency information
                  that shows on the lock screen: Settings › Safety & emergency › Medical information (on Samsung:
                  Settings › Safety and emergency › Medical info).
                </Text>
                <TouchableOpacity accessibilityRole="button" onPress={dismissNote} style={styles.noteButton}>
                  <Text style={styles.noteButtonText}>Got it</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {FIELDS.slice(0, 2).map((field) => (
            <Field key={field.key} field={field} value={medicalId[field.key]} onChange={update} />
          ))}
          {age !== null && <Text style={styles.ageHint}>Age {age}</Text>}

          <Text style={styles.label}>Blood type</Text>
          <View style={styles.chips}>
            {BLOOD_TYPES.map((type) => {
              const selected = medicalId.bloodType === type;
              return (
                <TouchableOpacity
                  key={type}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  onPress={() => update('bloodType', selected ? '' : type)}
                  style={[styles.chip, selected && styles.chipSelected]}
                >
                  <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{type}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {FIELDS.slice(2).map((field) => (
            <Field key={field.key} field={field} value={medicalId[field.key]} onChange={update} />
          ))}

          {!!savedMessage && <Text style={styles.savedMessage}>{savedMessage}</Text>}

          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => void save()}
            disabled={saving}
            style={styles.saveButton}
          >
            {saving ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="save" size={20} color="#FFFFFF" />
                <Text style={styles.saveText}>SAVE MEDICAL ID</Text>
              </>
            )}
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" onPress={() => setShowPreview(true)} style={styles.previewButton}>
            <Ionicons name="eye" size={18} color={RACING_THEME.text} />
            <Text style={styles.previewText}>Preview what paramedics see</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal visible={showPreview} animationType="slide" onRequestClose={() => setShowPreview(false)}>
        <SafeAreaView style={styles.previewRoot}>
          <MedicalIdCard medicalId={medicalId} onClose={() => setShowPreview(false)} />
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

function Field({
  field,
  value,
  onChange,
}: {
  field: (typeof FIELDS)[number];
  value: string;
  onChange: (key: keyof MedicalId, value: string) => void;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{field.label}</Text>
      <TextInput
        accessibilityLabel={field.label}
        value={value}
        onChangeText={(text) => onChange(field.key, text)}
        placeholder={field.placeholder}
        placeholderTextColor={RACING_THEME.textMuted}
        keyboardType={field.keyboardType ?? 'default'}
        multiline={field.multiline}
        style={[styles.input, field.multiline && styles.inputMultiline]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1, backgroundColor: RACING_THEME.background },
  center: { alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, minHeight: 52 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: {
    flex: 1,
    color: RACING_THEME.text,
    fontFamily: RACING_FONT.display,
    fontSize: 30,
    lineHeight: 34,
  },
  content: { paddingHorizontal: 16, paddingBottom: 40 },
  intro: { color: RACING_THEME.textSecondary, fontSize: 14, lineHeight: 20, marginBottom: 12 },
  noteCard: {
    flexDirection: 'row',
    gap: 10,
    padding: 12,
    marginBottom: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: RACING_THEME.accentBorder,
    backgroundColor: RACING_THEME.accentSoft,
  },
  noteCopy: { flex: 1 },
  noteTitle: { color: RACING_THEME.text, fontSize: 15, fontWeight: '900' },
  noteText: { color: RACING_THEME.textSecondary, fontSize: 13, lineHeight: 19, marginTop: 4 },
  noteButton: {
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: RACING_THEME.primary,
  },
  noteButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  field: { marginBottom: 12 },
  label: { color: RACING_THEME.text, fontSize: 14, fontWeight: '800', marginBottom: 6 },
  input: {
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: RACING_THEME.border,
    backgroundColor: RACING_THEME.surface,
    color: RACING_THEME.text,
    fontSize: 16,
  },
  inputMultiline: { minHeight: 72, textAlignVertical: 'top' },
  ageHint: { color: RACING_THEME.textMuted, fontSize: 13, marginTop: -6, marginBottom: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  chip: {
    minWidth: 58,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: RACING_THEME.border,
    backgroundColor: RACING_THEME.surface,
  },
  chipSelected: { borderColor: '#FFFFFF', backgroundColor: RACING_THEME.primary },
  chipText: { color: RACING_THEME.text, fontSize: 15, fontWeight: '800' },
  chipTextSelected: { color: '#FFFFFF' },
  savedMessage: { color: RACING_THEME.positive, fontSize: 14, fontWeight: '800', marginBottom: 8 },
  saveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 56,
    marginTop: 6,
    borderRadius: 12,
    backgroundColor: RACING_THEME.primary,
  },
  saveText: { color: '#FFFFFF', fontFamily: RACING_FONT.display, fontSize: 26, lineHeight: 30 },
  previewButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 48,
    marginTop: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: RACING_THEME.border,
  },
  previewText: { color: RACING_THEME.text, fontSize: 15, fontWeight: '800' },
  previewRoot: { flex: 1, backgroundColor: '#C8102E' },
});
