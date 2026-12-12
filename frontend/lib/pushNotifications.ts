// Push notifications for nearby-rider alerts (receive side).
//
// Permission is only ever requested when the rider turns on "Nearby rider alerts" in
// Settings, never on first launch. Tokens come from Expo's push service, which needs the
// EAS projectId in app.json (extra.eas.projectId, written by `eas init`).
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import type { RiderAlertSeverity } from './appSupport';

export const RIDER_ALERT_CHANNEL_ID = 'rider-alerts';

let handlerInstalled = false;

/** Show rider alerts even while the app is open. Safe to call more than once. */
export function installNotificationHandler(): void {
  if (handlerInstalled || Platform.OS === 'web') {
    return;
  }
  handlerInstalled = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

/** Android 8+ needs the channel before a notification can use it. */
export async function ensureRiderAlertChannel(): Promise<void> {
  if (Platform.OS !== 'android') {
    return;
  }
  await Notifications.setNotificationChannelAsync(RIDER_ALERT_CHANNEL_ID, {
    name: 'Nearby rider alerts',
    description: 'A rider within 5 miles crashed and asked for help.',
    importance: Notifications.AndroidImportance.HIGH,
    sound: 'default',
    enableVibrate: true,
    vibrationPattern: [0, 400, 200, 400],
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  });
}

/** The EAS project id Expo push tokens are scoped to, or null if `eas init` was never run. */
export function getEasProjectId(): string | null {
  const fromExtra = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas
    ?.projectId;
  const fromEas = (Constants as unknown as { easConfig?: { projectId?: string } }).easConfig?.projectId;
  return fromExtra || fromEas || null;
}

export type PushRegistrationResult =
  | { ok: true; token: string }
  | { ok: false; reason: 'web' | 'simulator' | 'denied' | 'not_configured' | 'error'; message: string };

/**
 * Asks for notification permission (only call this from an explicit rider action) and
 * returns this phone's Expo push token.
 */
export async function getRiderAlertPushToken(): Promise<PushRegistrationResult> {
  if (Platform.OS === 'web') {
    return { ok: false, reason: 'web', message: 'Rider alerts need the Wreck-Less phone app.' };
  }
  if (!Device.isDevice) {
    return { ok: false, reason: 'simulator', message: 'Push alerts only work on a real phone, not a simulator.' };
  }

  await ensureRiderAlertChannel();

  const current = await Notifications.getPermissionsAsync();
  let granted = current.granted;
  if (!granted && current.canAskAgain !== false) {
    const requested = await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowSound: true, allowBadge: false },
    });
    granted = requested.granted;
  }
  if (!granted) {
    return {
      ok: false,
      reason: 'denied',
      message: 'Notifications are off for Wreck-Less. Turn them on in your phone settings to get rider alerts.',
    };
  }

  const projectId = getEasProjectId();
  if (!projectId) {
    return {
      ok: false,
      reason: 'not_configured',
      message: 'Push alerts are not set up in this build yet (missing EAS project id).',
    };
  }

  try {
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
    return { ok: true, token: data };
  } catch (error) {
    console.error('Could not get Expo push token:', error);
    return { ok: false, reason: 'error', message: 'Could not register this phone for alerts. Try again later.' };
  }
}

/** What a rider-alert push carries (see build_rider_alert_message in backend/server.py). */
export interface RiderAlertData {
  alert_id: string;
  severity: RiderAlertSeverity;
  latitude: number;
  longitude: number;
  distance_miles: number;
  sent_at: string;
}

/** Route params for /rider-alert. Everything is a string in a URL. */
export type RiderAlertParams = Record<keyof RiderAlertData, string>;

export function riderAlertParamsFromData(data: unknown): RiderAlertParams | null {
  if (!data || typeof data !== 'object') {
    return null;
  }
  const record = data as Record<string, unknown>;
  if (record.type !== 'rider_alert') {
    return null;
  }
  const latitude = Number(record.latitude);
  const longitude = Number(record.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }
  return {
    alert_id: String(record.alert_id ?? ''),
    severity: record.severity === 'injured' ? 'injured' : 'check_on_me',
    latitude: String(latitude),
    longitude: String(longitude),
    distance_miles: String(Number(record.distance_miles ?? NaN)),
    sent_at: String(record.sent_at ?? ''),
  };
}
