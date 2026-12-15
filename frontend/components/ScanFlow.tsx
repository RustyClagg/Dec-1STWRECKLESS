import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import { Accelerometer } from 'expo-sensors';
import * as Location from 'expo-location';
import { AccessibilityText as Text, AccessibilityTextInput as TextInput } from '@/lib/accessibilityMode';
import type { JumpCalculationInput } from '@/lib/appSupport';
import type { PointSource, ScanSources } from '@/lib/scanConfidence';
import { MIN_TAP, MONO, RADIUS, V2 , useV2Theme } from '@/lib/v2Theme';
import V2Header from './v2/V2Header';

/**
 * Three-step guided capture: Takeoff (face angle) → Lip (height) → Landing
 * (gap + landing height). Each value comes from the phone where it can:
 *  - angle: accelerometer with the phone laid on the takeoff face (app only)
 *  - gap: GPS walk — mark at the lip, walk to the landing, mark again
 * and can always be typed or slid instead. No camera/LiDAR measuring here;
 * the older photo + credit-card tool is still reachable from step 2.
 */
export type ScanComplete = {
  input: JumpCalculationInput;
  sources: ScanSources;
  gpsAccuracyM: number | null;
};

type ScanFlowProps = {
  metric: boolean;
  bikeWeight: string;
  riderWeight: string;
  /** Web preview: Next always advances; missing values become preview values (low confidence). */
  previewNext: boolean;
  isCalculating: boolean;
  onCancel: () => void;
  onComplete: (scan: ScanComplete) => void;
  onUsePhotoMeasure: () => void;
};

const STEPS = [
  { key: 'takeoff', label: 'Takeoff', title: 'Measure the takeoff face' },
  { key: 'lip', label: 'Lip', title: 'How high is the lip?' },
  { key: 'landing', label: 'Landing', title: 'Gap to the landing' },
] as const;

/** Values used only on the web preview when a step was skipped. */
const PREVIEW_DEFAULTS_FT = { angle: 30, lip: 5, gap: 20, landing: 0, bikeLb: 230, riderLb: 170 };

function haversineMeters(a: Location.LocationObjectCoords, b: Location.LocationObjectCoords) {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

type StepperProps = {
  label: string;
  value: number | null;
  unit: string;
  step: number;
  min: number;
  max: number;
  start: number;
  decimals?: number;
  onChange: (value: number) => void;
  testID?: string;
};

function Stepper({ label, value, unit, step, min, max, start, decimals = 0, onChange, testID }: StepperProps) {
  const theme = useV2Theme();
  const [text, setText] = useState(value === null ? '' : value.toFixed(decimals));
  const [shownValue, setShownValue] = useState(value);
  if (shownValue !== value) {
    // Value changed from outside (buttons, slider): show it, but keep what the
    // rider is typing ("4." stays "4.") when it already parses to the value.
    setShownValue(value);
    if (!(value !== null && Number.parseFloat(text) === value)) {
      setText(value === null ? '' : value.toFixed(decimals));
    }
  }
  const clamp = (next: number) => Math.min(max, Math.max(min, Math.round(next / step) * step));
  const bump = (direction: 1 | -1) => onChange(clamp((value ?? start) + direction * step));
  return (
    <View style={styles.stepper}>
      <Text style={styles.stepperLabel}>{label}</Text>
      <View style={styles.stepperRow}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Less ${label}`} onPress={() => bump(-1)} style={styles.stepperButton}>
          <Ionicons name="remove" size={34} color={V2.white} />
        </TouchableOpacity>
        <View style={styles.stepperValueWrap}>
          <TextInput
            accessibilityLabel={`${label} in ${unit}`}
            value={text}
            placeholder="—"
            placeholderTextColor={V2.dim}
            keyboardType="numbers-and-punctuation"
            onChangeText={(next) => {
              setText(next);
              const parsed = Number.parseFloat(next);
              if (Number.isFinite(parsed)) onChange(Math.min(max, Math.max(min, parsed)));
            }}
            style={styles.stepperValue}
            testID={testID}
          />
          <Text style={styles.stepperUnit}>{unit}</Text>
        </View>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`More ${label}`} onPress={() => bump(1)} style={styles.stepperButton}>
          <Ionicons name="add" size={34} color={V2.white} />
        </TouchableOpacity>
      </View>
      <Slider
        accessibilityLabel={label}
        minimumValue={min}
        maximumValue={max}
        step={step}
        value={value ?? start}
        onValueChange={(next: number) => onChange(clamp(next))}
        minimumTrackTintColor={theme.accent}
        maximumTrackTintColor={V2.line}
        thumbTintColor={V2.white}
        style={styles.slider}
      />
    </View>
  );
}

export default function ScanFlow({
  metric,
  bikeWeight,
  riderWeight,
  previewNext,
  isCalculating,
  onCancel,
  onComplete,
  onUsePhotoMeasure,
}: ScanFlowProps) {
  const theme = useV2Theme();
  const d = metric ? 'm' : 'ft';
  const w = metric ? 'kg' : 'lb';
  const toUnit = (feet: number) => (metric ? Math.round(feet * 0.3048 * 10) / 10 : feet);

  const [step, setStep] = useState(0);
  const [error, setError] = useState('');
  const [angle, setAngle] = useState<number | null>(null);
  const [angleSource, setAngleSource] = useState<PointSource>('missing');
  const [lip, setLip] = useState<number | null>(null);
  const [gap, setGap] = useState<number | null>(null);
  const [gapSource, setGapSource] = useState<PointSource>('missing');
  const [landing, setLanding] = useState<number>(0);
  const [gpsAccuracyM, setGpsAccuracyM] = useState<number | null>(null);
  const [bike, setBike] = useState(bikeWeight);
  const [rider, setRider] = useState(riderWeight);

  // Accelerometer angle (phone laid on the takeoff face).
  const [sensing, setSensing] = useState(false);
  const [liveAngle, setLiveAngle] = useState<number | null>(null);
  const [stable, setStable] = useState(false);
  const history = useRef<number[]>([]);
  useEffect(() => {
    if (!sensing) return;
    history.current = [];
    Accelerometer.setUpdateInterval(100);
    const subscription = Accelerometer.addListener(({ x, y, z }) => {
      const pitch = Math.abs(Math.atan2(y, Math.sqrt(x * x + z * z)) * (180 / Math.PI));
      history.current.push(pitch);
      if (history.current.length > 20) history.current.shift();
      if (history.current.length >= 10) {
        const avg = history.current.reduce((sum, v) => sum + v, 0) / history.current.length;
        const variance = history.current.reduce((sum, v) => sum + (v - avg) ** 2, 0) / history.current.length;
        setLiveAngle(Math.round(avg));
        setStable(variance < 1);
      }
    });
    return () => subscription.remove();
  }, [sensing]);

  // GPS walk for the gap.
  const [lipFix, setLipFix] = useState<Location.LocationObject | null>(null);
  const [gpsBusy, setGpsBusy] = useState(false);
  const takeFix = async () => {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (permission.status !== 'granted') {
      throw new Error('Allow location to walk the gap, or slide the number instead.');
    }
    return Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Highest });
  };
  const markLip = async () => {
    setError('');
    setGpsBusy(true);
    try {
      setLipFix(await takeFix());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not get a GPS fix.');
    } finally {
      setGpsBusy(false);
    }
  };
  const markLanding = async () => {
    if (!lipFix) return;
    setError('');
    setGpsBusy(true);
    try {
      const fix = await takeFix();
      const meters = haversineMeters(lipFix.coords, fix.coords);
      const accuracy = Math.max(lipFix.coords.accuracy ?? 99, fix.coords.accuracy ?? 99);
      setGap(Math.round((metric ? meters : meters * 3.28084) * 10) / 10);
      setGapSource('gps');
      setGpsAccuracyM(accuracy);
      setLipFix(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not get a GPS fix.');
    } finally {
      setGpsBusy(false);
    }
  };

  const valueFor = (index: number) => (index === 0 ? angle : index === 1 ? lip : gap);

  const next = () => {
    setError('');
    if (valueFor(step) === null && !previewNext) {
      setError(
        step === 0 ? 'Set the takeoff angle first.' : step === 1 ? 'Set the lip height first.' : 'Set the gap first.'
      );
      return;
    }
    if (step < 2) {
      setSensing(false);
      setStep(step + 1);
      return;
    }
    finish();
  };

  const finish = () => {
    let bikeValue = Number.parseFloat(bike);
    let riderValue = Number.parseFloat(rider);
    if (!(bikeValue > 0) || !(riderValue > 0)) {
      if (!previewNext) {
        setError(`Add your bike and body weight (${w}) below.`);
        return;
      }
      bikeValue = bikeValue > 0 ? bikeValue : metric ? Math.round(PREVIEW_DEFAULTS_FT.bikeLb / 2.20462) : PREVIEW_DEFAULTS_FT.bikeLb;
      riderValue = riderValue > 0 ? riderValue : metric ? Math.round(PREVIEW_DEFAULTS_FT.riderLb / 2.20462) : PREVIEW_DEFAULTS_FT.riderLb;
    }
    const input: JumpCalculationInput = {
      ramp_angle: angle ?? PREVIEW_DEFAULTS_FT.angle,
      ramp_height: lip ?? toUnit(PREVIEW_DEFAULTS_FT.lip),
      gap_distance: gap ?? toUnit(PREVIEW_DEFAULTS_FT.gap),
      landing_height: landing,
      bike_weight: bikeValue,
      rider_weight: riderValue,
      unit_system: metric ? 'metric' : 'imperial',
    };
    if (!(input.ramp_angle > 0 && input.ramp_angle < 90) || !(input.gap_distance > 0)) {
      setError('Angle must be 1–89° and the gap above 0.');
      return;
    }
    onComplete({
      input,
      sources: {
        takeoff: angle === null ? 'missing' : angleSource,
        lip: lip === null ? 'missing' : 'manual',
        landing: gap === null ? 'missing' : gapSource,
      },
      gpsAccuracyM: gapSource === 'gps' ? gpsAccuracyM : null,
    });
  };

  const back = () => {
    setError('');
    setSensing(false);
    if (step === 0) onCancel();
    else setStep(step - 1);
  };

  const weightsMissing = !(Number.parseFloat(bikeWeight) > 0) || !(Number.parseFloat(riderWeight) > 0);

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <V2Header onBack={back} title="Scan jump" />

      <View style={styles.progressCard}>
        <Text style={styles.stepCount}>Step {step + 1} of 3</Text>
        <Text style={styles.stepTitle}>{STEPS[step].title}</Text>
        <View style={styles.dots}>
          {STEPS.map((item, index) => {
            const done = valueFor(index) !== null;
            const current = index === step;
            return (
              <TouchableOpacity
                key={item.key}
                accessibilityRole="button"
                accessibilityLabel={`${item.label}${done ? ', done' : ''}`}
                accessibilityState={{ selected: current }}
                onPress={() => {
                  setSensing(false);
                  setStep(index);
                }}
                style={styles.dotItem}
              >
                <View style={[styles.dot, done && styles.dotDone, current && !done && [styles.dotCurrent, { borderColor: theme.accentInk }]]}>
                  {done ? <Ionicons name="checkmark" size={18} color={V2.black} /> : null}
                </View>
                <Text style={[styles.dotLabel, (done || current) && styles.dotLabelOn]}>{item.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {step === 0 && (
          <>
            <Text style={styles.help}>
              Lay your phone flat on the takeoff face, screen up, top of the phone pointing up the ramp.
            </Text>
            {Platform.OS !== 'web' ? (
              sensing ? (
                <View style={styles.sensorCard}>
                  <Text style={styles.sensorValue}>{liveAngle ?? '--'}°</Text>
                  <Text style={[styles.sensorStatus, stable && { color: V2.hold }]}>
                    {stable ? 'Steady — lock it in' : 'Hold still…'}
                  </Text>
                  <TouchableOpacity
                    accessibilityRole="button"
                    disabled={!stable || liveAngle === null}
                    onPress={() => {
                      if (liveAngle === null) return;
                      setAngle(Math.min(89, Math.max(1, liveAngle)));
                      setAngleSource('sensor');
                      setSensing(false);
                    }}
                    style={[styles.bigAction, (!stable || liveAngle === null) && styles.bigActionOff]}
                  >
                    <Text style={styles.bigActionText}>LOCK ANGLE</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <TouchableOpacity accessibilityRole="button" onPress={() => setSensing(true)} style={styles.bigAction}>
                  <Ionicons name="phone-portrait-outline" size={26} color={V2.white} />
                  <Text style={styles.bigActionText}>MEASURE WITH PHONE</Text>
                </TouchableOpacity>
              )
            ) : (
              <Text style={styles.webNote}>Angle sensor works in the phone app. On this screen, slide or type it.</Text>
            )}
            <Stepper
              label="Face angle"
              value={angle}
              unit="°"
              step={1}
              min={1}
              max={89}
              start={25}
              onChange={(value) => {
                setAngle(value);
                setAngleSource('manual');
              }}
              testID="scan-angle"
            />
          </>
        )}

        {step === 1 && (
          <>
            <Text style={styles.help}>Height of the lip above the ground you ride up from. Pace it off or use a tape.</Text>
            <Stepper
              label="Lip height"
              value={lip}
              unit={d}
              step={metric ? 0.1 : 0.5}
              min={0}
              max={metric ? 10 : 30}
              start={metric ? 1.5 : 5}
              decimals={1}
              onChange={setLip}
              testID="scan-lip"
            />
            <TouchableOpacity accessibilityRole="button" onPress={onUsePhotoMeasure} style={styles.textLink}>
              <Text style={styles.textLinkLabel}>Measure from a photo instead (credit card for scale)</Text>
            </TouchableOpacity>
          </>
        )}

        {step === 2 && (
          <>
            <Text style={styles.help}>Walk it: stand on the lip and mark, walk to where you will land and mark again.</Text>
            <TouchableOpacity
              accessibilityRole="button"
              disabled={gpsBusy}
              onPress={() => void (lipFix ? markLanding() : markLip())}
              style={[styles.bigAction, lipFix && { backgroundColor: V2.hold }]}
            >
              {gpsBusy ? (
                <ActivityIndicator color={V2.white} />
              ) : (
                <Text style={[styles.bigActionText, lipFix && { color: V2.black }]}>
                  {lipFix ? 'MARK LANDING' : 'MARK LIP (GPS)'}
                </Text>
              )}
            </TouchableOpacity>
            {lipFix && (
              <Text style={styles.webNote}>
                Lip marked (±{Math.round((lipFix.coords.accuracy ?? 0) * (metric ? 1 : 3.28084))} {d}). Walk to the landing.
              </Text>
            )}
            {gapSource === 'gps' && gpsAccuracyM !== null && (
              <Text style={[styles.webNote, gpsAccuracyM > 6 && { color: V2.alert }]}>
                GPS gap ±{Math.round(gpsAccuracyM * (metric ? 1 : 3.28084))} {d}
                {gpsAccuracyM > 6 ? ' — too rough, a tape is better' : ''}
              </Text>
            )}
            <Stepper
              label="Gap"
              value={gap}
              unit={d}
              step={metric ? 0.5 : 1}
              min={0}
              max={metric ? 30 : 100}
              start={metric ? 6 : 20}
              onChange={(value) => {
                setGap(value);
                setGapSource('manual');
                setGpsAccuracyM(null);
              }}
              testID="scan-gap"
            />
            <Stepper
              label="Landing vs. lip (− lower, + higher)"
              value={landing}
              unit={d}
              step={metric ? 0.1 : 0.5}
              min={metric ? -10 : -30}
              max={metric ? 10 : 30}
              start={0}
              decimals={1}
              onChange={setLanding}
            />
            {weightsMissing && (
              <View style={styles.weights}>
                <Text style={styles.stepperLabel}>Your weights (body weight is remembered)</Text>
                <View style={styles.weightRow}>
                  <TextInput
                    accessibilityLabel={`Bike weight in ${w}`}
                    value={bike}
                    onChangeText={setBike}
                    placeholder={`Bike ${w}`}
                    placeholderTextColor={V2.dim}
                    keyboardType="decimal-pad"
                    style={styles.weightInput}
                  />
                  <TextInput
                    accessibilityLabel={`Body weight with gear in ${w}`}
                    value={rider}
                    onChangeText={setRider}
                    placeholder={`You + gear ${w}`}
                    placeholderTextColor={V2.dim}
                    keyboardType="decimal-pad"
                    style={styles.weightInput}
                  />
                </View>
              </View>
            )}
          </>
        )}

        {!!error && (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        )}
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={step === 2 ? 'Get target speed' : 'Next step'}
          onPress={next}
          disabled={isCalculating}
          style={[styles.nextButton, { backgroundColor: theme.accent }]}
          testID="scan-next"
        >
          {isCalculating ? (
            <ActivityIndicator color={theme.onAccent} />
          ) : (
            <Text style={[styles.nextText, { color: theme.onAccent }]}>{step === 2 ? 'GET TARGET SPEED' : 'NEXT'}</Text>
          )}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: V2.bg },
  progressCard: {
    marginHorizontal: 18,
    padding: 18,
    borderRadius: RADIUS.card,
    backgroundColor: V2.black,
    borderWidth: 1,
    borderColor: V2.line,
    gap: 4,
  },
  stepCount: { color: V2.muted, fontSize: 15, fontWeight: '800' },
  stepTitle: { color: V2.white, fontSize: 26, fontWeight: '900' },
  dots: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
  dotItem: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 },
  dot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: V2.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotDone: { backgroundColor: V2.hold, borderColor: V2.hold },
  dotCurrent: { borderColor: V2.white, borderWidth: 3 },
  dotLabel: { color: V2.muted, fontSize: 17, fontWeight: '800' },
  dotLabelOn: { color: V2.white },
  body: { padding: 18, gap: 16, paddingBottom: 32 },
  help: { color: V2.muted, fontSize: 17, lineHeight: 24, fontWeight: '500' },
  webNote: { color: V2.muted, fontSize: 15, fontWeight: '600' },
  sensorCard: { alignItems: 'center', gap: 8, padding: 18, borderRadius: RADIUS.card, backgroundColor: V2.surface },
  sensorValue: { color: V2.white, fontSize: 72, fontWeight: '800', fontFamily: MONO },
  sensorStatus: { color: V2.muted, fontSize: 17, fontWeight: '800' },
  bigAction: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    gap: 10,
    minHeight: 76,
    borderRadius: RADIUS.button,
    backgroundColor: V2.surface2,
    borderWidth: 2,
    borderColor: V2.line,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  bigActionOff: { opacity: 0.45 },
  bigActionText: { color: V2.white, fontSize: 20, fontWeight: '900', letterSpacing: 0.5 },
  stepper: { gap: 8, padding: 16, borderRadius: RADIUS.card, backgroundColor: V2.surface },
  stepperLabel: { color: V2.muted, fontSize: 15, fontWeight: '800' },
  stepperRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepperButton: {
    width: MIN_TAP + 8,
    height: MIN_TAP + 8,
    borderRadius: 20,
    backgroundColor: V2.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperValueWrap: { flex: 1, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 6 },
  stepperValue: {
    minWidth: 90,
    color: V2.white,
    fontSize: 48,
    fontWeight: '800',
    fontFamily: MONO,
    textAlign: 'center',
    paddingVertical: 4,
  },
  stepperUnit: { color: V2.muted, fontSize: 22, fontWeight: '700' },
  slider: { height: 48 },
  textLink: { minHeight: MIN_TAP, justifyContent: 'center' },
  textLinkLabel: { color: V2.muted, fontSize: 16, fontWeight: '700', textDecorationLine: 'underline' },
  weights: { gap: 8, padding: 16, borderRadius: RADIUS.card, backgroundColor: V2.surface },
  weightRow: { flexDirection: 'row', gap: 10 },
  weightInput: {
    flex: 1,
    minHeight: MIN_TAP,
    borderRadius: 16,
    backgroundColor: V2.surface2,
    color: V2.white,
    fontSize: 20,
    fontWeight: '800',
    paddingHorizontal: 14,
  },
  error: { color: V2.slower, fontSize: 17, fontWeight: '800' },
  footer: { paddingHorizontal: 18, paddingBottom: 14, paddingTop: 6, backgroundColor: V2.bg },
  nextButton: {
    minHeight: 80,
    borderRadius: RADIUS.button,
    backgroundColor: V2.red,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextText: { color: V2.white, fontSize: 26, fontWeight: '900', letterSpacing: 1 },
});
