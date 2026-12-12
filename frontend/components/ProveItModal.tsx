import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AccessibilityText as Text } from '@/lib/accessibilityMode';
import { RACING_FONT, RACING_THEME } from '@/lib/appTheme';
import { useSubscription } from '../app/_layout';
import { GOLDEN_RULES, getGoldenRule, getGoldenRuleNumber, type GoldenRuleId } from '@/lib/goldenRules';
import {
  buildProveItRound,
  countLockedIn,
  recordProveItAnswer,
  rewardStatusText,
  useGoldenRulesProgress,
  useGoldenRulesRewardSync,
  type ProveItQuestion,
} from '@/lib/goldenRulesProgress';

const GREEN = '#3DDC84';

type Props = {
  onClose: () => void;
};

type Answer = { ruleId: GoldenRuleId; chosen: GoldenRuleId; correct: boolean };

// Mount only while open; each mount starts a fresh 3-question round.
export default function ProveItModal({ onClose }: Props) {
  const { progress } = useGoldenRulesProgress();
  const { deviceId, checkSubscription } = useSubscription();
  useGoldenRulesRewardSync(progress, deviceId, checkSubscription);
  const [round, setRound] = useState<ProveItQuestion[]>(() => buildProveItRound(3));
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Answer[]>([]);

  const startRound = () => {
    setRound(buildProveItRound(3));
    setIndex(0);
    setAnswers([]);
  };


  const question = round[index];
  const answered = answers[index];
  const finished = round.length > 0 && answers.length === round.length && index >= round.length;
  const lockedCount = countLockedIn(progress);
  const total = GOLDEN_RULES.length;
  const rewardEarned = Boolean(progress.rewardEarnedAt);

  const choose = (chosen: GoldenRuleId) => {
    if (!question || answered) return;
    const correct = chosen === question.scenario.ruleId;
    recordProveItAnswer(question.scenario.ruleId, correct);
    setAnswers((current) => [...current, { ruleId: question.scenario.ruleId, chosen, correct }]);
  };

  const rightCount = answers.filter((answer) => answer.correct).length;

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>PROVE IT</Text>
          <Text style={styles.headerStep}>
            {finished ? 'DONE' : `${Math.min(index + 1, 3)} OF ${round.length || 3}`}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close Prove it"
            onPress={onClose}
            style={styles.close}
            hitSlop={8}
          >
            <Ionicons name="close" size={26} color={RACING_THEME.text} />
          </Pressable>
        </View>

        {finished ? (
          <ScrollView contentContainerStyle={styles.body}>
            <Text style={styles.resultBig}>{rightCount} OF {round.length} RIGHT</Text>
            <Text style={styles.resultLine}>
              {lockedCount} of {total} rules locked in
            </Text>
            {answers.map((answer) => {
              const rule = getGoldenRule(answer.ruleId);
              return (
                <View
                  key={answer.ruleId}
                  style={[styles.resultRow, answer.correct ? styles.resultRowRight : styles.resultRowWrong]}
                >
                  <Ionicons
                    name={answer.correct ? 'lock-closed' : 'refresh'}
                    size={22}
                    color={answer.correct ? GREEN : RACING_THEME.accent}
                  />
                  <View style={styles.resultCopy}>
                    <Text style={styles.resultRule}>
                      {getGoldenRuleNumber(rule.id)}. {rule.headline.toUpperCase()}
                    </Text>
                    <Text style={styles.resultNote}>
                      {answer.correct ? 'Locked in' : 'Missed — you will see this one more often'}
                    </Text>
                  </View>
                </View>
              );
            })}
            <View style={[styles.reward, rewardEarned && styles.rewardEarned]}>
              <Ionicons name={rewardEarned ? 'trophy' : 'gift'} size={22} color={rewardEarned ? GREEN : RACING_THEME.accent} />
              <Text style={styles.rewardText}>
                {rewardEarned ? `All rules locked in! ${rewardStatusText(progress, total)}` : rewardStatusText(progress, total)}
              </Text>
            </View>
            <Pressable accessibilityRole="button" onPress={startRound} style={styles.primary}>
              <Text style={styles.primaryText}>GO AGAIN</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={onClose} style={styles.secondary}>
              <Text style={styles.secondaryText}>Done</Text>
            </Pressable>
          </ScrollView>
        ) : question ? (
          <ScrollView contentContainerStyle={styles.body}>
            <Text style={styles.kicker}>WHICH RULE?</Text>
            <Text style={styles.prompt}>{question.scenario.prompt}</Text>
            {question.options.map((optionId) => {
              const rule = getGoldenRule(optionId);
              const isCorrect = optionId === question.scenario.ruleId;
              const isChosen = answered?.chosen === optionId;
              return (
                <Pressable
                  key={optionId}
                  accessibilityRole="button"
                  accessibilityLabel={rule.headline}
                  accessibilityState={{ disabled: Boolean(answered), selected: isChosen }}
                  onPress={() => choose(optionId)}
                  style={[
                    styles.option,
                    answered && isCorrect && styles.optionRight,
                    answered && isChosen && !isCorrect && styles.optionWrong,
                    answered && !isCorrect && !isChosen && styles.optionFaded,
                  ]}
                >
                  <Ionicons name={rule.icon} size={26} color={RACING_THEME.text} />
                  <Text style={styles.optionText}>{rule.headline.toUpperCase()}</Text>
                  {answered && isCorrect ? <Ionicons name="checkmark-circle" size={26} color={GREEN} /> : null}
                  {answered && isChosen && !isCorrect ? (
                    <Ionicons name="close-circle" size={26} color={RACING_THEME.accent} />
                  ) : null}
                </Pressable>
              );
            })}
            {answered ? (
              <View style={styles.feedback}>
                <Text style={[styles.feedbackTitle, { color: answered.correct ? GREEN : RACING_THEME.accent }]}>
                  {answered.correct ? 'LOCKED IN' : 'NOT QUITE'}
                </Text>
                <Text style={styles.feedbackText}>{getGoldenRule(question.scenario.ruleId).why}</Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setIndex((current) => current + 1)}
                  style={styles.primary}
                >
                  <Text style={styles.primaryText}>{index + 1 < round.length ? 'NEXT' : 'SEE RESULT'}</Text>
                </Pressable>
              </View>
            ) : null}
          </ScrollView>
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: RACING_THEME.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    minHeight: 60,
    borderBottomWidth: 2,
    borderBottomColor: RACING_THEME.primary,
  },
  headerTitle: { color: RACING_THEME.text, fontFamily: RACING_FONT.display, fontSize: 34, lineHeight: 38, flex: 1 },
  headerStep: {
    color: RACING_THEME.textSecondary,
    fontFamily: RACING_FONT.display,
    fontSize: 22,
    lineHeight: 26,
    letterSpacing: 1,
    marginRight: 14,
  },
  close: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  body: { padding: 18, gap: 12, paddingBottom: 40 },
  kicker: { color: RACING_THEME.accent, fontFamily: RACING_FONT.display, fontSize: 22, lineHeight: 24, letterSpacing: 2 },
  prompt: { color: RACING_THEME.text, fontSize: 22, lineHeight: 30, fontWeight: '800', marginBottom: 8 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 68,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: RACING_THEME.border,
    backgroundColor: RACING_THEME.surface,
  },
  optionRight: { borderColor: GREEN, backgroundColor: 'rgba(61, 220, 132, 0.14)' },
  optionWrong: { borderColor: RACING_THEME.accent, backgroundColor: RACING_THEME.accentSoft },
  optionFaded: { opacity: 0.45 },
  optionText: {
    flex: 1,
    color: RACING_THEME.text,
    fontFamily: RACING_FONT.display,
    fontSize: 26,
    lineHeight: 30,
    paddingTop: 4,
  },
  feedback: { gap: 8, marginTop: 6 },
  feedbackTitle: { fontFamily: RACING_FONT.display, fontSize: 30, lineHeight: 32 },
  feedbackText: { color: RACING_THEME.textSecondary, fontSize: 16, lineHeight: 23 },
  primary: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 60,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    backgroundColor: RACING_THEME.primary,
    marginTop: 8,
  },
  primaryText: { color: '#FFFFFF', fontFamily: RACING_FONT.display, fontSize: 30, lineHeight: 34, paddingTop: 4 },
  secondary: { alignItems: 'center', justifyContent: 'center', minHeight: 48 },
  secondaryText: { color: RACING_THEME.textSecondary, fontSize: 16, fontWeight: '800' },
  resultBig: { color: RACING_THEME.text, fontFamily: RACING_FONT.display, fontSize: 56, lineHeight: 58, textAlign: 'center', marginTop: 8 },
  resultLine: { color: RACING_THEME.textSecondary, fontSize: 17, fontWeight: '800', textAlign: 'center', marginBottom: 6 },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
  resultRowRight: { borderColor: 'rgba(61, 220, 132, 0.5)', backgroundColor: 'rgba(61, 220, 132, 0.08)' },
  resultRowWrong: { borderColor: RACING_THEME.accentBorder, backgroundColor: RACING_THEME.accentSoft },
  resultCopy: { flex: 1 },
  resultRule: { color: RACING_THEME.text, fontFamily: RACING_FONT.display, fontSize: 24, lineHeight: 26, paddingTop: 3 },
  resultNote: { color: RACING_THEME.textSecondary, fontSize: 14, lineHeight: 19 },
  reward: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: RACING_THEME.border,
    backgroundColor: RACING_THEME.surface,
    marginTop: 4,
  },
  rewardEarned: { borderColor: GREEN },
  rewardText: { flex: 1, color: RACING_THEME.text, fontSize: 15, lineHeight: 21, fontWeight: '700' },
});
