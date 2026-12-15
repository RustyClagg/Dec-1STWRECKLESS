import { Platform } from 'react-native';
import { useColorScheme } from '@/lib/accessibilityMode';

/**
 * Wreck-Less v2 design tokens ("senior-dev" redesign).
 *
 * High contrast on near-black, one loud red for the primary action and SOS,
 * and three state colors that only ever mean one thing:
 *   hold (green) = you are in the target window
 *   faster (blue) = speed up
 *   slower (red)  = back off
 *   alert (amber) = notify other riders
 */
export const V2 = {
  bg: '#0A0A0C',
  surface: '#18181C',
  surface2: '#24242A',
  line: '#34343C',
  red: '#E81010',
  white: '#FFFFFF',
  black: '#000000',
  muted: '#A0A0AA',
  dim: '#69696F',
  hold: '#16C864',
  faster: '#3C8CFF',
  slower: '#FF4848',
  alert: '#FFB000',
  holdSoft: '#0F3F26',
  holdInk: '#9BE8BE',
  alertSoft: '#3A2A00',
  crashBg: '#140000',
  crashInk: '#F3A3A3',
} as const;

/** Minimum tap target: works with motocross gloves on. */
export const MIN_TAP = 64;

export const RADIUS = {
  card: 20,
  pill: 999,
  button: 26,
} as const;

/** Monospace for speeds, so digits do not jump around as they change. */
export const MONO = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace',
});

export const TYPE = {
  hero: { fontSize: 40, fontWeight: '900' as const, color: V2.white, letterSpacing: -0.5 },
  title: { fontSize: 28, fontWeight: '900' as const, color: V2.white },
  body: { fontSize: 17, fontWeight: '600' as const, color: V2.white },
  sub: { fontSize: 15, fontWeight: '500' as const, color: V2.muted },
  kicker: { fontSize: 13, fontWeight: '900' as const, color: V2.dim, letterSpacing: 1.2 },
};

/**
 * Theme-context driven accent. Use for primary buttons, the active tab, progress
 * and small accent text. `V2.red`, `V2.hold`, `V2.faster`, `V2.slower`, `V2.alert`
 * and the crash colors are safety colors and must NOT be swapped for the accent.
 */
export function useV2Theme() {
  const scheme = useColorScheme();
  return {
    ...V2,
    accent: scheme.accent,
    onAccent: scheme.onAccent,
    accentInk: scheme.accentInk,
    accentRing: scheme.accentRing,
    accentRingSoft: scheme.accentRingSoft,
    schemeId: scheme.id,
    schemeName: scheme.name,
    highContrast: scheme.highContrast,
  };
}
