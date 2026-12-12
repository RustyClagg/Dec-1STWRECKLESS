import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AccessibilityText as Text } from '@/lib/accessibilityMode';
import { RACING_FONT, RACING_THEME } from '@/lib/appTheme';
import { getGoldenRuleNumber, type GoldenRule } from '@/lib/goldenRules';
import type { RuleProgressEntry } from '@/lib/goldenRulesProgress';

const GREEN = '#3DDC84';

type Props = {
  rule: GoldenRule;
  entry?: RuleProgressEntry;
  onGotIt?: () => void;
  compact?: boolean;
  kicker?: string;
  onPress?: () => void;
};

// One full-width Golden Rule: big number, Teko headline, one plain sentence,
// an icon, and a "Got it" tap (or a lock once it is locked in).
export default function GoldenRuleCard({ rule, entry, onGotIt, compact, kicker, onPress }: Props) {
  const number = getGoldenRuleNumber(rule.id);
  const lockedIn = Boolean(entry?.lockedIn);
  const gotIt = Boolean(entry?.gotIt);

  const body = (
    <>
      {kicker ? <Text style={styles.kicker}>{kicker}</Text> : null}
      <View style={styles.topRow}>
        <View style={[styles.side, compact && styles.sideCompact]}>
          <Text style={[styles.number, compact && styles.numberCompact]}>{number}</Text>
          <Ionicons name={rule.icon} size={compact ? 22 : 26} color={RACING_THEME.accent} />
        </View>
        <View style={styles.copy}>
          <Text style={[styles.headline, compact && styles.headlineCompact]}>{rule.headline.toUpperCase()}</Text>
          <Text style={[styles.why, compact && styles.whyCompact]}>{rule.why}</Text>
          {onGotIt ? (
            <View style={styles.footer}>
              {lockedIn ? (
                <View style={styles.status}>
                  <Ionicons name="lock-closed" size={15} color={GREEN} />
                  <Text style={[styles.statusText, { color: GREEN }]}>LOCKED IN</Text>
                </View>
              ) : gotIt ? (
                <View style={styles.status}>
                  <Ionicons name="checkmark" size={17} color={RACING_THEME.textSecondary} />
                  <Text style={styles.statusText}>GOT IT · PROVE IT TO LOCK IN</Text>
                </View>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Got it: ${rule.headline}`}
                  onPress={onGotIt}
                  style={styles.gotIt}
                  hitSlop={8}
                >
                  <Ionicons name="thumbs-up" size={15} color="#FFFFFF" />
                  <Text style={styles.gotItText}>GOT IT</Text>
                </Pressable>
              )}
            </View>
          ) : null}
        </View>
      </View>
    </>
  );

  if (onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Rule ${number}: ${rule.headline}. ${rule.why}`}
        onPress={onPress}
        style={[styles.card, compact && styles.cardCompact, lockedIn && styles.cardLocked]}
      >
        {body}
      </Pressable>
    );
  }

  return (
    <View
      accessible={!onGotIt}
      accessibilityLabel={`Rule ${number}: ${rule.headline}. ${rule.why}`}
      style={[styles.card, compact && styles.cardCompact, lockedIn && styles.cardLocked]}
    >
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 16,
    borderRadius: 18,
    borderWidth: 2,
    borderLeftWidth: 8,
    borderColor: RACING_THEME.borderSubtle,
    borderLeftColor: RACING_THEME.primary,
    backgroundColor: 'rgba(25, 27, 32, 0.96)',
    gap: 10,
  },
  cardCompact: { paddingVertical: 10, paddingHorizontal: 12, gap: 4 },
  cardLocked: { borderLeftColor: GREEN },
  kicker: {
    color: RACING_THEME.accent,
    fontFamily: RACING_FONT.display,
    fontSize: 18,
    lineHeight: 20,
    letterSpacing: 2,
  },
  topRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  side: { width: 44, alignItems: 'center', gap: 6 },
  sideCompact: { width: 36, gap: 2 },
  number: {
    color: RACING_THEME.text,
    fontFamily: RACING_FONT.display,
    fontSize: 60,
    lineHeight: 60,
    textAlign: 'center',
    paddingTop: 4,
  },
  numberCompact: { fontSize: 46, lineHeight: 46 },
  copy: { flex: 1, gap: 4 },
  headline: {
    color: RACING_THEME.text,
    fontFamily: RACING_FONT.display,
    fontSize: 31,
    lineHeight: 32,
    paddingTop: 6,
  },
  headlineCompact: { fontSize: 26, lineHeight: 27, paddingTop: 4 },
  why: { color: RACING_THEME.textSecondary, fontSize: 15, lineHeight: 21 },
  whyCompact: { fontSize: 14, lineHeight: 19 },
  footer: { flexDirection: 'row', marginTop: 6 },
  gotIt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: RACING_THEME.primary,
  },
  gotItText: { color: '#FFFFFF', fontFamily: RACING_FONT.display, fontSize: 20, lineHeight: 22, paddingTop: 3 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36 },
  statusText: {
    color: RACING_THEME.textSecondary,
    fontFamily: RACING_FONT.display,
    fontSize: 19,
    lineHeight: 22,
    letterSpacing: 1,
    paddingTop: 3,
  },
});
