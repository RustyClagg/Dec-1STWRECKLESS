import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { AccessibilityText as Text } from '@/lib/accessibilityMode';
import { RACING_THEME } from '@/lib/appTheme';
import { GOLDEN_RULES, getGoldenRule, type GoldenRuleId } from '@/lib/goldenRules';
import {
  countLockedIn,
  loadGoldenRulesProgress,
  markRuleGotIt,
  pickRuleOfTheRide,
  useGoldenRulesProgress,
} from '@/lib/goldenRulesProgress';
import GoldenRuleCard from './GoldenRuleCard';

// "Rule of the ride" on the Ride screen. A new rule is picked every time the
// Ride screen mounts (app open, and each return from a scan), favouring rules
// the rider has not locked in yet and rules they missed in Prove it.
export default function RuleOfTheRide() {
  const router = useRouter();
  const { progress } = useGoldenRulesProgress();
  const [ruleId, setRuleId] = useState<GoldenRuleId | null>(null);

  useEffect(() => {
    let mounted = true;
    void loadGoldenRulesProgress().then(() => {
      if (mounted) setRuleId(pickRuleOfTheRide());
    });
    return () => {
      mounted = false;
    };
  }, []);

  if (!ruleId) return null;
  const rule = getGoldenRule(ruleId);
  const locked = countLockedIn(progress);

  return (
    <View style={styles.wrap}>
      <GoldenRuleCard
        rule={rule}
        entry={progress.rules[ruleId]}
        kicker="RULE OF THE RIDE"
        compact
        onGotIt={() => markRuleGotIt(ruleId)}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${locked} of ${GOLDEN_RULES.length} rules locked in. Prove it.`}
        onPress={() => router.push({ pathname: '/ride-better', params: { prove: '1' } })}
        style={styles.progressRow}
        hitSlop={6}
      >
        <Ionicons name="lock-closed" size={14} color={RACING_THEME.textSecondary} />
        <Text style={styles.progressText}>
          {locked} of {GOLDEN_RULES.length} rules locked in
        </Text>
        <Text style={styles.proveText}>Prove it ›</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 32,
  },
  progressText: { color: RACING_THEME.textSecondary, fontSize: 14, fontWeight: '700' },
  proveText: { color: RACING_THEME.accent, fontSize: 14, fontWeight: '900' },
});
