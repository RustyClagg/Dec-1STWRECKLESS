import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AccessibilityText as Text } from '@/lib/accessibilityMode';
import { RACING_FONT, RACING_THEME } from '@/lib/appTheme';

const AMBER = '#FFB81C';
const SOS_RED = '#E10600';

type GuideStep = {
  key: string;
  kicker: string;
  title: string;
  body: string;
  art: () => React.ReactElement;
};

/* -------------------- Illustrations (pure views, no image assets) -------------------- */

function ScanArt() {
  return (
    <View style={art.scanRing}>
      <View style={art.scanCircle}>
        <Ionicons name="scan" size={86} color="#FFFFFF" />
        <Text style={art.scanLabel}>SCAN JUMP</Text>
      </View>
    </View>
  );
}

function PocketArt() {
  return (
    <View style={art.pocketWrap}>
      <View style={art.pocketIcon}>
        <Ionicons name="headset" size={84} color="#FFFFFF" />
      </View>
      <View style={art.cueRow}>
        <Text style={[art.cueChip, { backgroundColor: AMBER, color: '#000000' }]}>FASTER</Text>
        <Text style={[art.cueChip, { backgroundColor: '#3DDC84', color: '#000000' }]}>HOLD IT</Text>
        <Text style={[art.cueChip, { backgroundColor: '#FF3B3B', color: '#FFFFFF' }]}>SLOWER</Text>
      </View>
    </View>
  );
}

function SosArt() {
  return (
    <View style={art.sosWrap}>
      <View style={[art.sosTile, { backgroundColor: SOS_RED, borderColor: '#FFFFFF' }]}>
        <Ionicons name="call" size={40} color="#FFFFFF" />
        <Text style={[art.sosTileText, { color: '#FFFFFF' }]}>CALL 911</Text>
        <Text style={[art.sosTileSub, { color: '#FFFFFF' }]}>+ Medical ID</Text>
      </View>
      <View style={[art.sosTile, { backgroundColor: AMBER, borderColor: '#000000', borderStyle: 'dashed' }]}>
        <Ionicons name="megaphone" size={38} color="#000000" />
        <Text style={[art.sosTileText, { color: '#000000' }]}>ALERT RIDERS</Text>
        <Text style={[art.sosTileSub, { color: '#000000' }]}>within 5 miles</Text>
      </View>
    </View>
  );
}

function SetupArt() {
  return (
    <View style={art.setupWrap}>
      <View style={[art.setupBadge, { backgroundColor: '#FFFFFF' }]}>
        <Ionicons name="medical" size={64} color="#C8102E" />
      </View>
      <Ionicons name="add" size={36} color={RACING_THEME.textSecondary} />
      <View style={[art.setupBadge, { backgroundColor: RACING_THEME.primary }]}>
        <Ionicons name="bicycle" size={64} color="#FFFFFF" />
      </View>
    </View>
  );
}

const STEPS: GuideStep[] = [
  {
    key: 'scan',
    kicker: 'STEP 1',
    title: 'SCAN THE JUMP',
    body: 'Pull up, tap SCAN JUMP, and get one ballpark speed in seconds.',
    art: ScanArt,
  },
  {
    key: 'pocket',
    kicker: 'STEP 2',
    title: 'POCKET IT',
    body: 'Start Pocket Mode, drop the phone in your pocket, and listen for faster, hold it, or slower.',
    art: PocketArt,
  },
  {
    key: 'sos',
    kicker: 'STEP 3',
    title: 'CRASHED? SOS',
    body: 'Red calls 911 and shows your Medical ID. Yellow alerts riders within 5 miles.',
    art: SosArt,
  },
  {
    key: 'setup',
    kicker: 'STEP 4',
    title: 'SET UP ONCE',
    body: 'Add your Medical ID and bike now so they are ready when it counts.',
    art: SetupArt,
  },
];

export const BEGINNER_GUIDE_STEP_COUNT = STEPS.length;

type BeginnerGuideProps = {
  /** Called when the rider skips or finishes. `setUpMedicalId` is true for the final CTA. */
  onFinish: (options: { setUpMedicalId: boolean }) => void;
  storageError?: boolean;
};

export default function BeginnerGuide({ onFinish, storageError }: BeginnerGuideProps) {
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(0);
  const step = STEPS[index];
  const isLast = index === STEPS.length - 1;
  const Art = step.art;

  return (
    <View
      style={[styles.root, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 16 }]}
      accessibilityViewIsModal
      testID="beginner-guide"
    >
      <View style={styles.topRow}>
        <Text style={styles.brand}>QUICK GUIDE</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Skip guide"
          onPress={() => onFinish({ setUpMedicalId: false })}
          style={({ pressed }) => [styles.skipButton, pressed && styles.pressed]}
          hitSlop={8}
        >
          <Text style={styles.skipText}>Skip</Text>
          <Ionicons name="close" size={18} color={RACING_THEME.text} />
        </Pressable>
      </View>

      <View style={styles.artArea}>
        <Art />
      </View>

      <View style={styles.copy}>
        <Text style={styles.kicker}>{step.kicker} OF {STEPS.length}</Text>
        <Text style={styles.title} accessibilityRole="header">
          {step.title}
        </Text>
        <Text style={styles.body}>{step.body}</Text>
      </View>

      <View style={styles.dots} accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: STEPS.length, now: index + 1 }}>
        {STEPS.map((item, dotIndex) => (
          <View key={item.key} style={[styles.dot, dotIndex === index && styles.dotActive]} />
        ))}
      </View>

      {storageError && (
        <Text style={styles.error}>Could not save that you finished the guide. It may show again next time.</Text>
      )}

      {isLast ? (
        <View style={styles.finalActions}>
          <Pressable
            accessibilityRole="button"
            onPress={() => onFinish({ setUpMedicalId: true })}
            style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
            testID="guide-setup-medical-id"
          >
            <Ionicons name="medical" size={24} color="#FFFFFF" />
            <Text style={styles.primaryText}>SET UP MEDICAL ID</Text>
          </Pressable>
          <View style={styles.navRow}>
            <Pressable
              accessibilityRole="button"
              onPress={() => setIndex(index - 1)}
              style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
            >
              <Ionicons name="arrow-back" size={20} color={RACING_THEME.text} />
              <Text style={styles.backText}>Back</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => onFinish({ setUpMedicalId: false })}
              style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
            >
              <Text style={styles.backText}>Start riding</Text>
              <Ionicons name="arrow-forward" size={20} color={RACING_THEME.text} />
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={styles.navRow}>
          {index > 0 ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setIndex(index - 1)}
              style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
            >
              <Ionicons name="arrow-back" size={20} color={RACING_THEME.text} />
              <Text style={styles.backText}>Back</Text>
            </Pressable>
          ) : (
            <View style={styles.backSpacer} />
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next"
            onPress={() => setIndex(index + 1)}
            style={({ pressed }) => [styles.nextButton, pressed && styles.pressed]}
            testID="guide-next"
          >
            <Text style={styles.nextText}>NEXT</Text>
            <Ionicons name="arrow-forward" size={24} color="#FFFFFF" />
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
    zIndex: 1000,
    elevation: 1000,
    paddingHorizontal: 22,
    backgroundColor: '#0B0C0E',
  },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 },
  brand: {
    color: RACING_THEME.accent,
    fontFamily: RACING_FONT.display,
    fontSize: 24,
    lineHeight: 28,
    letterSpacing: 2,
  },
  skipButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: RACING_THEME.border,
  },
  skipText: { color: RACING_THEME.text, fontSize: 16, fontWeight: '900' },
  pressed: { opacity: 0.75 },
  artArea: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 220 },
  copy: { alignItems: 'center', gap: 6, paddingBottom: 18 },
  kicker: { color: RACING_THEME.textSecondary, fontSize: 14, fontWeight: '900', letterSpacing: 2 },
  title: {
    color: RACING_THEME.text,
    fontFamily: RACING_FONT.display,
    fontSize: 52,
    lineHeight: 56,
    textAlign: 'center',
  },
  body: { color: RACING_THEME.textSecondary, fontSize: 18, lineHeight: 26, textAlign: 'center', maxWidth: 340 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 10, paddingBottom: 20 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: RACING_THEME.border },
  dotActive: { width: 30, backgroundColor: RACING_THEME.primary },
  error: { color: RACING_THEME.danger, fontSize: 13, textAlign: 'center', paddingBottom: 10 },
  navRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  backSpacer: { width: 96 },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 56,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: RACING_THEME.border,
  },
  backText: { color: RACING_THEME.text, fontSize: 17, fontWeight: '800' },
  nextButton: {
    flex: 1,
    maxWidth: 220,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 60,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    backgroundColor: RACING_THEME.primary,
  },
  nextText: { color: '#FFFFFF', fontFamily: RACING_FONT.display, fontSize: 32, lineHeight: 36 },
  finalActions: { gap: 12 },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    minHeight: 64,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    backgroundColor: RACING_THEME.primary,
  },
  primaryText: { color: '#FFFFFF', fontFamily: RACING_FONT.display, fontSize: 32, lineHeight: 36 },
});

const art = StyleSheet.create({
  scanRing: {
    width: 250,
    height: 250,
    borderRadius: 125,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: RACING_THEME.accentBorder,
    backgroundColor: RACING_THEME.primarySoft,
  },
  scanCircle: {
    width: 200,
    height: 200,
    borderRadius: 100,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 5,
    borderColor: '#FFFFFF',
    backgroundColor: RACING_THEME.primary,
  },
  scanLabel: { color: '#FFFFFF', fontFamily: RACING_FONT.display, fontSize: 30, lineHeight: 32, marginTop: 2 },
  pocketWrap: { alignItems: 'center', gap: 22 },
  pocketIcon: {
    width: 170,
    height: 170,
    borderRadius: 85,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 5,
    borderColor: '#FFFFFF',
    backgroundColor: RACING_THEME.primary,
  },
  cueRow: { flexDirection: 'row', gap: 8 },
  cueChip: {
    overflow: 'hidden',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 10,
    fontFamily: RACING_FONT.display,
    fontSize: 24,
    lineHeight: 28,
  },
  sosWrap: { flexDirection: 'row', gap: 12 },
  sosTile: {
    width: 150,
    height: 200,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderRadius: 20,
    borderWidth: 4,
  },
  sosTileText: { fontFamily: RACING_FONT.display, fontSize: 23, lineHeight: 27, textAlign: 'center' },
  sosTileSub: { fontSize: 13, fontWeight: '800' },
  setupWrap: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  setupBadge: {
    width: 130,
    height: 130,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
    borderColor: '#FFFFFF',
  },
});
