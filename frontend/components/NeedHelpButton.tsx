import React from 'react';
import { StyleSheet, TouchableOpacity, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AccessibilityText as Text } from '@/lib/accessibilityMode';
import { RACING_FONT, RACING_THEME } from '@/lib/appTheme';

type NeedHelpButtonProps = {
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
};

/** High-contrast, labeled replacement for the old tiny "?" guide icon. */
export default function NeedHelpButton({ onPress, style }: NeedHelpButtonProps) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel="Need help?"
      accessibilityHint="Opens the quick guide"
      onPress={onPress}
      style={[styles.button, style]}
      hitSlop={6}
      testID="need-help-button"
    >
      <Ionicons name="help-buoy" size={18} color={RACING_THEME.black} />
      <Text style={styles.text} numberOfLines={1}>
        NEED HELP?
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 44,
    paddingHorizontal: 12,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: RACING_THEME.primary,
    backgroundColor: RACING_THEME.text,
  },
  text: {
    color: RACING_THEME.black,
    fontFamily: RACING_FONT.display,
    fontSize: 21,
    lineHeight: 25,
  },
});
