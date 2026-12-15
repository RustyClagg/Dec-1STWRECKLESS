import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { getPreferredUnitSystem, savePreferredUnitSystem, UnitSystem } from '@/lib/preferences';
import { useBeginnerGuide } from '@/lib/BeginnerGuideContext';
import { RACING_THEME, RACING_FONT } from '@/lib/appTheme';
import {
  AccessibilityModeButton,
  AccessibilityText as Text,
} from '@/lib/accessibilityMode';
import RiderAlertsSetting from '@/components/RiderAlertsSetting';
import OfflineMapsSetting from '@/components/OfflineMapsSetting';

export default function SettingsScreen() {
  const router = useRouter();
  const { startBeginnerGuide } = useBeginnerGuide();
  const [unitSystem, setUnitSystem] = useState<UnitSystem>('imperial');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let isMounted = true;
    getPreferredUnitSystem()
      .then((preference) => {
        if (isMounted) {
          setUnitSystem(preference);
        }
      })
      .catch((error: unknown) => {
        console.error('Could not load unit preference:', error);
        Alert.alert('Could not load settings', 'Please reopen Settings and try again.');
      })
      .finally(() => {
        if (isMounted) {
          setIsLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const updateUnitSystem = async (preference: UnitSystem) => {
    setIsSaving(true);
    try {
      await savePreferredUnitSystem(preference);
      setUnitSystem(preference);
    } catch (error) {
      console.error('Could not save unit preference:', error);
      Alert.alert('Could not save settings', 'Your unit preference was not changed. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => router.back()}
          style={styles.backButton}
        >
          <Ionicons name="arrow-back" size={23} color={RACING_THEME.text} />
        </Pressable>
        <Text accessibilityRole="header" style={styles.headerTitle}>SETTINGS</Text>
        <AccessibilityModeButton />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.sectionEyebrow}>RIDE YOUR WAY</Text>
        <View style={styles.card}>
          <View style={styles.rowHeading}>
            <View style={styles.rowIcon}>
              <Ionicons name="speedometer-outline" size={20} color={RACING_THEME.accent} />
            </View>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Default units</Text>
              <Text style={styles.rowDescription}>Choose the units used by the jump calculator.</Text>
            </View>
            {isSaving && <ActivityIndicator color={RACING_THEME.accent} />}
          </View>
          {isLoading ? (
            <ActivityIndicator style={styles.loading} color={RACING_THEME.accent} />
          ) : (
            <View style={styles.unitOptions}>
              {([
                ['imperial', 'Feet & mph'],
                ['metric', 'Meters & km/h'],
              ] as const).map(([value, label]) => {
                const selected = unitSystem === value;
                return (
                  <Pressable
                    key={value}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    onPress={() => void updateUnitSystem(value)}
                    disabled={isSaving}
                    style={[styles.unitOption, selected && styles.unitOptionSelected]}
                  >
                    <Ionicons
                      name={selected ? 'radio-button-on' : 'radio-button-off'}
                      size={19}
                      color={selected ? RACING_THEME.accent : RACING_THEME.textMuted}
                    />
                    <Text style={[styles.unitOptionText, selected && styles.unitOptionTextSelected]}>
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>

        <Text style={styles.sectionEyebrow}>RIDER SAFETY</Text>
        <View style={styles.card}>
          <RiderAlertsSetting />
        </View>

        <Text style={styles.sectionEyebrow}>STORAGE</Text>
        <View style={styles.card}>
          <OfflineMapsSetting />
        </View>

        <Text style={styles.sectionEyebrow}>YOUR RIDING</Text>
        <View style={styles.card}>
          <SettingsLink
            icon="bookmark-outline"
            title="Saved jumps"
            description="Review your saved jump calculations."
            onPress={() => router.push('/(tabs)/saved')}
          />
          <View style={styles.divider} />
          <SettingsLink
            icon="bicycle-outline"
            title="Bike profile"
            description="Manage your bike and rider details."
            onPress={() => router.push('/(tabs)/profile')}
          />
        </View>

        <Text style={styles.sectionEyebrow}>HELP</Text>
        <View style={styles.card}>
          <SettingsLink
            icon="trail-sign-outline"
            title="Replay the rider guide"
            description="Walk through the app’s main features again."
            onPress={startBeginnerGuide}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

type SettingsLinkProps = {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  description: string;
  onPress: () => void;
};

function SettingsLink({ icon, title, description, onPress }: SettingsLinkProps) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.linkRow, pressed && styles.linkPressed]}
    >
      <View style={styles.rowIcon}>
        <Ionicons name={icon} size={20} color={RACING_THEME.accent} />
      </View>
      <View style={styles.rowCopy}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowDescription}>{description}</Text>
      </View>
      <Ionicons name="chevron-forward" size={19} color={RACING_THEME.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: RACING_THEME.background,
  },
  header: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    borderBottomWidth: 1,
    borderBottomColor: RACING_THEME.borderSubtle,
  },
  backButton: {
    width: 42,
    height: 42,
    justifyContent: 'center',
  },
  headerTitle: {
    color: RACING_THEME.text,
    fontFamily: RACING_FONT.display,
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 2,
  },
  headerSpacer: {
    width: 42,
  },
  content: {
    padding: 18,
    paddingBottom: 36,
  },
  sectionEyebrow: {
    marginTop: 18,
    marginBottom: 9,
    color: RACING_THEME.accent,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.5,
  },
  card: {
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: RACING_THEME.border,
    backgroundColor: RACING_THEME.surface,
  },
  rowHeading: {
    minHeight: 76,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  rowIcon: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
    backgroundColor: RACING_THEME.surfaceRaised,
  },
  rowCopy: {
    flex: 1,
  },
  rowTitle: {
    color: RACING_THEME.text,
    fontSize: 15,
    fontWeight: '800',
  },
  rowDescription: {
    marginTop: 4,
    color: RACING_THEME.textMuted,
    fontSize: 12,
    lineHeight: 17,
  },
  unitOptions: {
    flexDirection: 'row',
    gap: 9,
    paddingBottom: 14,
  },
  unitOption: {
    minHeight: 43,
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderWidth: 1,
    borderColor: RACING_THEME.border,
    borderRadius: 10,
    backgroundColor: RACING_THEME.surfaceRaised,
  },
  unitOptionSelected: {
    borderColor: RACING_THEME.accent,
    backgroundColor: RACING_THEME.surfaceRaised,
  },
  unitOptionText: {
    color: RACING_THEME.textMuted,
    fontSize: 12,
    fontWeight: '700',
  },
  unitOptionTextSelected: {
    color: RACING_THEME.text,
  },
  loading: {
    marginBottom: 16,
  },
  linkRow: {
    minHeight: 78,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  linkPressed: {
    opacity: 0.65,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: RACING_THEME.border,
  },
});
