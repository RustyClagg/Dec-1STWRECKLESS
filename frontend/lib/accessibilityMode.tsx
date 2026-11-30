import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type PropsWithChildren,
} from 'react';
import {
  Pressable,
  StyleSheet,
  Text as NativeText,
  TextInput as NativeTextInput,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { RACING_THEME } from '@/lib/appTheme';

const ACCESSIBILITY_MODE_STORAGE_KEY = 'wreckless_high_contrast_mode_v1';

type AccessibilityModeContextValue = {
  highContrast: boolean;
  toggleHighContrast: () => void;
};

const AccessibilityModeContext = createContext<AccessibilityModeContextValue>({
  highContrast: false,
  toggleHighContrast: () => {},
});

export function AccessibilityModeProvider({ children }: PropsWithChildren) {
  const [highContrast, setHighContrast] = useState(false);

  useEffect(() => {
    let isMounted = true;
    AsyncStorage.getItem(ACCESSIBILITY_MODE_STORAGE_KEY)
      .then((storedValue) => {
        if (isMounted) {
          setHighContrast(storedValue === 'true');
        }
      })
      .catch((error: unknown) => {
        console.error('Could not load high-contrast display preference:', error);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const toggleHighContrast = useCallback(() => {
    const nextValue = !highContrast;
    setHighContrast(nextValue);
    AsyncStorage.setItem(ACCESSIBILITY_MODE_STORAGE_KEY, String(nextValue)).catch(
      (error: unknown) => {
        console.error('Could not save high-contrast display preference:', error);
      }
    );
  }, [highContrast]);

  return (
    <AccessibilityModeContext.Provider value={{ highContrast, toggleHighContrast }}>
      {children}
    </AccessibilityModeContext.Provider>
  );
}

export function useAccessibilityMode() {
  return useContext(AccessibilityModeContext);
}

export function AccessibilityText(props: TextProps) {
  const { highContrast } = useAccessibilityMode();
  const { style, ...textProps } = props;
  return (
    <NativeText
      {...textProps}
      style={highContrast ? [style, styles.highContrastText] : style}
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

export function AccessibilityModeButton({ style }: AccessibilityModeButtonProps) {
  const { highContrast, toggleHighContrast } = useAccessibilityMode();
  const accessibilityLabel = highContrast
    ? 'Turn off high-contrast display'
    : 'Turn on high-contrast display';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint="Switch to brighter, higher-contrast text for easier reading"
      accessibilityState={{ checked: highContrast }}
      onPress={toggleHighContrast}
      style={[styles.toggleButton, highContrast && styles.toggleButtonActive, style]}
      hitSlop={6}
    >
      <Ionicons
        name={highContrast ? 'eye' : 'eye-outline'}
        size={21}
        color={highContrast ? '#FFE65C' : RACING_THEME.textSecondary}
      />
    </Pressable>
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
  toggleButtonActive: {
    borderColor: '#FFE65C',
    backgroundColor: '#111316',
  },
});
