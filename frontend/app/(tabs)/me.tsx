import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  AccessibilityModeButton,
  AccessibilityText as Text,
  ColorSchemePicker,
  useColorScheme,
} from '@/lib/accessibilityMode';
import { useBeginnerGuide } from '@/lib/BeginnerGuideContext';
import { ageFromDateOfBirth, getMedicalId, hasMedicalInfo, type MedicalId } from '@/lib/medicalId';
import { useSOS } from '@/lib/SOSContext';
import { MIN_TAP, RADIUS, V2 } from '@/lib/v2Theme';
import V2Header from '@/components/v2/V2Header';

type Href = '/medical-id' | '/profile' | '/ride-better' | '/saved' | '/map' | '/settings';

const ROWS: { icon: keyof typeof Ionicons.glyphMap; title: string; sub: string; href: Href }[] = [
  { icon: 'bicycle', title: 'Rider & bike', sub: 'Your bike, weight and jump log', href: '/profile' },
  { icon: 'shield-checkmark', title: 'Safety', sub: '10 Golden Rules, Prove it, gear check, skills', href: '/ride-better' },
  { icon: 'bookmark', title: 'Saved spots', sub: 'Saved estimates with location', href: '/saved' },
  { icon: 'map', title: 'Explore', sub: 'Rider-shared spots and track intel', href: '/map' },
  { icon: 'settings', title: 'Settings', sub: 'Units, rider alerts, app preferences', href: '/settings' },
];

/** Me tab: Medical ID up top, then everything that used to live in More. */
export default function MeScreen() {
  const router = useRouter();
  const { startBeginnerGuide } = useBeginnerGuide();
  const { openSOS } = useSOS();
  const scheme = useColorScheme();
  const [medicalId, setMedicalId] = useState<MedicalId | null>(null);

  useFocusEffect(
    useCallback(() => {
      let mounted = true;
      void getMedicalId().then((value) => {
        if (mounted) setMedicalId(value);
      });
      return () => {
        mounted = false;
      };
    }, [])
  );

  const hasInfo = hasMedicalInfo(medicalId);
  const age = medicalId ? ageFromDateOfBirth(medicalId.dateOfBirth) : null;
  const facts = medicalId
    ? [
        medicalId.bloodType ? `Blood ${medicalId.bloodType}` : '',
        medicalId.allergies.trim() ? `Allergies: ${medicalId.allergies.trim()}` : '',
        medicalId.emergencyContactName.trim()
          ? `ICE: ${medicalId.emergencyContactName.trim()}${medicalId.emergencyContactPhone.trim() ? ` ${medicalId.emergencyContactPhone.trim()}` : ''}`
          : '',
      ].filter(Boolean)
    : [];

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <StatusBar style="light" />
      <V2Header right={<AccessibilityModeButton />} />
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.hero}>Me</Text>

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={hasInfo ? 'Medical ID. Open or edit.' : 'Set up Medical ID'}
          onPress={() => router.navigate('/medical-id')}
          style={[styles.medical, !hasInfo && styles.medicalEmpty]}
          testID="me-medical-id"
        >
          <View style={styles.medicalHead}>
            <Ionicons name="medical" size={24} color={V2.white} />
            <Text style={styles.medicalKicker}>MEDICAL ID</Text>
          </View>
          {hasInfo && medicalId ? (
            <>
              <Text style={styles.medicalName} numberOfLines={1}>
                {medicalId.name.trim() || 'No name yet'}
                {age !== null ? `, ${age}` : ''}
              </Text>
              {facts.map((fact) => (
                <Text key={fact} style={styles.medicalFact} numberOfLines={2}>
                  {fact}
                </Text>
              ))}
              <Text style={styles.medicalHint}>Shown to paramedics after CALL 911 · stays on this phone</Text>
            </>
          ) : (
            <>
              <Text style={styles.medicalName}>Set it up — 1 minute</Text>
              <Text style={styles.medicalFact}>Blood type, allergies and who to call, ready for paramedics.</Text>
            </>
          )}
        </TouchableOpacity>

        <View style={styles.schemeCard} testID="me-color-scheme">
          <View style={styles.schemeHead}>
            <Ionicons name="color-palette" size={22} color={scheme.accentInk} />
            <Text style={styles.schemeKicker}>COLOR SCHEME</Text>
            <Text style={[styles.schemeName, { color: scheme.accentInk }]} numberOfLines={1}>
              {scheme.name}
            </Text>
          </View>
          <ColorSchemePicker />
          <Text style={styles.rowSub}>SOS, crash and Pocket Mode colors never change.</Text>
        </View>

        {ROWS.map((row) => (
          <TouchableOpacity
            key={row.href}
            accessibilityRole="button"
            accessibilityLabel={row.title}
            accessibilityHint={row.sub}
            onPress={() => router.navigate(row.href)}
            style={styles.row}
          >
            <Ionicons name={row.icon} size={26} color={V2.white} />
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{row.title}</Text>
              <Text style={styles.rowSub}>{row.sub}</Text>
            </View>
            <Ionicons name="chevron-forward" size={22} color={V2.dim} />
          </TouchableOpacity>
        ))}

        <TouchableOpacity accessibilityRole="button" onPress={startBeginnerGuide} style={styles.row}>
          <Ionicons name="help-buoy" size={26} color={V2.white} />
          <View style={styles.rowCopy}>
            <Text style={styles.rowTitle}>Replay the quick guide</Text>
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityHint="Shows the screen you see after a hard crash. Nothing is sent unless you press a button."
          onPress={() => openSOS({ reason: 'impact', detail: 'Test — nothing is sent unless you press a button' })}
          style={styles.row}
          testID="me-test-crash"
        >
          <Ionicons name="pulse" size={26} color={V2.alert} />
          <View style={styles.rowCopy}>
            <Text style={styles.rowTitle}>Test the crash screen</Text>
            <Text style={styles.rowSub}>{'See the 12-second countdown. Tap “I’m OK” to stop it.'}</Text>
          </View>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: V2.bg },
  body: { paddingHorizontal: 18, paddingBottom: 28, gap: 12 },
  hero: { color: V2.white, fontSize: 40, fontWeight: '900', marginBottom: 4 },
  schemeCard: { borderRadius: RADIUS.card, backgroundColor: V2.surface, padding: 16, gap: 12 },
  schemeHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  schemeKicker: { color: V2.dim, fontSize: 13, fontWeight: '900', letterSpacing: 1.2 },
  schemeName: { marginLeft: 'auto', fontSize: 16, fontWeight: '900', flexShrink: 1 },
  medical: { borderRadius: RADIUS.card, backgroundColor: '#5A0A0A', padding: 18, gap: 4, borderWidth: 2, borderColor: V2.red },
  medicalEmpty: { backgroundColor: V2.surface },
  medicalHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  medicalKicker: { color: V2.white, fontSize: 14, fontWeight: '900', letterSpacing: 1.2 },
  medicalName: { color: V2.white, fontSize: 24, fontWeight: '900' },
  medicalFact: { color: V2.white, fontSize: 16, fontWeight: '600' },
  medicalHint: { color: '#F3B5B5', fontSize: 13, fontWeight: '600', marginTop: 6 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: MIN_TAP + 16,
    paddingHorizontal: 18,
    borderRadius: RADIUS.card,
    backgroundColor: V2.surface,
  },
  rowCopy: { flex: 1 },
  rowTitle: { color: V2.white, fontSize: 18, fontWeight: '900' },
  rowSub: { color: V2.muted, fontSize: 14, fontWeight: '500', marginTop: 2 },
});
