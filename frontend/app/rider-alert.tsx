// Opened by tapping a "Rider down nearby" / "Rider needs help nearby" push notification.
// Everything shown comes from the notification's data payload (see
// build_rider_alert_message in backend/server.py); nothing is fetched.
import React from 'react';
import { Alert, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AccessibilityText as Text } from '@/lib/accessibilityMode';
import { RACING_THEME } from '@/lib/appTheme';

const AMBER = '#FFB81C';
const SOS_RED = '#E10600';

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function formatAlertDistance(miles: number): string {
  if (!Number.isFinite(miles)) {
    return 'Within 5 miles';
  }
  if (miles < 0.5) {
    return 'Less than ½ mile away';
  }
  if (miles < 1) {
    return 'About 1 mile away';
  }
  const rounded = Math.round(miles);
  return `About ${rounded} mile${rounded === 1 ? '' : 's'} away`;
}

function formatAlertTime(iso: string | undefined, now: number = Date.now()): string {
  const sentAt = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(sentAt)) {
    return 'Time unknown';
  }
  const minutes = Math.max(0, Math.round((now - sentAt) / 60000));
  const clock = new Date(sentAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (minutes < 1) {
    return `Just now · ${clock}`;
  }
  if (minutes < 60) {
    return `${minutes} min ago · ${clock}`;
  }
  return clock;
}

function mapsUrlFor(latitude: number, longitude: number): string {
  const label = encodeURIComponent('Rider down');
  if (Platform.OS === 'ios') {
    return `https://maps.apple.com/?ll=${latitude},${longitude}&q=${label}`;
  }
  if (Platform.OS === 'android') {
    return `geo:${latitude},${longitude}?q=${latitude},${longitude}(${label})`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;
}

export default function RiderAlertScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    severity?: string;
    latitude?: string;
    longitude?: string;
    distance_miles?: string;
    sent_at?: string;
  }>();

  const injured = first(params.severity) === 'injured';
  const latitude = Number(first(params.latitude));
  const longitude = Number(first(params.longitude));
  const hasLocation = Number.isFinite(latitude) && Number.isFinite(longitude);
  const distance = formatAlertDistance(Number(first(params.distance_miles)));
  const when = formatAlertTime(first(params.sent_at));
  const accent = injured ? SOS_RED : AMBER;

  const openMaps = async () => {
    if (!hasLocation) {
      return;
    }
    const url = mapsUrlFor(latitude, longitude);
    try {
      await Linking.openURL(url);
    } catch {
      try {
        await Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`);
      } catch {
        Alert.alert('Could not open Maps', `Location: ${latitude.toFixed(3)}, ${longitude.toFixed(3)}`);
      }
    }
  };

  const close = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <Text style={styles.headerTitle} accessibilityRole="header">
          RIDER ALERT
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={close} hitSlop={10}>
          <Ionicons name="close" size={30} color={RACING_THEME.text} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.banner, { borderColor: accent, backgroundColor: injured ? SOS_RED : '#141414' }]}>
          <Ionicons name={injured ? 'medkit' : 'warning'} size={44} color={injured ? '#FFFFFF' : AMBER} />
          <Text style={[styles.bannerTitle, { color: injured ? '#FFFFFF' : AMBER }]}>
            {injured ? 'HURT – NEED HELP NOW' : 'DOWN, PROBABLY OK'}
          </Text>
          <Text style={[styles.bannerSub, { color: injured ? '#FFFFFF' : RACING_THEME.text }]}>
            {injured
              ? 'A Wreck-Less rider crashed and is asking nearby riders to come.'
              : 'A Wreck-Less rider went down and asked someone to check on them.'}
          </Text>
        </View>

        <View style={styles.facts}>
          <View style={styles.factRow}>
            <Ionicons name="navigate" size={22} color={accent} />
            <Text style={styles.factText}>{distance}</Text>
          </View>
          <View style={styles.factRow}>
            <Ionicons name="time" size={22} color={accent} />
            <Text style={styles.factText}>{when}</Text>
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open the crash location in Maps"
          disabled={!hasLocation}
          onPress={() => void openMaps()}
          style={({ pressed }) => [styles.mapsButton, { backgroundColor: accent }, pressed && styles.pressed, !hasLocation && styles.disabled]}
        >
          <Ionicons name="map" size={28} color={injured ? '#FFFFFF' : '#000000'} />
          <Text style={[styles.mapsText, { color: injured ? '#FFFFFF' : '#000000' }]}>OPEN IN MAPS</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Call 911"
          onPress={() => void Linking.openURL('tel:911').catch(() => {})}
          style={({ pressed }) => [styles.callButton, pressed && styles.pressed]}
        >
          <Ionicons name="call" size={22} color={RACING_THEME.text} />
          <Text style={styles.callText}>Call 911</Text>
        </Pressable>

        <Text style={styles.note}>
          Location is approximate (about 100 m) and was shared only with riders within 5 miles. Ride there
          safely — if they’re hurt, call 911 first. This is an unverified report.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: RACING_THEME.background },
  header: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    borderBottomWidth: 1,
    borderBottomColor: RACING_THEME.borderSubtle,
  },
  headerTitle: {
    color: RACING_THEME.text,
    fontSize: 17,
    fontWeight: '900',
    letterSpacing: 2,
  },
  content: { padding: 18, gap: 16, paddingBottom: 36 },
  banner: { borderWidth: 3, borderRadius: 18, padding: 20, alignItems: 'center', gap: 8 },
  bannerTitle: { fontSize: 26, fontWeight: '900', textAlign: 'center', letterSpacing: 0.5 },
  bannerSub: { fontSize: 16, fontWeight: '700', textAlign: 'center', lineHeight: 22 },
  facts: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: RACING_THEME.border,
    backgroundColor: RACING_THEME.surface,
    padding: 16,
    gap: 14,
  },
  factRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  factText: { color: RACING_THEME.text, fontSize: 20, fontWeight: '800' },
  mapsButton: {
    minHeight: 76,
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  mapsText: { fontSize: 24, fontWeight: '900', letterSpacing: 1 },
  callButton: {
    minHeight: 56,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: RACING_THEME.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  callText: { color: RACING_THEME.text, fontSize: 18, fontWeight: '800' },
  note: { color: RACING_THEME.textMuted, fontSize: 13, lineHeight: 19 },
  pressed: { opacity: 0.75 },
  disabled: { opacity: 0.4 },
});
