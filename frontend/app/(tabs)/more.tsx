import React from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { AccessibilityModeButton, AccessibilityText as Text } from '@/lib/accessibilityMode';
import { useBeginnerGuide } from '@/lib/BeginnerGuideContext';
import { RACING_FONT, RACING_THEME } from '@/lib/appTheme';

type MoreItem = {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  href: '/ride-better' | '/saved' | '/map' | '/medical-id' | '/settings';
};

const ITEMS: MoreItem[] = [
  { icon: 'medical', title: 'Medical ID', subtitle: 'What paramedics see after CALL 911', href: '/medical-id' },
  { icon: 'shield-checkmark', title: 'Safety', subtitle: 'The Golden Rules, gear check and riding skills', href: '/ride-better' },
  { icon: 'bookmark', title: 'Saved Spots', subtitle: 'Your jump log and saved estimates', href: '/saved' },
  { icon: 'map', title: 'Explore', subtitle: 'Rider-shared spots and track intel', href: '/map' },
  { icon: 'settings', title: 'Settings', subtitle: 'Units and app preferences', href: '/settings' },
];

export default function MoreScreen() {
  const router = useRouter();
  const { startBeginnerGuide } = useBeginnerGuide();

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <Text style={styles.title}>MORE</Text>
        <AccessibilityModeButton />
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        {ITEMS.map((item) => (
          <TouchableOpacity
            key={item.href}
            accessibilityRole="button"
            accessibilityLabel={item.title}
            accessibilityHint={item.subtitle}
            onPress={() => router.navigate(item.href)}
            style={styles.row}
          >
            <View style={styles.rowIcon}>
              <Ionicons name={item.icon} size={22} color={RACING_THEME.accent} />
            </View>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{item.title}</Text>
              <Text style={styles.rowSubtitle}>{item.subtitle}</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={RACING_THEME.textMuted} />
          </TouchableOpacity>
        ))}
        <TouchableOpacity accessibilityRole="button" onPress={startBeginnerGuide} style={styles.guideButton}>
          <Ionicons name="help-buoy" size={18} color={RACING_THEME.textSecondary} />
          <Text style={styles.guideText}>Replay the quick guide</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: RACING_THEME.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    minHeight: 56,
  },
  title: { color: RACING_THEME.text, fontFamily: RACING_FONT.display, fontSize: 34, lineHeight: 38 },
  content: { paddingHorizontal: 16, paddingBottom: 24, gap: 10 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 72,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: RACING_THEME.borderSubtle,
    backgroundColor: RACING_THEME.surface,
  },
  rowIcon: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: RACING_THEME.primarySoft,
  },
  rowCopy: { flex: 1 },
  rowTitle: { color: RACING_THEME.text, fontSize: 17, fontWeight: '800' },
  rowSubtitle: { color: RACING_THEME.textSecondary, fontSize: 13, marginTop: 2 },
  guideButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 48,
    marginTop: 6,
  },
  guideText: { color: RACING_THEME.textSecondary, fontSize: 15, fontWeight: '700' },
});
