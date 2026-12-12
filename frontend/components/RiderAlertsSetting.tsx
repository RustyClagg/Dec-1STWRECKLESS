// Settings row: "Nearby rider alerts". Turning it on is the only place the app asks for
// notification permission. On = location sharing on + push token registered with the
// backend, so this phone is alerted when an opted-in rider within 5 miles crashes.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Switch, View } from 'react-native';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { AccessibilityText as Text } from '@/lib/accessibilityMode';
import { RACING_THEME } from '@/lib/appTheme';
import {
  getEmergencyDeviceId,
  getEmergencySettings,
  isBackendConfigured,
  registerPushToken,
  updateEmergencySettings,
} from '@/lib/appSupport';
import { getRiderAlertPushToken } from '@/lib/pushNotifications';

const ON_NOTE =
  'On. You’ll get a loud alert if a rider within 5 miles crashes. Your location updates when you open the app or start Pocket Mode, and is only used to find riders near a crash.';
const OFF_NOTE =
  'Get an alert with the location when a Wreck-Less rider within 5 miles crashes and asks for help.';

export default function RiderAlertsSetting() {
  const [enabled, setEnabled] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  const unavailableReason =
    Platform.OS === 'web'
      ? 'Rider alerts need the Wreck-Less phone app.'
      : !isBackendConfigured
        ? 'Rider alerts need the Wreck-Less alert server, which isn’t connected in this build.'
        : null;

  const [isLoading, setIsLoading] = useState(!unavailableReason);

  useEffect(() => {
    if (unavailableReason) {
      return;
    }
    let alive = true;
    (async () => {
      try {
        const settings = await getEmergencySettings(await getEmergencyDeviceId());
        if (alive) {
          setEnabled(
            Boolean(settings.location_sharing_enabled && settings.allow_notifications && settings.push_registered)
          );
        }
      } catch (error) {
        console.log('Could not load rider alert setting:', error);
      } finally {
        if (alive) {
          setIsLoading(false);
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [unavailableReason]);

  const fail = (message: string) => {
    setIsError(true);
    setNote(message);
  };

  const turnOn = async () => {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (!permission.granted) {
      fail('Allow location access so the app knows which riders are near you.');
      return;
    }
    const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });

    const push = await getRiderAlertPushToken();
    if (!push.ok) {
      fail(push.message);
      return;
    }

    const emergencyDeviceId = await getEmergencyDeviceId();
    await updateEmergencySettings(emergencyDeviceId, {
      location_sharing_enabled: true,
      allow_notifications: true,
      location: { latitude: position.coords.latitude, longitude: position.coords.longitude },
    });
    const saved = await registerPushToken(emergencyDeviceId, push.token);
    if (!saved.push_registered) {
      fail('The alert server didn’t save this phone. Try again in a minute.');
      return;
    }
    setEnabled(true);
    setIsError(false);
    setNote(ON_NOTE);
  };

  const turnOff = async () => {
    const emergencyDeviceId = await getEmergencyDeviceId();
    await registerPushToken(emergencyDeviceId, null);
    // Also stops storing this rider's location. Sending an alert after a crash turns
    // sharing back on for that moment.
    await updateEmergencySettings(emergencyDeviceId, {
      allow_notifications: false,
      location_sharing_enabled: false,
    });
    setEnabled(false);
    setIsError(false);
    setNote('Off. You won’t get nearby rider alerts and your location isn’t stored.');
  };

  const onToggle = async (next: boolean) => {
    setIsBusy(true);
    setNote(null);
    try {
      if (next) {
        await turnOn();
      } else {
        await turnOff();
      }
    } catch (error) {
      console.error('Could not change rider alert setting:', error);
      fail(
        error instanceof Error && error.message
          ? error.message
          : 'Could not reach the alert server. Check your connection and try again.'
      );
    } finally {
      setIsBusy(false);
    }
  };

  const description = unavailableReason ?? note ?? (enabled ? ON_NOTE : OFF_NOTE);

  return (
    <View style={styles.row} testID="rider-alerts-setting">
      <View style={styles.icon}>
        <Ionicons name="notifications-outline" size={20} color={RACING_THEME.accent} />
      </View>
      <View style={styles.copy}>
        <Text style={styles.title}>Nearby rider alerts</Text>
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.description, isError && !unavailableReason && styles.error]}
        >
          {description}
        </Text>
      </View>
      {isLoading || isBusy ? (
        <ActivityIndicator color={RACING_THEME.accent} />
      ) : (
        <Switch
          accessibilityLabel="Nearby rider alerts"
          value={enabled}
          disabled={Boolean(unavailableReason)}
          onValueChange={(value) => void onToggle(value)}
          trackColor={{ false: RACING_THEME.surfaceRaised, true: RACING_THEME.primary }}
          thumbColor={RACING_THEME.text}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 86, flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 12 },
  icon: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
    backgroundColor: RACING_THEME.surfaceRaised,
  },
  copy: { flex: 1 },
  title: { color: RACING_THEME.text, fontSize: 15, fontWeight: '800' },
  description: { marginTop: 4, color: RACING_THEME.textMuted, fontSize: 12, lineHeight: 17 },
  error: { color: RACING_THEME.danger },
});
