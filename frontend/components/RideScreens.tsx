import React from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AccessibilityModeButton, AccessibilityText as Text } from '@/lib/accessibilityMode';
import { RACING_FONT, RACING_THEME } from '@/lib/appTheme';
import NeedHelpButton from './NeedHelpButton';
import RuleOfTheRide from './RuleOfTheRide';

const LOGO = require('../assets/images/wreckless-racing-logo.jpeg');

export const SAFETY_LINE = 'Start slow and build up. This is a ballpark only — every jump, bike and surface is different.';

/* ------------------------------------------------------------------ */
/* Shared header with the always-visible SOS button                    */
/* ------------------------------------------------------------------ */

type RideHeaderProps = {
  onSOS: () => void;
  onBack?: () => void;
  onHelp?: () => void;
  title?: string;
};

export function RideHeader({ onSOS, onBack, onHelp, title }: RideHeaderProps) {
  return (
    <View style={styles.header}>
      <View style={styles.headerLeft}>
        {onBack ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Back to Ride"
            onPress={onBack}
            style={styles.iconButton}
            hitSlop={8}
          >
            <Ionicons name="arrow-back" size={26} color={RACING_THEME.text} />
          </TouchableOpacity>
        ) : null}
        {title ? (
          <Text style={styles.headerTitle} numberOfLines={1}>
            {title}
          </Text>
        ) : (
          <Image source={LOGO} style={styles.headerLogo} resizeMode="contain" accessibilityLabel="Wreck-Less" />
        )}
      </View>
      <View style={styles.headerRight}>
        <AccessibilityModeButton />
        {onHelp && <NeedHelpButton onPress={onHelp} />}
        <SOSButton onPress={onSOS} />
      </View>
    </View>
  );
}

export function SOSButton({ onPress }: { onPress: () => void }) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel="SOS. Crashed? Call 911 or alert nearby riders."
      onPress={onPress}
      style={styles.sosButton}
      hitSlop={6}
    >
      <Ionicons name="warning" size={18} color="#FFFFFF" />
      <Text style={styles.sosText}>SOS</Text>
    </TouchableOpacity>
  );
}

/* ------------------------------------------------------------------ */
/* Ride home                                                           */
/* ------------------------------------------------------------------ */

type RideHomeProps = {
  onScan: () => void;
  onSOS: () => void;
  onHelp: () => void;
  onEnterManually: () => void;
  lastResult?: { speed: number; unit: string } | null;
  onOpenLastResult?: () => void;
};

export function RideHome({ onScan, onSOS, onHelp, onEnterManually, lastResult, onOpenLastResult }: RideHomeProps) {
  return (
    <View style={styles.screen}>
      <RideHeader onSOS={onSOS} onHelp={onHelp} />
      <ScrollView contentContainerStyle={styles.homeBody} showsVerticalScrollIndicator={false}>
        <Text style={styles.kicker}>PULL UP · SCAN · POCKET IT</Text>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Scan jump"
          accessibilityHint="Measure angle, height, gap and landing to get a ballpark speed"
          onPress={onScan}
          style={styles.scanButton}
          testID="scan-jump-button"
        >
          <Ionicons name="scan" size={78} color="#FFFFFF" />
          <Text style={styles.scanText}>SCAN JUMP</Text>
          <Text style={styles.scanSub}>Angle · Height · Gap · Landing</Text>
        </TouchableOpacity>

        <RuleOfTheRide />

        {lastResult && onOpenLastResult ? (
          <TouchableOpacity accessibilityRole="button" onPress={onOpenLastResult} style={styles.lastResult}>
            <Ionicons name="headset" size={20} color={RACING_THEME.accent} />
            <Text style={styles.lastResultText}>
              Last jump ≈ {Math.round(lastResult.speed)} {lastResult.unit} · open Pocket Mode
            </Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity accessibilityRole="button" onPress={onEnterManually} style={styles.lastResult}>
            <Ionicons name="create-outline" size={18} color={RACING_THEME.textSecondary} />
            <Text style={[styles.lastResultText, styles.mutedLink]}>Know the numbers? Enter manually</Text>
          </TouchableOpacity>
        )}

        <View style={styles.safetyRow}>
          <Ionicons name="information-circle" size={18} color={RACING_THEME.accent} />
          <Text style={styles.safetyText}>{SAFETY_LINE}</Text>
        </View>
      </ScrollView>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Ballpark result                                                     */
/* ------------------------------------------------------------------ */

type RideResultProps = {
  requiredSpeed: number;
  recommendedSpeed: number;
  unit: string;
  warnings?: string[];
  isStartingPocket: boolean;
  pocketStatus: string;
  onStartPocket: () => void;
  onDetails: () => void;
  onSave: () => void;
  onRescan: () => void;
  onBack: () => void;
  onSOS: () => void;
};

export function RideResult({
  requiredSpeed,
  recommendedSpeed,
  unit,
  warnings,
  isStartingPocket,
  pocketStatus,
  onStartPocket,
  onDetails,
  onSave,
  onRescan,
  onBack,
  onSOS,
}: RideResultProps) {
  const low = Math.round(requiredSpeed);
  const high = Math.max(low, Math.round(recommendedSpeed));
  return (
    <View style={styles.screen}>
      <RideHeader onSOS={onSOS} onBack={onBack} title="BALLPARK" />
      <ScrollView contentContainerStyle={styles.resultBody} showsVerticalScrollIndicator={false}>
        <View style={styles.speedBlock} accessible accessibilityLabel={`About ${low} to ${high} ${unit}`}>
          <Text style={styles.approx}>ABOUT</Text>
          <View style={styles.speedRow}>
            <Text style={styles.speedNumber} testID="ballpark-speed">
              {low}
            </Text>
            <Text style={styles.speedUnit}>{unit.toUpperCase()}</Text>
          </View>
          <Text style={styles.holdZone}>
            Hold {low}–{high} {unit} at the lip
          </Text>
        </View>

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Start Pocket Mode"
          accessibilityHint="Uses GPS speed and speaks faster, slower, or hold it on your approach"
          onPress={onStartPocket}
          disabled={isStartingPocket}
          style={styles.pocketButton}
          testID="start-pocket-mode"
        >
          {isStartingPocket ? (
            <ActivityIndicator color="#FFFFFF" size="large" />
          ) : (
            <>
              <Ionicons name="headset" size={40} color="#FFFFFF" />
              <View style={styles.pocketCopy}>
                <Text style={styles.pocketTitle} numberOfLines={1} adjustsFontSizeToFit>
                  START POCKET MODE
                </Text>
                <Text style={styles.pocketSub}>Phone in pocket · listen for FASTER / HOLD IT / SLOWER</Text>
              </View>
            </>
          )}
        </TouchableOpacity>
        {!!pocketStatus && !isStartingPocket && <Text style={styles.pocketError}>{pocketStatus}</Text>}

        <View style={styles.secondaryRow}>
          <SecondaryAction icon="analytics" label="Details" onPress={onDetails} />
          <SecondaryAction icon="bookmark" label="Save spot" onPress={onSave} />
          <SecondaryAction icon="scan" label="Rescan" onPress={onRescan} />
        </View>

        {!!warnings?.length && (
          <View style={styles.warningBox} accessibilityRole="alert">
            <Ionicons name="warning" size={16} color={RACING_THEME.accent} />
            <Text style={styles.warningText} numberOfLines={3}>
              {warnings.join(' • ')}
            </Text>
          </View>
        )}

        <View style={styles.safetyRow}>
          <Ionicons name="information-circle" size={18} color={RACING_THEME.accent} />
          <Text style={styles.safetyText}>{SAFETY_LINE}</Text>
        </View>
      </ScrollView>
    </View>
  );
}

function SecondaryAction({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity accessibilityRole="button" onPress={onPress} style={styles.secondaryButton}>
      <Ionicons name={icon} size={20} color={RACING_THEME.text} />
      <Text style={styles.secondaryText}>{label}</Text>
    </TouchableOpacity>
  );
}

/* ------------------------------------------------------------------ */
/* Pocket Mode (live)                                                  */
/* ------------------------------------------------------------------ */

type PocketModeProps = {
  cue: string;
  currentSpeed: number | null;
  requiredSpeed: number;
  recommendedSpeed: number;
  unit: string;
  onStop: () => void;
  onSOS: () => void;
};

const CUE_COLORS: Record<string, string> = {
  FASTER: '#FFB81C',
  'HOLD IT': '#3DDC84',
  SLOWER: '#FF3B3B',
};

export function PocketMode({ cue, currentSpeed, requiredSpeed, recommendedSpeed, unit, onStop, onSOS }: PocketModeProps) {
  const [stopHint, setStopHint] = React.useState(false);
  const cueColor = CUE_COLORS[cue] ?? RACING_THEME.textSecondary;
  const isCue = cue in CUE_COLORS;
  const low = Math.round(requiredSpeed);
  const high = Math.max(low, Math.round(recommendedSpeed));
  return (
    <View style={styles.screen}>
      <RideHeader onSOS={onSOS} title="POCKET MODE" />
      <View style={styles.pocketBody}>
        <View style={styles.liveRow}>
          <View style={styles.liveDot} />
          <Text style={styles.liveText}>LISTENING TO GPS · SPEAKING CUES</Text>
        </View>
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.cueText, { color: cueColor }, !isCue && styles.cueWaiting]}
          numberOfLines={2}
          adjustsFontSizeToFit
        >
          {cue || 'WAITING FOR GPS…'}
        </Text>
        <View style={styles.liveSpeedRow}>
          <Text style={styles.liveSpeed}>{currentSpeed === null ? '--' : Math.round(currentSpeed)}</Text>
          <Text style={styles.liveSpeedUnit}>{unit.toUpperCase()} NOW</Text>
        </View>
        <Text style={styles.targetText}>
          Target {low}–{high} {unit}
        </Text>

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Stop Pocket Mode"
          accessibilityHint="Press and hold to stop, so it does not stop by accident in your pocket"
          onPress={() => setStopHint(true)}
          onLongPress={onStop}
          delayLongPress={600}
          style={styles.stopButton}
          testID="stop-pocket-mode"
        >
          <Ionicons name="stop-circle" size={36} color="#FFFFFF" />
          <Text style={styles.stopText}>HOLD TO STOP</Text>
        </TouchableOpacity>
        <Text style={styles.pocketFoot}>
          {stopHint
            ? 'Press and hold the button for a moment to stop.'
            : 'Screen stays on so cues keep coming. GPS lags a second or two — ballpark only.'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 60,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, gap: 4 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  headerLogo: { width: 84, height: 48 },
  headerTitle: {
    color: RACING_THEME.text,
    fontFamily: RACING_FONT.display,
    fontSize: 28,
    lineHeight: 32,
    letterSpacing: 0.5,
  },
  iconButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  sosButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 44,
    paddingHorizontal: 12,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    backgroundColor: '#E10600',
  },
  sosText: { color: '#FFFFFF', fontFamily: RACING_FONT.display, fontSize: 24, lineHeight: 28 },
  homeBody: { flexGrow: 1, paddingHorizontal: 18, paddingBottom: 12, justifyContent: 'center', gap: 14 },
  kicker: {
    color: RACING_THEME.textSecondary,
    fontFamily: RACING_FONT.display,
    fontSize: 22,
    lineHeight: 24,
    letterSpacing: 2,
    textAlign: 'center',
  },
  scanButton: {
    alignItems: 'center',
    justifyContent: 'center',
    aspectRatio: 1,
    width: '100%',
    maxWidth: 290,
    maxHeight: 290,
    alignSelf: 'center',
    borderRadius: 999,
    borderWidth: 6,
    borderColor: '#FFFFFF',
    backgroundColor: RACING_THEME.primary,
    shadowColor: RACING_THEME.primary,
    shadowOpacity: 0.6,
    shadowRadius: 24,
    elevation: 12,
  },
  scanText: {
    color: '#FFFFFF',
    fontFamily: RACING_FONT.display,
    fontSize: 62,
    lineHeight: 64,
    marginTop: 6,
  },
  scanSub: { color: '#FFFFFF', fontSize: 15, fontWeight: '800', opacity: 0.92 },
  lastResult: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: RACING_THEME.border,
    backgroundColor: RACING_THEME.surface,
  },
  lastResultText: { color: RACING_THEME.text, fontSize: 15, fontWeight: '800', flexShrink: 1 },
  mutedLink: { color: RACING_THEME.textSecondary },
  safetyRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingHorizontal: 4 },
  safetyText: { flex: 1, color: RACING_THEME.textSecondary, fontSize: 13, lineHeight: 18 },
  resultBody: { paddingHorizontal: 18, paddingBottom: 24, gap: 16 },
  speedBlock: { alignItems: 'center', paddingTop: 4 },
  approx: {
    color: RACING_THEME.textSecondary,
    fontFamily: RACING_FONT.display,
    fontSize: 26,
    lineHeight: 28,
    letterSpacing: 3,
  },
  speedRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  speedNumber: {
    color: RACING_THEME.text,
    fontFamily: RACING_FONT.display,
    fontSize: 170,
    lineHeight: 170,
    includeFontPadding: false,
  },
  speedUnit: {
    color: RACING_THEME.accent,
    fontFamily: RACING_FONT.display,
    fontSize: 44,
    lineHeight: 64,
    marginBottom: 14,
  },
  holdZone: { color: RACING_THEME.text, fontSize: 18, fontWeight: '800' },
  pocketButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 104,
    paddingHorizontal: 18,
    borderRadius: 20,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    backgroundColor: RACING_THEME.primary,
  },
  pocketCopy: { flex: 1 },
  pocketTitle: { color: '#FFFFFF', fontFamily: RACING_FONT.display, fontSize: 30, lineHeight: 34 },
  pocketSub: { color: '#FFFFFF', fontSize: 13, fontWeight: '800', lineHeight: 18 },
  pocketError: { color: RACING_THEME.danger, fontSize: 14, fontWeight: '700', textAlign: 'center' },
  secondaryRow: { flexDirection: 'row', gap: 10 },
  secondaryButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minHeight: 64,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: RACING_THEME.border,
    backgroundColor: RACING_THEME.surface,
  },
  secondaryText: { color: RACING_THEME.text, fontSize: 13, fontWeight: '800' },
  warningBox: {
    flexDirection: 'row',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: RACING_THEME.accentBorder,
    backgroundColor: RACING_THEME.accentSoft,
  },
  warningText: { flex: 1, color: RACING_THEME.text, fontSize: 13, lineHeight: 18 },
  pocketBody: { flex: 1, paddingHorizontal: 18, paddingBottom: 16, alignItems: 'center', justifyContent: 'center', gap: 10 },
  liveRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  liveDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#3DDC84' },
  liveText: { color: RACING_THEME.textSecondary, fontSize: 13, fontWeight: '900', letterSpacing: 1 },
  cueText: {
    fontFamily: RACING_FONT.display,
    fontSize: 104,
    lineHeight: 108,
    textAlign: 'center',
  },
  cueWaiting: { fontSize: 56, lineHeight: 60 },
  liveSpeedRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  liveSpeed: { color: RACING_THEME.text, fontFamily: RACING_FONT.display, fontSize: 96, lineHeight: 96 },
  liveSpeedUnit: {
    color: RACING_THEME.textSecondary,
    fontFamily: RACING_FONT.display,
    fontSize: 26,
    lineHeight: 30,
    marginBottom: 12,
  },
  targetText: { color: RACING_THEME.text, fontSize: 18, fontWeight: '800' },
  stopButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    alignSelf: 'stretch',
    minHeight: 84,
    marginTop: 16,
    borderRadius: 20,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    backgroundColor: '#2A2D33',
  },
  stopText: { color: '#FFFFFF', fontFamily: RACING_FONT.display, fontSize: 40, lineHeight: 44 },
  pocketFoot: { color: RACING_THEME.textMuted, fontSize: 13, lineHeight: 18, textAlign: 'center' },
});
