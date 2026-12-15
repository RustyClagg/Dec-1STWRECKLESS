/**
 * Accent color schemes (picked with the palette button).
 *
 * A scheme only recolors the "brand" accent: the big primary buttons, the active
 * tab, progress bars and small accent text. Safety colors never change with the
 * scheme: SOS / CALL 911 / crash screen red, ALERT RIDERS amber, Pocket Mode
 * FASTER blue / HOLD green / SLOWER red and the confidence colors stay in V2.
 *
 * Contrast (WCAG): `onAccent` on `accent` and `accentInk` on the app background
 * (#0A0A0C) are all >= 4.5:1 (checked when the schemes were picked, Dec 2026).
 */
export type ColorSchemeId =
  | 'racing-red'
  | 'sunset-orange'
  | 'sunshine-yellow'
  | 'lime'
  | 'emerald'
  | 'mint-teal'
  | 'sky-blue'
  | 'royal-blue'
  | 'indigo'
  | 'purple'
  | 'hot-pink'
  | 'high-contrast';

export type ColorScheme = {
  id: ColorSchemeId;
  name: string;
  /** Fill for primary buttons, the scan button, progress bars. */
  accent: string;
  /** Text / icon color drawn on top of `accent`. */
  onAccent: string;
  /** Accent used as text or an icon on the dark background (lighter where needed). */
  accentInk: string;
  /** Translucent accent for rings and soft borders. */
  accentRing: string;
  accentRingSoft: string;
  /** Brighter, higher-contrast text everywhere (the old eye-button mode). */
  highContrast: boolean;
};

function ring(hex: string, alpha: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

function scheme(
  id: ColorSchemeId,
  name: string,
  accent: string,
  onAccent: string,
  accentInk: string = accent,
  highContrast = false
): ColorScheme {
  return { id, name, accent, onAccent, accentInk, accentRing: ring(accent, 0.45), accentRingSoft: ring(accent, 0.22), highContrast };
}

export const COLOR_SCHEMES: readonly ColorScheme[] = [
  scheme('racing-red', 'Racing Red', '#E81010', '#FFFFFF', '#FF4D4D'),
  scheme('sunset-orange', 'Sunset Orange', '#FF7A1A', '#000000'),
  scheme('sunshine-yellow', 'Sunshine Yellow', '#FFD60A', '#000000'),
  scheme('lime', 'Lime', '#A3E635', '#000000'),
  scheme('emerald', 'Emerald Green', '#10B981', '#000000'),
  scheme('mint-teal', 'Mint Teal', '#2DD4BF', '#000000'),
  scheme('sky-blue', 'Sky Blue', '#38BDF8', '#000000'),
  scheme('royal-blue', 'Royal Blue', '#2563EB', '#FFFFFF', '#6B9BFF'),
  scheme('indigo', 'Indigo', '#4F46E5', '#FFFFFF', '#8B85FF'),
  scheme('purple', 'Purple', '#9333EA', '#FFFFFF', '#C084FC'),
  scheme('hot-pink', 'Hot Pink', '#FF3D8B', '#000000'),
  scheme('high-contrast', 'High Contrast', '#FFFFFF', '#000000', '#FFFFFF', true),
] as const;

export const DEFAULT_SCHEME_ID: ColorSchemeId = 'racing-red';

export function getColorScheme(id: string | null | undefined): ColorScheme {
  return COLOR_SCHEMES.find((s) => s.id === id) ?? COLOR_SCHEMES[0];
}

export function nextColorSchemeId(id: ColorSchemeId): ColorSchemeId {
  const i = COLOR_SCHEMES.findIndex((s) => s.id === id);
  return COLOR_SCHEMES[(i + 1) % COLOR_SCHEMES.length].id;
}
