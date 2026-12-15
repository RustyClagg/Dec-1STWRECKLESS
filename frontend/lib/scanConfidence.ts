import { calculateJumpLocally, type JumpCalculationInput } from './appSupport';

/**
 * Scan confidence: decides whether Pocket Mode is allowed to run.
 *
 * HEURISTIC, not a calibrated model. It answers two questions:
 *  1. Did all three points (takeoff, lip, landing) get a real value?
 *  2. How much would the target speed move if each value were off by a
 *     typical error for the way it was captured?
 * The second number is shown as "error ±X". Typical errors used below are
 * reasonable guesses, not measured from field data.
 */
export type PointSource = 'sensor' | 'manual' | 'gps' | 'missing';

export interface ScanSources {
  takeoff: PointSource; // ramp angle
  lip: PointSource; // lip height
  landing: PointSource; // gap distance (+ landing height difference)
}

export interface ScanConfidence {
  level: 'high' | 'low';
  /** Estimated +/- on the target speed, in the result's speed unit. */
  error: number;
  unit: 'mph' | 'km/h';
  lockedCount: number;
  reasons: string[];
}

/** Above this, a GPS-walked gap is too rough to trust (meters). */
export const GPS_GAP_MAX_ACCURACY_M = 6;
/** Above this speed spread, confidence is low (mph; scaled for km/h). */
const MAX_ERROR_MPH = 3;

function speedOf(input: JumpCalculationInput) {
  try {
    const result = calculateJumpLocally(input);
    return input.unit_system === 'metric' ? result.required_speed_kph : result.required_speed_mph;
  } catch {
    return null;
  }
}

export function assessScan(
  input: JumpCalculationInput,
  sources: ScanSources,
  gpsAccuracyM: number | null
): ScanConfidence {
  const metric = input.unit_system === 'metric';
  const unit = metric ? 'km/h' : 'mph';
  const reasons: string[] = [];
  const points: [keyof ScanSources, string][] = [
    ['takeoff', 'Takeoff angle'],
    ['lip', 'Lip height'],
    ['landing', 'Landing gap'],
  ];
  let lockedCount = 0;
  for (const [key, label] of points) {
    if (sources[key] === 'missing') {
      reasons.push(`${label} not measured`);
    } else {
      lockedCount += 1;
    }
  }

  if (sources.landing === 'gps') {
    if (gpsAccuracyM === null) {
      reasons.push('GPS accuracy unknown for the gap');
    } else if (gpsAccuracyM > GPS_GAP_MAX_ACCURACY_M) {
      const shown = metric ? `±${Math.round(gpsAccuracyM)} m` : `±${Math.round(gpsAccuracyM * 3.28084)} ft`;
      reasons.push(`GPS too rough for the gap (${shown})`);
    }
  }

  // Typical capture errors (guesses): sensor angle ±1°, typed angle ±2°;
  // typed distances ±4%; GPS gap = two fixes, each ± accuracy.
  const angleErr = sources.takeoff === 'sensor' ? 1 : 2;
  const toUnit = (meters: number) => (metric ? meters : meters * 3.28084);
  const gapErr =
    sources.landing === 'gps'
      ? toUnit(Math.SQRT2 * (gpsAccuracyM ?? 10))
      : Math.max(input.gap_distance * 0.04, metric ? 0.1 : 0.3);
  const lipErr = Math.max(input.ramp_height * 0.08, metric ? 0.05 : 0.15);

  const base = speedOf(input);
  let error = 0;
  if (base !== null) {
    const deltas = [
      speedOf({ ...input, ramp_angle: Math.min(89, input.ramp_angle + angleErr) }),
      speedOf({ ...input, gap_distance: input.gap_distance + gapErr }),
      speedOf({ ...input, ramp_height: input.ramp_height + lipErr }),
    ].map((value) => (value === null ? 0 : value - base));
    error = Math.sqrt(deltas.reduce((sum, delta) => sum + delta * delta, 0));
  }
  error = Math.round(error * 10) / 10;

  const maxError = metric ? MAX_ERROR_MPH * 1.609 : MAX_ERROR_MPH;
  if (error > maxError) {
    reasons.push(`Speed could be off by ±${error} ${unit}`);
  }

  return {
    level: reasons.length === 0 ? 'high' : 'low',
    error,
    unit,
    lockedCount,
    reasons,
  };
}
