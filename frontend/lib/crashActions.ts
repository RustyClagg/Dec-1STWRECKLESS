import { Alert, Linking } from 'react-native';
import * as Location from 'expo-location';
import {
  BackendConnectionError,
  BackendHttpError,
  describeNearbyAlertResult,
  getEmergencyDeviceId,
  getLastNearbyAlertSentAt,
  getRemainingAlertCooldownMs,
  isBackendConfigured,
  LocationData,
  logCallForHelp,
  sendNearbyRidersAlert,
  setLastNearbyAlertSentAt,
  updateEmergencySettings,
  type RiderAlertSeverity,
} from './appSupport';

/**
 * Crash-screen actions, shared by every screen through the SOS provider.
 * Same behavior as the v1 Ride screen: 911 opens the dialer (the rider still
 * presses Call), Alert Riders sends the Expo-push nearby alert via the backend.
 */
export type RiderAlertOutcome = { ok: boolean; title: string; message: string };

async function currentLocation(): Promise<LocationData | null> {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return null;
    const position = await Location.getCurrentPositionAsync({});
    return { latitude: position.coords.latitude, longitude: position.coords.longitude };
  } catch (error) {
    console.log('Error getting location:', error);
    return null;
  }
}

/** Logs (best effort, never awaited) and opens the dialer with 911. */
export async function dial911(): Promise<void> {
  // Logging is strictly best-effort and silent, and never delays the dialer.
  void (async () => {
    try {
      const emergencyDeviceId = await getEmergencyDeviceId();
      const location = await currentLocation();
      await logCallForHelp(emergencyDeviceId, location);
    } catch (error) {
      console.log('Error logging call-for-help attempt:', error);
    }
  })();

  try {
    // Opens the phone dialer pre-filled with 911; the rider presses Call.
    await Linking.openURL('tel:911');
  } catch {
    Alert.alert('Unable to Open Dialer', 'Please dial 911 manually from your phone.');
  }
}

/**
 * Nearby-riders alert. Pressing a severity button is the rider's consent, so
 * location sharing is switched on if it was off. Returns an outcome to show
 * inline (Alert.alert does nothing on web).
 */
export async function sendCrashRiderAlert(severity: RiderAlertSeverity): Promise<RiderAlertOutcome> {
  const lastSentAt = await getLastNearbyAlertSentAt();
  const remainingCooldownMs = getRemainingAlertCooldownMs(lastSentAt);
  if (remainingCooldownMs > 0) {
    return {
      ok: false,
      title: 'Alert already sent',
      message: `You can send another rider alert in ${Math.ceil(remainingCooldownMs / 1000)} seconds. Call 911 if you need help now.`,
    };
  }

  try {
    const emergencyDeviceId = await getEmergencyDeviceId();
    const location = await currentLocation();
    if (!location) {
      return {
        ok: false,
        title: 'Location needed',
        message: 'Allow location access so the app can find riders within 5 miles. Call 911 if you need help now.',
      };
    }

    // Store where the rider is right now: the server only accepts an alert sent
    // from near the rider's own stored location.
    await updateEmergencySettings(emergencyDeviceId, { location_sharing_enabled: true, location });

    if (!isBackendConfigured) {
      await setLastNearbyAlertSentAt(Date.now());
      return {
        ok: false,
        title: 'Could not reach riders',
        message: 'Nearby riders could not be notified because the backend is not configured. Call 911 directly for real emergencies.',
      };
    }

    const response = await sendNearbyRidersAlert(emergencyDeviceId, location, severity);
    await setLastNearbyAlertSentAt(Date.now());
    return describeNearbyAlertResult(response);
  } catch (error: unknown) {
    console.error('Could not send nearby riders alert:', error);
    const reason =
      error instanceof BackendConnectionError
        ? 'No connection to the alert server.'
        : error instanceof BackendHttpError
          ? `The alert server answered with an error (${error.status}).`
          : 'Something went wrong sending the alert.';
    return { ok: false, title: 'Alert failed', message: `${reason} Call 911 directly if you need help.` };
  }
}
