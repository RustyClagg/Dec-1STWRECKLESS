import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AccessibilityText as Text } from '@/lib/accessibilityMode';
import { useSOS } from '@/lib/SOSContext';
import { MIN_TAP, V2, useV2Theme } from '@/lib/v2Theme';

/** The red SOS pill. Lives top-right on every screen. */
export function SOSPill({ outlined = false }: { outlined?: boolean }) {
  const { openSOS } = useSOS();
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel="SOS. Crashed? Call 911 or alert nearby riders."
      onPress={() => openSOS({ reason: 'manual' })}
      style={[styles.sos, outlined && styles.sosOutlined]}
      hitSlop={8}
      testID="sos-pill"
    >
      <Text style={styles.sosText}>SOS</Text>
    </TouchableOpacity>
  );
}

export function Wordmark() {
  const theme = useV2Theme();
  return (
    <Text style={styles.wordmark} accessibilityRole="header" accessibilityLabel="Wreck-Less">
      WRECK<Text style={[styles.wordmarkRed, { color: theme.accentInk }]}>-LESS</Text>
    </Text>
  );
}

type V2HeaderProps = {
  title?: string;
  onBack?: () => void;
  right?: React.ReactNode;
};

/** Wordmark (or back + title) on the left, SOS pill on the right. */
export default function V2Header({ title, onBack, right }: V2HeaderProps) {
  return (
    <View style={styles.header}>
      <View style={styles.left}>
        {onBack ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={onBack}
            style={styles.back}
            hitSlop={6}
          >
            <Ionicons name="arrow-back" size={28} color={V2.white} />
          </TouchableOpacity>
        ) : null}
        {title ? (
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
        ) : (
          <Wordmark />
        )}
      </View>
      <View style={styles.right}>
        {right}
        <SOSPill />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: MIN_TAP + 8,
    paddingHorizontal: 18,
    backgroundColor: V2.bg,
  },
  left: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, gap: 2 },
  right: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  back: { width: 52, height: MIN_TAP, alignItems: 'flex-start', justifyContent: 'center' },
  title: { color: V2.white, fontSize: 24, fontWeight: '900', flexShrink: 1 },
  wordmark: { color: V2.white, fontSize: 26, fontWeight: '900', letterSpacing: 0.5 },
  wordmarkRed: { color: V2.red },
  sos: {
    minWidth: 96,
    height: 52,
    paddingHorizontal: 22,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: V2.red,
  },
  sosOutlined: { borderWidth: 3, borderColor: V2.white },
  sosText: { color: V2.white, fontSize: 22, fontWeight: '900', letterSpacing: 1 },
});
