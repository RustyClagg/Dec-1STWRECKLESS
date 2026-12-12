import React from 'react';
import { Linking, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AccessibilityText as Text } from '@/lib/accessibilityMode';
import { RACING_FONT } from '@/lib/appTheme';
import { ageFromDateOfBirth, hasMedicalInfo, MedicalId } from '@/lib/medicalId';

type MedicalIdCardProps = {
  medicalId: MedicalId | null;
  onClose: () => void;
  onEdit?: () => void;
  /** Shown under the header, e.g. "911 dialer opened". */
  statusLine?: string;
};

const INK = '#000000';
const PAPER = '#FFFFFF';
const RED = '#C8102E';

/**
 * Full-screen, high-contrast Medical ID for paramedics. Black on white so it
 * stays readable in direct sunlight and on a cracked screen.
 */
export default function MedicalIdCard({ medicalId, onClose, onEdit, statusLine }: MedicalIdCardProps) {
  const hasInfo = hasMedicalInfo(medicalId);
  const age = medicalId ? ageFromDateOfBirth(medicalId.dateOfBirth) : null;
  const rows: { label: string; value: string; big?: boolean }[] = medicalId
    ? [
        { label: 'Name', value: medicalId.name, big: true },
        {
          label: 'Age / DOB',
          value: [age !== null ? `${age} yrs` : '', medicalId.dateOfBirth.trim()]
            .filter(Boolean)
            .join('  ·  '),
        },
        { label: 'Blood type', value: medicalId.bloodType, big: true },
        { label: 'Allergies', value: medicalId.allergies },
        { label: 'Medications', value: medicalId.medications },
        { label: 'Conditions', value: medicalId.conditions },
        { label: 'Notes', value: medicalId.notes },
      ]
    : [];
  const contactName = medicalId?.emergencyContactName.trim() ?? '';
  const contactPhone = medicalId?.emergencyContactPhone.trim() ?? '';

  return (
    <View style={styles.root} accessibilityViewIsModal>
      <View style={styles.header}>
        <Ionicons name="medical" size={30} color={PAPER} />
        <Text style={styles.headerTitle} accessibilityRole="header">
          MEDICAL ID
        </Text>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Close Medical ID"
          onPress={onClose}
          style={styles.closeButton}
          hitSlop={12}
        >
          <Ionicons name="close" size={30} color={PAPER} />
        </TouchableOpacity>
      </View>
      {!!statusLine && <Text style={styles.statusLine}>{statusLine}</Text>}
      <Text style={styles.forResponders}>FOR PARAMEDICS / FIRST RESPONDERS</Text>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        {hasInfo ? (
          <>
            {rows
              .filter((row) => row.value.trim().length > 0)
              .map((row) => (
                <View key={row.label} style={styles.row}>
                  <Text style={styles.label}>{row.label.toUpperCase()}</Text>
                  <Text style={[styles.value, row.big && styles.valueBig]}>{row.value.trim()}</Text>
                </View>
              ))}
            {(!!contactName || !!contactPhone) && (
              <View style={styles.contactBox}>
                <Text style={styles.contactLabel}>EMERGENCY CONTACT</Text>
                {!!contactName && <Text style={styles.contactName}>{contactName}</Text>}
                {!!contactPhone && (
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`Call emergency contact ${contactName} at ${contactPhone}`}
                    onPress={() => {
                      void Linking.openURL(`tel:${contactPhone.replace(/[^\d+]/g, '')}`).catch(() => {});
                    }}
                    style={styles.contactCall}
                  >
                    <Ionicons name="call" size={24} color={PAPER} />
                    <Text style={styles.contactPhone}>{contactPhone}</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
          </>
        ) : (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>No Medical ID saved yet</Text>
            <Text style={styles.emptyText}>
              Add your blood type, allergies, medications and an emergency contact so paramedics can see them here.
            </Text>
          </View>
        )}

        {onEdit && (
          <TouchableOpacity accessibilityRole="button" onPress={onEdit} style={styles.editButton}>
            <Ionicons name="create-outline" size={20} color={INK} />
            <Text style={styles.editText}>{hasInfo ? 'Edit Medical ID' : 'Set up Medical ID'}</Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: PAPER },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: RED,
  },
  headerTitle: {
    flex: 1,
    color: PAPER,
    fontFamily: RACING_FONT.display,
    fontSize: 38,
    lineHeight: 42,
    letterSpacing: 1,
  },
  closeButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  statusLine: {
    paddingHorizontal: 16,
    paddingTop: 10,
    color: RED,
    fontSize: 16,
    fontWeight: '900',
  },
  forResponders: {
    paddingHorizontal: 16,
    paddingTop: 8,
    color: INK,
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 1,
  },
  scroll: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 40, gap: 4 },
  row: {
    paddingVertical: 10,
    borderBottomWidth: 2,
    borderBottomColor: '#E2E2E2',
  },
  label: { color: '#4A4A4A', fontSize: 13, fontWeight: '900', letterSpacing: 1 },
  value: { color: INK, fontSize: 22, fontWeight: '800', marginTop: 2, lineHeight: 28 },
  valueBig: { fontSize: 30, lineHeight: 36 },
  contactBox: {
    marginTop: 14,
    padding: 14,
    borderWidth: 3,
    borderColor: INK,
    borderRadius: 12,
  },
  contactLabel: { color: '#4A4A4A', fontSize: 13, fontWeight: '900', letterSpacing: 1 },
  contactName: { color: INK, fontSize: 24, fontWeight: '900', marginTop: 4 },
  contactCall: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    minHeight: 56,
    marginTop: 10,
    borderRadius: 10,
    backgroundColor: INK,
  },
  contactPhone: { color: PAPER, fontSize: 24, fontWeight: '900' },
  emptyBox: { paddingVertical: 24, gap: 8 },
  emptyTitle: { color: INK, fontSize: 24, fontWeight: '900' },
  emptyText: { color: '#333333', fontSize: 17, lineHeight: 24 },
  editButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 50,
    marginTop: 20,
    borderWidth: 2,
    borderColor: INK,
    borderRadius: 10,
  },
  editText: { color: INK, fontSize: 17, fontWeight: '900' },
});
