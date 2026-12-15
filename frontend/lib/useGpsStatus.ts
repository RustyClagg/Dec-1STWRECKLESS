import { useCallback, useEffect, useRef, useState } from 'react';
import * as Location from 'expo-location';

export type GpsState = 'checking' | 'off' | 'searching' | 'locked';

/**
 * Live GPS accuracy for the status chip. Never prompts on its own: it only
 * watches if permission was already granted; `enable()` asks.
 * Pass `active=false` (screen not focused) to stop watching and save battery.
 */
export function useGpsStatus(active: boolean) {
  const [state, setState] = useState<GpsState>('checking');
  const [accuracyM, setAccuracyM] = useState<number | null>(null);
  const subscriptionRef = useRef<Location.LocationSubscription | null>(null);
  const [permissionTick, setPermissionTick] = useState(0);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    (async () => {
      try {
        const permission = await Location.getForegroundPermissionsAsync();
        if (cancelled) return;
        if (permission.status !== 'granted') {
          setState('off');
          return;
        }
        setState('searching');
        const subscription = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.High, timeInterval: 2000, distanceInterval: 0 },
          (location) => {
            const accuracy = location.coords.accuracy;
            setAccuracyM(typeof accuracy === 'number' && Number.isFinite(accuracy) ? accuracy : null);
            setState('locked');
          }
        );
        if (cancelled) {
          subscription.remove();
          return;
        }
        subscriptionRef.current = subscription;
      } catch (error) {
        console.log('GPS status unavailable:', error);
        if (!cancelled) setState('off');
      }
    })();
    return () => {
      cancelled = true;
      subscriptionRef.current?.remove();
      subscriptionRef.current = null;
    };
  }, [active, permissionTick]);

  const enable = useCallback(async () => {
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status === 'granted') {
        setPermissionTick((tick) => tick + 1);
      }
    } catch (error) {
      console.log('Could not request location permission:', error);
    }
  }, []);

  return { state, accuracyM, enable };
}

/** "±3 ft" / "±1 m" for a GPS accuracy in meters. */
export function formatAccuracy(accuracyM: number, metric: boolean) {
  return metric ? `±${Math.max(1, Math.round(accuracyM))} m` : `±${Math.max(1, Math.round(accuracyM * 3.28084))} ft`;
}
