import { useEffect } from 'react';
import { Platform } from 'react-native';
import { Accelerometer } from 'expo-sensors';

/**
 * Crash detection while Pocket Mode runs (phone app only; off on web).
 *
 * UNTESTED HEURISTIC — thresholds are guesses, not tuned on real crashes:
 *  1. a spike above IMPACT_G (total acceleration, in g), then
 *  2. STILL_WINDOW_MS of the phone lying still (|a| within ±STILL_TOLERANCE_G
 *     of 1 g for at least STILL_RATIO of samples).
 * Most phone accelerometers clip around 8–16 g, so IMPACT_G is set below that.
 */
export const IMPACT_G = 6;
const STILL_WINDOW_MS = 6000;
const STILL_TOLERANCE_G = 0.2;
const STILL_RATIO = 0.85;
const SAMPLE_MS = 50;

/** `onImpact` should be stable (useCallback), or the sensor re-subscribes. */
export function useImpactDetector(enabled: boolean, onImpact: (peakG: number) => void) {
  useEffect(() => {
    if (!enabled || Platform.OS === 'web') return;
    let spike: { at: number; peak: number; samples: number; still: number } | null = null;
    let fired = false;
    Accelerometer.setUpdateInterval(SAMPLE_MS);
    const subscription = Accelerometer.addListener(({ x, y, z }) => {
      if (fired) return;
      const g = Math.sqrt(x * x + y * y + z * z);
      const now = Date.now();
      if (g >= IMPACT_G) {
        spike = { at: now, peak: Math.max(g, spike?.peak ?? 0), samples: 0, still: 0 };
        return;
      }
      if (!spike) return;
      // Ignore the first second after the hit (bike and rider still tumbling).
      if (now - spike.at < 1000) return;
      spike.samples += 1;
      if (Math.abs(g - 1) <= STILL_TOLERANCE_G) spike.still += 1;
      if (now - spike.at >= 1000 + STILL_WINDOW_MS) {
        if (spike.samples > 0 && spike.still / spike.samples >= STILL_RATIO) {
          fired = true;
          onImpact(spike.peak);
        }
        spike = null;
      }
    });
    return () => subscription.remove();
  }, [enabled, onImpact]);
}
