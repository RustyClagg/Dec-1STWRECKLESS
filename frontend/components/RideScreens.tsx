import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import Svg, { Line, Path, Polygon } from 'react-native-svg';
import { AccessibilityText as Text } from '@/lib/accessibilityMode';
import type { CalculationResult } from '@/lib/appSupport';
import { getGoldenRule, getGoldenRuleNumber, GOLDEN_RULES, type GoldenRuleId } from '@/lib/goldenRules';
import { loadGoldenRulesProgress, pickRuleOfTheRide } from '@/lib/goldenRulesProgress';
import { speedWindow, timeAgo, useRecentScans, type RecentScan } from '@/lib/recentScans';
import type { ScanConfidence } from '@/lib/scanConfidence';
import { formatAccuracy, type GpsState } from '@/lib/useGpsStatus';
import { MIN_TAP, MONO, RADIUS, V2 , useV2Theme } from '@/lib/v2Theme';
import V2Header, { SOSPill } from './v2/V2Header';

export const SAFETY_LINE = 'Start slow and build up. This is a ballpark only — every jump, bike and surface is different.';

/** Kept for the legacy scan screens, which still draw their own header. */
export function SOSButton(_props: { onPress?: () => void }) {
  return <SOSPill />;
}

/* ------------------------------------------------------------------ */
/* Small shared pieces                                                 */
/* ------------------------------------------------------------------ */

function Chip({
  label,
  tone,
  onPress,
  dot,
}: {
  label: string;
  tone: 'good' | 'warn' | 'bad' | 'neutral';
  onPress?: () => void;
  dot?: boolean;
}) {
  const color = tone === 'good' ? V2.hold : tone === 'warn' ? V2.alert : tone === 'bad' ? V2.slower : V2.muted;
  const bg = tone === 'good' ? V2.holdSoft : tone === 'warn' ? V2.alertSoft : V2.surface2;
  const content = (
    <View style={[styles.chip, { backgroundColor: bg }]}>
      {dot ? <View style={[styles.chipDot, { backgroundColor: color }]} /> : null}
      <Text style={[styles.chipText, { color }]}>{label}</Text>
    </View>
  );
  if (!onPress) return content;
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={12}>
      {content}
    </TouchableOpacity>
  );
}

function RuleOfTheRideCard() {
  const theme = useV2Theme();
  const router = useRouter();
  const [ruleId, setRuleId] = useState<GoldenRuleId | null>(null);
  useEffect(() => {
    let mounted = true;
    void loadGoldenRulesProgress().then(() => {
      if (mounted) setRuleId(pickRuleOfTheRide());
    });
    return () => {
      mounted = false;
    };
  }, []);
  if (!ruleId) return null;
  const rule = getGoldenRule(ruleId);
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityHint="Opens the 10 Golden Rules"
      onPress={() => router.navigate('/ride-better')}
      style={styles.ruleCard}
    >
      <Text style={[styles.ruleKicker, { color: theme.accentInk }]}>
        RULE OF THE RIDE{'  '}
        {getGoldenRuleNumber(ruleId)}/{GOLDEN_RULES.length}
      </Text>
      <Text style={styles.ruleText}>{rule.headline}</Text>
    </TouchableOpacity>
  );
}

export function RecentJumpRow({ scan, onPress }: { scan: RecentScan; onPress: () => void }) {
  const { low, high, unit } = speedWindow(scan.result);
  const distanceUnit = scan.result.input_data.unit_system === 'metric' ? 'm' : 'ft';
  const gap = Math.round(scan.result.input_data.gap_distance);
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={`${scan.name}, ${gap} ${distanceUnit}, target ${low} to ${high} ${unit}`}
      onPress={onPress}
      style={styles.recentRow}
    >
      <View style={styles.recentCopy}>
        <Text style={styles.recentTitle} numberOfLines={1}>
          {scan.name} · {gap} {distanceUnit}
        </Text>
        <Text style={styles.recentSub}>
          {timeAgo(scan.createdAt)}
          {scan.confidence.level === 'low' ? ' · low confidence' : ''}
        </Text>
      </View>
      <Text style={[styles.recentSpeed, scan.confidence.level === 'low' && { color: V2.alert }]}>
        {low}–{high} {unit}
      </Text>
    </TouchableOpacity>
  );
}

/* ------------------------------------------------------------------ */
/* Ride home                                                           */
/* ------------------------------------------------------------------ */

type RideHomeProps = {
  onScan: () => void;
  onOpenScan: (scan: RecentScan) => void;
  onHelp: () => void;
  onEnterManually: () => void;
  gpsState: GpsState;
  gpsAccuracyM: number | null;
  onEnableGps: () => void;
  metric: boolean;
};

export function RideHome({
  onScan,
  onOpenScan,
  onHelp,
  onEnterManually,
  gpsState,
  gpsAccuracyM,
  onEnableGps,
  metric,
}: RideHomeProps) {
  const theme = useV2Theme();
  const { scans } = useRecentScans();
  const gpsChip =
    gpsState === 'locked' && gpsAccuracyM !== null
      ? {
          label: `GPS locked ${formatAccuracy(gpsAccuracyM, metric)}`,
          tone: (gpsAccuracyM <= 10 ? 'good' : gpsAccuracyM <= 30 ? 'warn' : 'bad') as 'good' | 'warn' | 'bad',
        }
      : gpsState === 'searching' || gpsState === 'checking' || gpsState === 'locked'
        ? { label: 'Finding GPS…', tone: 'neutral' as const }
        : { label: 'GPS off · tap to turn on', tone: 'warn' as const };

  return (
    <View style={styles.screen}>
      <V2Header />
      <ScrollView contentContainerStyle={styles.homeBody} showsVerticalScrollIndicator={false}>
        <View style={styles.chipRow}>
          <Chip
            label={gpsChip.label}
            tone={gpsChip.tone}
            dot
            onPress={gpsState === 'off' ? onEnableGps : undefined}
          />
          {/* The jump math runs on the device (no signal needed). */}
          <Chip label="Offline ready" tone="neutral" />
        </View>

        <View>
          <Text style={styles.hero}>Ready to ride</Text>
          <Text style={styles.heroSub}>Pull up · scan · phone in pocket</Text>
        </View>

        <View style={styles.scanWrap}>
          <View style={[styles.scanRingOuter, { borderColor: theme.accentRingSoft }]} />
          <View style={[styles.scanRingInner, { borderColor: theme.accentRing }]} />
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Scan jump"
            accessibilityHint="Three steps: takeoff, lip, landing. Then you get a target speed."
            onPress={onScan}
            style={[styles.scanButton, { backgroundColor: theme.accent, shadowColor: theme.accent }]}
            testID="scan-jump-button"
          >
            <Text style={[styles.scanText, { color: theme.onAccent }]}>SCAN</Text>
            <Text style={[styles.scanText, { color: theme.onAccent }]}>JUMP</Text>
            <Text style={[styles.scanSub, { color: theme.onAccent }]}>takeoff · lip · landing</Text>
          </TouchableOpacity>
        </View>

        <RuleOfTheRideCard />

        <Text style={styles.sectionLabel}>RECENT</Text>
        {scans.length === 0 ? (
          <View style={styles.emptyRecent}>
            <Text style={styles.emptyRecentText}>Your scanned jumps show up here.</Text>
          </View>
        ) : (
          scans.slice(0, 3).map((scan) => <RecentJumpRow key={scan.id} scan={scan} onPress={() => onOpenScan(scan)} />)
        )}

        <View style={styles.linkRow}>
          <TouchableOpacity accessibilityRole="button" onPress={onEnterManually} style={styles.textLink}>
            <Text style={styles.textLinkLabel}>Enter numbers manually</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" onPress={onHelp} style={styles.textLink}>
            <Text style={styles.textLinkLabel}>How it works</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Result                                                              */
/* ------------------------------------------------------------------ */

function JumpProfile({ result }: { result: CalculationResult }) {
  const metric = result.input_data.unit_system === 'metric';
  const d = metric ? 'm' : 'ft';
  const { ramp_angle: angle, ramp_height: lip, gap_distance: gap, landing_height: landing } = result.input_data;
  const W = 320;
  const H = 150;
  const ground = 128;
  // Not to scale: a readable sketch of the shape with the real numbers on it.
  const rampTop = ground - 52;
  const rampFoot = 40;
  const lipX = 110;
  const landX = 230;
  const landTop = Math.max(40, Math.min(ground - 16, rampTop - Math.sign(landing) * 22));
  return (
    <View style={styles.profileCard}>
      <View style={styles.profileLabels}>
        <Text style={styles.profileLabel}>
          Gap {Math.round(gap * 10) / 10} {d}
        </Text>
        <Text style={styles.profileLabel}>Face {Math.round(angle)}°</Text>
      </View>
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
        <Line x1={0} y1={ground} x2={W} y2={ground} stroke={V2.line} strokeWidth={2} />
        <Polygon points={`${rampFoot},${ground} ${lipX},${rampTop} ${lipX},${ground}`} fill="#7A5C3E" />
        <Polygon points={`${landX},${landTop} ${landX + 16},${landTop} ${W - 6},${ground} ${landX},${ground}`} fill="#6B5034" />
        <Path
          d={`M ${lipX} ${rampTop - 4} Q ${(lipX + landX) / 2} ${rampTop - 78} ${landX + 8} ${landTop - 4}`}
          stroke={V2.hold}
          strokeWidth={4}
          fill="none"
        />
      </Svg>
      <View style={styles.profileLabels}>
        <Text style={styles.profileLabel}>
          Lip {Math.round(lip * 10) / 10} {d}
        </Text>
        <Text style={styles.profileLabel}>
          Landing {landing > 0 ? '+' : ''}
          {Math.round(landing * 10) / 10} {d}
        </Text>
      </View>
    </View>
  );
}

type RideResultProps = {
  name: string;
  scannedAt: number;
  result: CalculationResult;
  confidence: ScanConfidence;
  riderLine: string;
  riderSub: string;
  isStartingPocket: boolean;
  pocketStatus: string;
  onStartPocket: () => void;
  onEditRider: () => void;
  onDetails: () => void;
  onSave: () => void;
  onRescan: () => void;
  onBack: () => void;
};

export function RideResult({
  name,
  scannedAt,
  result,
  confidence,
  riderLine,
  riderSub,
  isStartingPocket,
  pocketStatus,
  onStartPocket,
  onEditRider,
  onDetails,
  onSave,
  onRescan,
  onBack,
}: RideResultProps) {
  const theme = useV2Theme();
  const { low, high, unit } = speedWindow(result);
  const locked = confidence.level === 'high';
  const targetText = low === high ? `${low}` : `${low}–${high}`;
  // Mono digits are ~0.6em wide; shrink long ranges so they never get cut off (web has no auto-fit).
  const targetSize = targetText.length <= 5 ? 84 : targetText.length === 6 ? 70 : 58;
  return (
    <View style={styles.screen}>
      <V2Header onBack={onBack} />
      <ScrollView contentContainerStyle={styles.resultBody} showsVerticalScrollIndicator={false}>
        <View>
          <Text style={styles.resultTitle}>{name}</Text>
          <Text style={styles.heroSub}>Scanned {timeAgo(scannedAt)}</Text>
        </View>

        <JumpProfile result={result} />

        <View accessible accessibilityLabel={`Target at the lip: ${low} to ${high} ${unit}`}>
          <Text style={styles.sectionLabel}>TARGET AT THE LIP</Text>
          <View style={styles.targetRow}>
            <Text
              style={[styles.targetNumber, { fontSize: targetSize, lineHeight: targetSize * 1.1 }]}
              numberOfLines={1}
              testID="ballpark-speed"
            >
              {targetText}
            </Text>
            <Text style={styles.targetUnit}>{unit}</Text>
          </View>
        </View>

        <View
          accessibilityRole="summary"
          style={[styles.confidenceCard, locked ? styles.confidenceHigh : styles.confidenceLow]}
          testID="confidence-card"
        >
          <Text style={[styles.confidenceTitle, { color: locked ? V2.hold : V2.alert }]}>
            {locked ? '✓ High confidence' : '! Low confidence'}
          </Text>
          <Text style={[styles.confidenceSub, { color: locked ? V2.holdInk : '#FFD98A' }]}>
            {locked
              ? `All 3 points locked · est. error ±${confidence.error} ${confidence.unit}`
              : `${confidence.reasons.join(' · ')}`}
          </Text>
        </View>

        <View style={styles.riderRow}>
          <View style={styles.riderCopy}>
            <Text style={styles.riderLabel}>Rider</Text>
            <Text style={styles.riderValue} numberOfLines={1}>
              {riderLine}
            </Text>
            <Text style={styles.riderSub}>{riderSub}</Text>
          </View>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Edit rider and bike" onPress={onEditRider} style={styles.editButton}>
            <Text style={[styles.editText, { color: theme.accentInk }]}>Edit</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={locked ? 'Start Pocket Mode' : 'Pocket Mode locked. Rescan to unlock.'}
          accessibilityState={{ disabled: !locked || isStartingPocket }}
          onPress={onStartPocket}
          disabled={!locked || isStartingPocket}
          style={[styles.pocketButton, { backgroundColor: theme.accent }, !locked && styles.pocketButtonLocked]}
          testID="start-pocket-mode"
        >
          {isStartingPocket ? (
            <ActivityIndicator color={theme.onAccent} size="large" />
          ) : locked ? (
            <>
              <Text style={[styles.pocketTitle, { color: theme.onAccent }]} numberOfLines={1} adjustsFontSizeToFit>
                START POCKET MODE
              </Text>
              <Text style={[styles.pocketSub, { color: theme.onAccent }]}>Phone in pocket · voice + vibration cues</Text>
            </>
          ) : (
            <>
              <View style={styles.lockedRow}>
                <Ionicons name="lock-closed" size={24} color={V2.dim} />
                <Text style={[styles.pocketTitle, styles.pocketTitleLocked]} numberOfLines={1}>
                  POCKET MODE
                </Text>
              </View>
              <Text style={[styles.pocketSub, styles.pocketSubLocked]}>Rescan to unlock</Text>
            </>
          )}
        </TouchableOpacity>
        {!!pocketStatus && !isStartingPocket && <Text style={styles.pocketError}>{pocketStatus}</Text>}

        <TouchableOpacity accessibilityRole="button" onPress={onRescan} style={styles.rescan} testID="rescan">
          <Text style={styles.rescanText}>Rescan</Text>
        </TouchableOpacity>

        <View style={styles.secondaryRow}>
          <TouchableOpacity accessibilityRole="button" onPress={onDetails} style={styles.secondaryButton}>
            <Ionicons name="analytics" size={20} color={V2.white} />
            <Text style={styles.secondaryText}>Details</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" onPress={onSave} style={styles.secondaryButton}>
            <Ionicons name="bookmark" size={20} color={V2.white} />
            <Text style={styles.secondaryText}>Save spot</Text>
          </TouchableOpacity>
        </View>

        {!!result.warnings?.length && (
          <View style={styles.noteBox} accessibilityRole="alert">
            <Text style={styles.noteText}>{result.warnings.join(' • ')}</Text>
          </View>
        )}
        <View style={styles.noteBox}>
          <Text style={styles.noteText}>
            If confidence is low, Pocket Mode stays locked until you rescan. {SAFETY_LINE}
          </Text>
        </View>
      </ScrollView>
    </View>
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
};

const CUE_STYLE: Record<string, { bg: string; ink: string; label: string; bar: number; how: string }> = {
  FASTER: { bg: V2.faster, ink: V2.white, label: 'FASTER', bar: 2, how: 'Blue + rising buzz' },
  'HOLD IT': { bg: V2.hold, ink: V2.black, label: 'HOLD', bar: 1, how: 'Green + steady buzz' },
  SLOWER: { bg: V2.slower, ink: V2.white, label: 'SLOWER', bar: 0, how: 'Red + falling buzz' },
};

const HOLD_TO_STOP_MS = 1200;

export function PocketMode({ cue, currentSpeed, requiredSpeed, recommendedSpeed, unit, onStop }: PocketModeProps) {
  const style = CUE_STYLE[cue];
  const bg = style?.bg ?? V2.bg;
  const ink = style?.ink ?? V2.white;
  const low = Math.round(requiredSpeed);
  const high = Math.max(low, Math.round(recommendedSpeed));
  const [progress] = useState(() => new Animated.Value(0));
  const [holding, setHolding] = useState(false);

  const startHold = () => {
    setHolding(true);
    Animated.timing(progress, { toValue: 1, duration: HOLD_TO_STOP_MS, useNativeDriver: false }).start(({ finished }) => {
      if (finished) onStop();
    });
  };
  const cancelHold = () => {
    setHolding(false);
    progress.stopAnimation();
    Animated.timing(progress, { toValue: 0, duration: 150, useNativeDriver: false }).start();
  };

  return (
    <View style={[styles.pocketRoot, { backgroundColor: bg }]}>
      <View style={styles.pocketTop}>
        <View style={styles.liveRow}>
          <View style={[styles.liveDot, { backgroundColor: ink }]} />
          <Text style={[styles.liveText, { color: ink }]}>POCKET MODE · LIVE</Text>
        </View>
        <SOSPill outlined />
      </View>

      <View style={styles.pocketCenter}>
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.cueWord, { color: ink }, !style && styles.cueWaiting]}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          {style ? style.label : 'WAITING FOR GPS'}
        </Text>
        <Text style={[styles.liveSpeed, { color: ink }]} numberOfLines={1} adjustsFontSizeToFit>
          {currentSpeed === null ? '--' : Math.round(currentSpeed)}
        </Text>
        <Text style={[styles.liveUnit, { color: ink }]}>{unit}</Text>

        <View style={styles.bars}>
          {[0, 1, 2].map((index) => (
            <View
              key={index}
              style={[
                styles.bar,
                { backgroundColor: ink, opacity: style && style.bar === index ? 1 : 0.28 },
              ]}
            />
          ))}
        </View>
        <Text style={[styles.targetLine, { color: ink }]}>
          Target {low}–{high} {unit}
        </Text>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Stop Pocket Mode"
        accessibilityHint="Press and hold to stop, so it does not stop by accident in your pocket"
        onPressIn={startHold}
        onPressOut={cancelHold}
        style={styles.stopButton}
        testID="stop-pocket-mode"
      >
        <Animated.View
          style={[
            styles.stopFill,
            { width: progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) },
          ]}
        />
        <Text style={styles.stopText}>{holding ? 'KEEP HOLDING…' : 'HOLD TO STOP'}</Text>
      </Pressable>
      <Text style={[styles.pocketFoot, { color: ink }]}>
        {style ? `${style.how} · ` : ''}Screen stays on. GPS lags 1–2 s — ballpark only.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: V2.bg },
  homeBody: { paddingHorizontal: 18, paddingBottom: 24, gap: 16 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: RADIUS.pill,
  },
  chipDot: { width: 10, height: 10, borderRadius: 5 },
  chipText: { fontSize: 15, fontWeight: '800' },
  hero: { color: V2.white, fontSize: 40, fontWeight: '900', letterSpacing: -0.5 },
  heroSub: { color: V2.muted, fontSize: 17, fontWeight: '500', marginTop: 2 },
  scanWrap: { alignItems: 'center', justifyContent: 'center', height: 300, marginVertical: 4 },
  scanRingOuter: {
    position: 'absolute',
    width: 296,
    height: 296,
    borderRadius: 148,
    borderWidth: 2,
    borderColor: 'rgba(232,16,16,0.22)',
  },
  scanRingInner: {
    position: 'absolute',
    width: 268,
    height: 268,
    borderRadius: 134,
    borderWidth: 2,
    borderColor: 'rgba(232,16,16,0.45)',
  },
  scanButton: {
    width: 236,
    height: 236,
    borderRadius: 118,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: V2.red,
    shadowColor: V2.red,
    shadowOpacity: 0.5,
    shadowRadius: 30,
    elevation: 12,
  },
  scanText: { color: V2.white, fontSize: 48, lineHeight: 52, fontWeight: '900', letterSpacing: 1 },
  scanSub: { color: '#FFD6D6', fontSize: 14, fontWeight: '600', marginTop: 8 },
  ruleCard: { backgroundColor: V2.surface, borderRadius: RADIUS.card, padding: 18, gap: 6, minHeight: MIN_TAP },
  ruleKicker: { color: V2.red, fontSize: 13, fontWeight: '900', letterSpacing: 1 },
  ruleText: { color: V2.white, fontSize: 20, fontWeight: '800', lineHeight: 26 },
  sectionLabel: { color: V2.dim, fontSize: 14, fontWeight: '900', letterSpacing: 1.2 },
  emptyRecent: {
    minHeight: MIN_TAP,
    borderRadius: RADIUS.card,
    borderWidth: 1,
    borderColor: V2.line,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 14,
  },
  emptyRecentText: { color: V2.muted, fontSize: 15, fontWeight: '600' },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 80,
    paddingHorizontal: 18,
    borderRadius: RADIUS.card,
    backgroundColor: V2.surface,
  },
  recentCopy: { flex: 1 },
  recentTitle: { color: V2.white, fontSize: 19, fontWeight: '900' },
  recentSub: { color: V2.muted, fontSize: 14, fontWeight: '500', marginTop: 2 },
  recentSpeed: { color: V2.hold, fontSize: 19, fontWeight: '800', fontFamily: MONO },
  linkRow: { flexDirection: 'row', justifyContent: 'space-between' },
  textLink: { minHeight: MIN_TAP, justifyContent: 'center', paddingHorizontal: 4 },
  textLinkLabel: { color: V2.muted, fontSize: 15, fontWeight: '700', textDecorationLine: 'underline' },

  resultBody: { paddingHorizontal: 18, paddingBottom: 28, gap: 16 },
  resultTitle: { color: V2.white, fontSize: 40, fontWeight: '900' },
  profileCard: { backgroundColor: V2.surface, borderRadius: RADIUS.card, padding: 16, gap: 4 },
  profileLabels: { flexDirection: 'row', justifyContent: 'space-between' },
  profileLabel: { color: V2.white, fontSize: 15, fontWeight: '800' },
  targetRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  targetNumber: { color: V2.hold, fontWeight: '800', fontFamily: MONO, flexShrink: 1 },
  targetUnit: { color: V2.muted, fontSize: 28, fontWeight: '600', marginBottom: 14 },
  confidenceCard: { borderRadius: RADIUS.card, padding: 18, gap: 4 },
  confidenceHigh: { backgroundColor: V2.holdSoft },
  confidenceLow: { backgroundColor: V2.alertSoft, borderWidth: 2, borderColor: V2.alert },
  confidenceTitle: { fontSize: 21, fontWeight: '900' },
  confidenceSub: { fontSize: 15, fontWeight: '600', lineHeight: 21 },
  riderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 80,
    paddingLeft: 18,
    borderRadius: RADIUS.card,
    backgroundColor: V2.surface,
  },
  riderCopy: { flex: 1, paddingVertical: 12 },
  riderLabel: { color: V2.dim, fontSize: 14, fontWeight: '800' },
  riderValue: { color: V2.white, fontSize: 18, fontWeight: '800', marginTop: 2 },
  riderSub: { color: V2.muted, fontSize: 15, fontWeight: '600', marginTop: 2 },
  editButton: { minWidth: 88, minHeight: MIN_TAP, alignItems: 'center', justifyContent: 'center' },
  editText: { color: V2.red, fontSize: 19, fontWeight: '900' },
  pocketButton: {
    minHeight: 112,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 18,
    borderRadius: RADIUS.button,
    backgroundColor: V2.red,
  },
  pocketButtonLocked: { backgroundColor: V2.surface2, borderWidth: 2, borderColor: V2.line },
  pocketTitle: { color: V2.white, fontSize: 26, fontWeight: '900', letterSpacing: 0.5, textAlign: 'center' },
  pocketTitleLocked: { color: V2.dim },
  lockedRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pocketSub: { color: '#FFE0E0', fontSize: 16, fontWeight: '600', textAlign: 'center' },
  pocketSubLocked: { color: V2.alert, fontWeight: '900', fontSize: 18 },
  pocketError: { color: V2.slower, fontSize: 15, fontWeight: '700', textAlign: 'center' },
  rescan: { minHeight: MIN_TAP, alignItems: 'center', justifyContent: 'center' },
  rescanText: { color: V2.muted, fontSize: 22, fontWeight: '900' },
  secondaryRow: { flexDirection: 'row', gap: 10 },
  secondaryButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: MIN_TAP,
    borderRadius: 18,
    backgroundColor: V2.surface,
  },
  secondaryText: { color: V2.white, fontSize: 16, fontWeight: '800' },
  noteBox: { borderRadius: RADIUS.card, borderWidth: 1, borderColor: V2.line, padding: 16 },
  noteText: { color: V2.muted, fontSize: 15, lineHeight: 21 },

  pocketRoot: { flex: 1, paddingHorizontal: 18, paddingBottom: 18 },
  pocketTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 72 },
  liveRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  liveDot: { width: 12, height: 12, borderRadius: 6 },
  liveText: { fontSize: 15, fontWeight: '900', letterSpacing: 1 },
  pocketCenter: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 },
  cueWord: { fontSize: 64, fontWeight: '900', letterSpacing: 1 },
  cueWaiting: { fontSize: 28 },
  liveSpeed: { fontSize: 180, lineHeight: 190, fontWeight: '800', fontFamily: MONO },
  liveUnit: { fontSize: 28, fontWeight: '600', marginTop: -10 },
  bars: { gap: 12, marginTop: 22, alignItems: 'center' },
  bar: { width: 150, height: 34, borderRadius: 17 },
  targetLine: { fontSize: 20, fontWeight: '900', marginTop: 16 },
  stopButton: {
    minHeight: 88,
    borderRadius: RADIUS.button,
    backgroundColor: 'rgba(0,0,0,0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  stopFill: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: V2.surface2 },
  stopText: { color: V2.white, fontSize: 28, fontWeight: '900', letterSpacing: 1 },
  pocketFoot: { fontSize: 14, fontWeight: '600', textAlign: 'center', marginTop: 10, opacity: 0.9 },
});
