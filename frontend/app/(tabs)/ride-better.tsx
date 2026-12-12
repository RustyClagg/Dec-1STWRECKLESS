import React, { useEffect, useState } from 'react';
import {
  Alert,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { RACING_THEME, RACING_FONT } from '@/lib/appTheme';
import { AccessibilityModeButton, AccessibilityText as Text } from '@/lib/accessibilityMode';
import { GOLDEN_RULES } from '@/lib/goldenRules';
import {
  countLockedIn,
  markRuleGotIt,
  rewardStatusText,
  useGearCheck,
  useGoldenRulesProgress,
  useGoldenRulesRewardSync,
} from '@/lib/goldenRulesProgress';
import { useSubscription } from '../_layout';
import { SKILL_CATEGORIES, SKILL_SOURCES, type SkillCategory } from '@/lib/rideBetterSkills';
import { SAFETY_SECTIONS, SAFETY_SECTION_ICONS, SAFETY_TIPS_SOURCE_URL } from '@/lib/safetyTips';
import GoldenRuleCard from '@/components/GoldenRuleCard';
import ProveItModal from '@/components/ProveItModal';
import SkillHeroPhoto from '@/components/SkillHeroPhoto';

const GREEN = '#3DDC84';

type GearItem = { id: string; label: string; icon: keyof typeof MaterialCommunityIcons.glyphMap };

const GEAR_ITEMS: GearItem[] = [
  { id: 'helmet', label: 'Helmet', icon: 'racing-helmet' },
  { id: 'goggles', label: 'Goggles', icon: 'safety-goggles' },
  { id: 'gloves', label: 'Gloves', icon: 'hand-back-left' },
  { id: 'boots', label: 'Boots', icon: 'shoe-cleat' },
  { id: 'chest', label: 'Chest', icon: 'shield-half-full' },
  { id: 'bike', label: 'Bike', icon: 'wrench' },
];

type SafetySection = (typeof SAFETY_SECTIONS)[number];

function openUrl(url: string) {
  void Linking.openURL(url).catch((error: unknown) => {
    console.error('Could not open link:', error);
    Alert.alert('Could not open link', 'Please try again.');
  });
}

function SectionTitle({ children }: { children: string }) {
  return <Text style={styles.sectionTitle}>{children}</Text>;
}

function ListRow({
  icon,
  title,
  subtitle,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={subtitle}
      onPress={onPress}
      style={styles.row}
    >
      <View style={styles.rowIcon}>
        <Ionicons name={icon} size={22} color={RACING_THEME.accent} />
      </View>
      <View style={styles.rowCopy}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowSubtitle} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={RACING_THEME.textMuted} />
    </Pressable>
  );
}

function DetailSheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.sheet}>
        <View style={styles.sheetHeader}>
          <Text style={styles.sheetTitle} numberOfLines={2}>
            {title.toUpperCase()}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close"
            onPress={onClose}
            style={styles.sheetClose}
            hitSlop={8}
          >
            <Ionicons name="close" size={26} color={RACING_THEME.text} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.sheetBody}>{children}</ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function SkillDetail({ skill, onClose }: { skill: SkillCategory; onClose: () => void }) {
  return (
    <DetailSheet title={skill.title} onClose={onClose}>
      <SkillHeroPhoto categoryId={skill.id} onOpenResource={openUrl} />
      <Text style={styles.sheetLead}>{skill.overview}</Text>
      {skill.lessons.map((lesson, index) => (
        <View key={lesson.title} style={styles.lesson}>
          <Text style={styles.lessonTitle}>
            {index + 1}. {lesson.title.toUpperCase()}
          </Text>
          <Text style={styles.lessonBody}>{lesson.body}</Text>
        </View>
      ))}
      <Text style={styles.sourcesLabel}>SOURCES</Text>
      {skill.sources.map((key) => {
        const source = SKILL_SOURCES[key];
        if (!source) return null;
        return (
          <Pressable key={key} accessibilityRole="link" onPress={() => openUrl(source.url)} style={styles.sourceLink}>
            <Ionicons name="open-outline" size={15} color={RACING_THEME.accent} />
            <Text style={styles.sourceText}>{source.title}</Text>
          </Pressable>
        );
      })}
      <Text style={styles.disclaimer}>
        General guidance, not a substitute for in-person training. Practice with a qualified instructor at a permitted
        riding area.
      </Text>
    </DetailSheet>
  );
}

function AreaTips({ section, onClose }: { section: SafetySection; onClose: () => void }) {
  return (
    <DetailSheet title={section.title} onClose={onClose}>
      {section.tips.map((tip, index) => (
        <View key={tip} style={styles.tipRow}>
          <Text style={styles.tipNumber}>{index + 1}</Text>
          <Text style={styles.tipText}>{tip}</Text>
        </View>
      ))}
      <Pressable accessibilityRole="link" onPress={() => openUrl(SAFETY_TIPS_SOURCE_URL)} style={styles.sourceLink}>
        <Ionicons name="open-outline" size={15} color={RACING_THEME.accent} />
        <Text style={styles.sourceText}>Learn hands-on: MSF DirtBike School</Text>
      </Pressable>
    </DetailSheet>
  );
}

export default function SafetyScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ prove?: string }>();
  const { progress } = useGoldenRulesProgress();
  const { deviceId, checkSubscription } = useSubscription();
  useGoldenRulesRewardSync(progress, deviceId, checkSubscription);
  const { checked: gearChecked, toggle: toggleGear } = useGearCheck();
  const [proveItOpen, setProveItOpen] = useState(false);
  const [openSkill, setOpenSkill] = useState<SkillCategory | null>(null);
  const [openArea, setOpenArea] = useState<SafetySection | null>(null);

  // The Ride screen's "Prove it ›" link opens this screen with ?prove=1.
  const [seenProveParam, setSeenProveParam] = useState<string | undefined>(undefined);
  if (params.prove !== seenProveParam) {
    setSeenProveParam(params.prove);
    if (params.prove === '1') setProveItOpen(true);
  }
  useEffect(() => {
    if (params.prove === '1') router.setParams({ prove: undefined });
  }, [params.prove, router]);

  const locked = countLockedIn(progress);
  const total = GOLDEN_RULES.length;
  const gearDone = gearChecked.length === GEAR_ITEMS.length;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <StatusBar barStyle="light-content" />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={styles.title}>SAFETY</Text>
          <AccessibilityModeButton />
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${locked} of ${total} rules locked in. Prove it.`}
          onPress={() => setProveItOpen(true)}
          style={styles.proveBar}
        >
          <View style={styles.proveBarCopy}>
            <Text style={styles.proveBarCount}>
              {locked} of {total} rules locked in
            </Text>
            <Text style={styles.proveBarReward}>
              {rewardStatusText(progress, total)}
            </Text>
          </View>
          <View style={styles.proveBarButton}>
            <Text style={styles.proveBarButtonText}>PROVE IT</Text>
          </View>
        </Pressable>

        <SectionTitle>THE GOLDEN RULES</SectionTitle>
        {GOLDEN_RULES.map((rule) => (
          <GoldenRuleCard
            key={rule.id}
            rule={rule}
            entry={progress.rules[rule.id]}
            onGotIt={() => markRuleGotIt(rule.id)}
          />
        ))}

        <Pressable accessibilityRole="button" onPress={() => setProveItOpen(true)} style={styles.proveButton}>
          <Ionicons name="flash" size={26} color="#FFFFFF" />
          <View style={styles.proveButtonCopy}>
            <Text style={styles.proveButtonTitle}>PROVE IT</Text>
            <Text style={styles.proveButtonSub}>3 quick scenarios · tap the right rule</Text>
          </View>
        </Pressable>

        <View style={styles.gearHeader}>
          <SectionTitle>GEAR CHECK</SectionTitle>
          <Text style={[styles.gearHint, gearDone && { color: GREEN }]}>
            {gearDone ? 'All set — ride safe' : 'Tap before you ride'}
          </Text>
        </View>
        <View style={styles.gearRow}>
          {GEAR_ITEMS.map((item) => {
            const on = gearChecked.includes(item.id);
            return (
              <Pressable
                key={item.id}
                accessibilityRole="checkbox"
                accessibilityLabel={item.label}
                accessibilityState={{ checked: on }}
                onPress={() => toggleGear(item.id)}
                style={[styles.gearItem, on && styles.gearItemOn]}
              >
                <MaterialCommunityIcons name={item.icon} size={26} color={on ? GREEN : RACING_THEME.textSecondary} />
                <Text style={[styles.gearLabel, on && { color: GREEN }]} numberOfLines={1}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <SectionTitle>SKILLS</SectionTitle>
        <View style={styles.list}>
          {SKILL_CATEGORIES.map((skill) => (
            <ListRow
              key={skill.id}
              icon={skill.icon}
              title={skill.title}
              subtitle={skill.subtitle}
              onPress={() => setOpenSkill(skill)}
            />
          ))}
        </View>

        <SectionTitle>WHERE YOU RIDE</SectionTitle>
        <View style={styles.list}>
          {SAFETY_SECTIONS.map((section) => (
            <ListRow
              key={section.title}
              icon={SAFETY_SECTION_ICONS[section.title]}
              title={section.title}
              subtitle={`${section.tips.length} tips`}
              onPress={() => setOpenArea(section)}
            />
          ))}
        </View>

        <Text style={styles.footer}>
          General safety guidance, not medical advice. In an emergency call 911.
        </Text>
      </ScrollView>

      {proveItOpen ? <ProveItModal onClose={() => setProveItOpen(false)} /> : null}
      {openSkill ? <SkillDetail skill={openSkill} onClose={() => setOpenSkill(null)} /> : null}
      {openArea ? <AreaTips section={openArea} onClose={() => setOpenArea(null)} /> : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: RACING_THEME.background },
  content: { paddingHorizontal: 16, paddingBottom: 40, gap: 12 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 56,
  },
  title: { color: RACING_THEME.text, fontFamily: RACING_FONT.display, fontSize: 44, lineHeight: 48, paddingTop: 4 },
  sectionTitle: {
    color: RACING_THEME.accent,
    fontFamily: RACING_FONT.display,
    fontSize: 26,
    lineHeight: 28,
    letterSpacing: 2,
    marginTop: 12,
    paddingTop: 3,
  },
  proveBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    paddingLeft: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: RACING_THEME.border,
    backgroundColor: RACING_THEME.surface,
  },
  proveBarCopy: { flex: 1 },
  proveBarCount: { color: RACING_THEME.text, fontSize: 17, fontWeight: '900' },
  proveBarReward: { color: RACING_THEME.textSecondary, fontSize: 13, lineHeight: 18 },
  proveBarButton: {
    paddingHorizontal: 16,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: RACING_THEME.primary,
  },
  proveBarButtonText: { color: '#FFFFFF', fontFamily: RACING_FONT.display, fontSize: 24, lineHeight: 26, paddingTop: 3 },
  proveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 80,
    paddingHorizontal: 18,
    borderRadius: 20,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    backgroundColor: RACING_THEME.primary,
    marginTop: 4,
  },
  proveButtonCopy: { flex: 1 },
  proveButtonTitle: { color: '#FFFFFF', fontFamily: RACING_FONT.display, fontSize: 34, lineHeight: 36, paddingTop: 4 },
  proveButtonSub: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  gearHeader: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  gearHint: { color: RACING_THEME.textSecondary, fontSize: 13, fontWeight: '700', marginBottom: 4 },
  gearRow: { flexDirection: 'row', gap: 6 },
  gearItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minHeight: 68,
    paddingHorizontal: 2,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: RACING_THEME.border,
    backgroundColor: RACING_THEME.surface,
  },
  gearItemOn: { borderColor: GREEN, backgroundColor: 'rgba(61, 220, 132, 0.1)' },
  gearLabel: { color: RACING_THEME.textSecondary, fontSize: 10, fontWeight: '800' },
  list: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: RACING_THEME.borderSubtle,
    backgroundColor: RACING_THEME.surface,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 64,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: RACING_THEME.borderSubtle,
  },
  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: RACING_THEME.accentSoft,
  },
  rowCopy: { flex: 1 },
  rowTitle: { color: RACING_THEME.text, fontSize: 16, fontWeight: '800' },
  rowSubtitle: { color: RACING_THEME.textSecondary, fontSize: 13, lineHeight: 18 },
  footer: { color: RACING_THEME.textMuted, fontSize: 12, lineHeight: 17, textAlign: 'center', marginTop: 12 },
  sheet: { flex: 1, backgroundColor: RACING_THEME.background },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 18,
    minHeight: 64,
    borderBottomWidth: 2,
    borderBottomColor: RACING_THEME.primary,
  },
  sheetTitle: { flex: 1, color: RACING_THEME.text, fontFamily: RACING_FONT.display, fontSize: 30, lineHeight: 32, paddingTop: 4 },
  sheetClose: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  sheetBody: { padding: 18, gap: 14, paddingBottom: 40 },
  sheetLead: { color: RACING_THEME.text, fontSize: 16, lineHeight: 24 },
  lesson: {
    gap: 6,
    padding: 14,
    borderRadius: 14,
    borderLeftWidth: 4,
    borderLeftColor: RACING_THEME.primary,
    backgroundColor: RACING_THEME.surface,
  },
  lessonTitle: { color: RACING_THEME.text, fontFamily: RACING_FONT.display, fontSize: 24, lineHeight: 26, paddingTop: 3 },
  lessonBody: { color: RACING_THEME.textSecondary, fontSize: 15, lineHeight: 22 },
  sourcesLabel: {
    color: RACING_THEME.accent,
    fontFamily: RACING_FONT.display,
    fontSize: 20,
    lineHeight: 22,
    letterSpacing: 2,
    marginTop: 4,
  },
  sourceLink: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  sourceText: { flex: 1, color: RACING_THEME.text, fontSize: 14, lineHeight: 20, textDecorationLine: 'underline' },
  disclaimer: { color: RACING_THEME.textMuted, fontSize: 12, lineHeight: 17 },
  tipRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  tipNumber: {
    color: RACING_THEME.accent,
    fontFamily: RACING_FONT.display,
    fontSize: 28,
    lineHeight: 30,
    minWidth: 26,
    textAlign: 'center',
  },
  tipText: { flex: 1, color: RACING_THEME.text, fontSize: 15, lineHeight: 22 },
});
