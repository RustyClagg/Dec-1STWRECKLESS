import { Platform, Vibration } from 'react-native';
import * as Haptics from 'expo-haptics';

export type PocketCue = 'FASTER' | 'HOLD IT' | 'SLOWER';

/**
 * A vibration per Pocket Mode cue, so the rider can feel it over a loud
 * engine. Patterns are [wait, buzz, wait, buzz, ...] in ms:
 *   FASTER = short-short-LONG (rising), HOLD = one steady buzz,
 *   SLOWER = LONG-short-short (falling).
 * iOS ignores vibration patterns, so it gets Haptics taps instead. On web
 * this uses navigator.vibrate where the browser supports it.
 */
const PATTERNS: Record<PocketCue, number[]> = {
  FASTER: [0, 70, 90, 70, 90, 260],
  'HOLD IT': [0, 320],
  SLOWER: [0, 260, 90, 70, 90, 70],
};

export function cueFeedback(cue: PocketCue) {
  try {
    if (Platform.OS === 'ios') {
      const taps = cue === 'HOLD IT' ? 1 : 3;
      for (let i = 0; i < taps; i += 1) {
        setTimeout(() => {
          void Haptics.impactAsync(
            cue === 'SLOWER' && i === 0
              ? Haptics.ImpactFeedbackStyle.Heavy
              : cue === 'FASTER' && i === taps - 1
                ? Haptics.ImpactFeedbackStyle.Heavy
                : Haptics.ImpactFeedbackStyle.Medium
          ).catch(() => {});
        }, i * 160);
      }
      return;
    }
    Vibration.vibrate(PATTERNS[cue]);
  } catch {
    // Vibration is a nice-to-have; voice cues still run.
  }
}
