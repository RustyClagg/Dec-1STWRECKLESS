import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  Text as NativeText,
  TextInput as NativeTextInput,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  View,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { RACING_THEME } from '@/lib/appTheme';
import {
  COLOR_SCHEMES,
  DEFAULT_SCHEME_ID,
  getColorScheme,
  nextColorSchemeId,
  type ColorScheme,
  type ColorSchemeId,
} from '@/lib/colorSchemes';

const LEGACY_HIGH_CONTRAST_STORAGE_KEY = 'wreckless_high_contrast_mode_v1';
const COLOR_SCHEME_STORAGE_KEY = 'wreckless_color_scheme_v1';

type AccessibilityModeContextValue = {
  /** Brighter text everywhere. True only for the High Contrast scheme. */
  highContrast: boolean;
  /** Cycles to the next color scheme (kept for older callers). */
  toggleHighContrast: () => void;
  scheme: ColorScheme;
  setSchemeId: (id: ColorSchemeId) => void;
  cycleScheme: () => void;
  /** Bumps on every user change, so the toast knows when to show. */
  changeCount: number;
};

const AccessibilityModeContext = createContext<AccessibilityModeContextValue>({
  highContrast: false,
  toggleHighContrast: () => {},
  scheme: getColorScheme(DEFAULT_SCHEME_ID),
  setSchemeId: () => {},
  cycleScheme: () => {},
  changeCount: 0,
});

export function AccessibilityModeProvider({ children }: PropsWithChildren) {
  const [schemeId, setSchemeIdState] = useState<ColorSchemeId>(DEFAULT_SCHEME_ID);
  const [changeCount, setChangeCount] = useState(0);

  useEffect(() => {
    let isMounted = true;
    AsyncStorage.multiGet([COLOR_SCHEME_STORAGE_KEY, LEGACY_HIGH_CONTRAST_STORAGE_KEY])
      .then((pairs) => {
        if (!isMounted) return;
        const stored = pairs[0]?.[1];
        const legacyHighContrast = pairs[1]?.[1] === 'true';
        if (stored) {
          setSchemeIdState(getColorScheme(stored).id);
        } else if (legacyHighContrast) {
          // Riders who had the old eye button on keep their high-contrast view.
          setSchemeIdState('high-contrast');
        }
      })
      .catch((error: unknown) => {
        console.error('Could not load color scheme preference:', error);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const setSchemeId = useCallback((id: ColorSchemeId) => {
    setSchemeIdState(id);
    setChangeCount((n) => n + 1);
    AsyncStorage.setItem(COLOR_SCHEME_STORAGE_KEY, id).catch((error: unknown) => {
      console.error('Could not save color scheme preference:', error);
    });
  }, []);

  const cycleScheme = useCallback(() => {
    setSchemeId(nextColorSchemeId(schemeId));
  }, [schemeId, setSchemeId]);

  const value = useMemo<AccessibilityModeContextValue>(() => {
    const scheme = getColorScheme(schemeId);
    return {
      highContrast: scheme.highContrast,
      toggleHighContrast: cycleScheme,
      scheme,
      setSchemeId,
      cycleScheme,
      changeCount,
    };
  }, [schemeId, cycleScheme, setSchemeId, changeCount]);

  return (
    <AccessibilityModeContext.Provider value={value}>{children}</AccessibilityModeContext.Provider>
  );
}

/** Current accent scheme. Use for primary buttons, active tab, progress. Never for safety colors. */
export function useColorScheme() {
  return useContext(AccessibilityModeContext).scheme;
}

export function useAccessibilityMode() {
  return useContext(AccessibilityModeContext);
}

/**
 * Black text is only ever drawn on a bright fill (an accent button, the HOLD cue).
 * High Contrast must not turn it white, or it disappears into the fill.
 */
function isInkOnBrightFill(style: TextProps['style']) {
  const color = StyleSheet.flatten(style)?.color;
  return typeof color === 'string' && ['#000', '#000000', 'black'].includes(color.toLowerCase());
}

export function AccessibilityText(props: TextProps) {
  const { highContrast } = useAccessibilityMode();
  const { style, ...textProps } = props;
  return (
    <NativeText
      {...textProps}
      style={highContrast && !isInkOnBrightFill(style) ? [style, styles.highContrastText] : style}
    />
  );
}

export function AccessibilityTextInput(props: TextInputProps) {
  const { highContrast } = useAccessibilityMode();
  const { placeholderTextColor, style, ...inputProps } = props;
  return (
    <NativeTextInput
      {...inputProps}
      placeholderTextColor={highContrast ? '#E6E6E6' : placeholderTextColor}
      style={highContrast ? [style, styles.highContrastInput] : style}
    />
  );
}

type AccessibilityModeButtonProps = {
  style?: StyleProp<ViewStyle>;
};

/** Palette button: each tap switches to the next color scheme. */
export function AccessibilityModeButton({ style }: AccessibilityModeButtonProps) {
  const { scheme, cycleScheme } = useAccessibilityMode();
  const next = getColorScheme(nextColorSchemeId(scheme.id));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Color scheme: ${scheme.name}. Tap for ${next.name}.`}
      accessibilityHint="Changes the app's accent color. High Contrast makes text brighter."
      onPress={cycleScheme}
      style={[styles.toggleButton, { borderColor: scheme.accentInk }, style]}
      hitSlop={6}
      testID="color-scheme-button"
    >
      <Ionicons name="color-palette" size={22} color={scheme.accentInk} />
    </Pressable>
  );
}

/** Row of round swatches (like the watch app grid) to jump straight to a scheme. */
export function ColorSchemePicker({ style }: { style?: StyleProp<ViewStyle> }) {
  const { scheme, setSchemeId } = useAccessibilityMode();
  return (
    <View style={[styles.pickerWrap, style]} accessibilityRole="radiogroup" testID="color-scheme-picker">
      {COLOR_SCHEMES.map((option) => {
        const selected = option.id === scheme.id;
        return (
          <Pressable
            key={option.id}
            accessibilityRole="radio"
            accessibilityLabel={option.name}
            accessibilityState={{ selected }}
            onPress={() => setSchemeId(option.id)}
            hitSlop={4}
            style={[styles.swatchHit, selected && { borderColor: option.accent }]}
          >
            <View style={[styles.swatch, { backgroundColor: option.accent }]}>
              {selected ? <Ionicons name="checkmark" size={22} color={option.onAccent} /> : null}
              {option.highContrast && !selected ? (
                <NativeText style={styles.swatchHc}>A</NativeText>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Brief "Sky Blue" label after the scheme changes. Mount once near the app root. */
export function ColorSchemeToast() {
  const { scheme, changeCount } = useAccessibilityMode();
  const opacity = useRef(new Animated.Value(0)).current;
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (changeCount === 0) return;
    setVisible(true);
    opacity.stopAnimation();
    opacity.setValue(1);
    const anim = Animated.sequence([
      Animated.delay(1100),
      Animated.timing(opacity, { toValue: 0, duration: 350, useNativeDriver: false }),
    ]);
    anim.start(({ finished }) => {
      if (finished) setVisible(false);
    });
    return () => anim.stop();
  }, [changeCount, opacity]);

  if (!visible) return null;
  return (
    <Animated.View pointerEvents="none" style={[styles.toastWrap, { opacity }]}>
      <View
        style={[styles.toast, { backgroundColor: scheme.accent }]}
        accessibilityLiveRegion="polite"
        accessibilityLabel={`Color scheme ${scheme.name}`}
        testID="color-scheme-toast"
      >
        <Ionicons name="color-palette" size={18} color={scheme.onAccent} />
        <NativeText style={[styles.toastText, { color: scheme.onAccent }]}>{scheme.name}</NativeText>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  highContrastText: {
    color: '#FFFFFF',
    textShadowColor: '#000000',
    textShadowRadius: 1,
  },
  highContrastInput: {
    color: '#FFFFFF',
  },
  toggleButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: RACING_THEME.border,
    borderRadius: 10,
    backgroundColor: RACING_THEME.surface,
  },
  pickerWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  swatchHit: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 3,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatch: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchHc: { color: '#000000', fontSize: 18, fontWeight: '900' },
  toastWrap: {
    position: 'absolute',
    top: 70,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 9999,
    elevation: 20,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
  },
  toastText: { fontSize: 17, fontWeight: '900', letterSpacing: 0.3 },
});
