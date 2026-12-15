import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import * as Location from 'expo-location';
import { fromXY, toXY, type TrackPoint } from './tracks';

export type TrackFix = TrackPoint & { accuracyM: number | null; speedMps: number | null };
export type TrackGpsState = 'idle' | 'asking' | 'denied' | 'searching' | 'live' | 'simulated';

/**
 * Simulated GPS is for previewing on web (a Chromebook has no real GPS) and
 * for development builds. Real phones in release builds always use real GPS.
 */
export const CAN_SIMULATE = Platform.OS === 'web' || __DEV__;
let simulateDefault = Platform.OS === 'web';
export const getSimulateDefault = () => simulateDefault;
export const setSimulateDefault = (value: boolean) => {
  simulateDefault = value && CAN_SIMULATE;
};

// Wofford Heights, CA (Kern River Valley), inside USGS imagery coverage.
const SIM_ORIGIN = { lat: 35.7166, lng: -118.4521 };
const SIM_SPEED_MPS = 12;
const SIM_TICK_MS = 500;

/**
 * Feeds GPS fixes to `onFix` while `active`. Real GPS via expo-location, or a
 * simulated rider when `simulate` is on: a made-up loop when `replay` is
 * empty, or a ride along `replay` (a saved track) with a short run-up before
 * the start gate and a roll-out past the finish.
 */
export function useTrackGps({
  active,
  simulate,
  replay,
  onFix,
}: {
  active: boolean;
  simulate: boolean;
  replay?: TrackPoint[];
  onFix: (fix: TrackFix) => void;
}) {
  const [state, setState] = useState<TrackGpsState>('idle');
  const [lastFix, setLastFix] = useState<TrackFix | null>(null);
  const onFixRef = useRef(onFix);
  useEffect(() => {
    onFixRef.current = onFix;
  }, [onFix]);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    if (!active) {
      setState('idle');
      return;
    }
    let cancelled = false;
    const emit = (fix: TrackFix) => {
      if (cancelled) return;
      setLastFix(fix);
      onFixRef.current(fix);
    };

    if (simulate) {
      setState('simulated');
      const course = buildSimCourse(replay);
      let travelled = 0;
      const speed = SIM_SPEED_MPS * (replay && replay.length > 1 ? 0.9 + Math.random() * 0.2 : 1);
      const timer = setInterval(() => {
        travelled += (speed * SIM_TICK_MS) / 1000;
        const p = course.at(travelled);
        const jitter = () => (Math.random() - 0.5) * 1.2;
        const ll = fromXY(course.origin, p.x + jitter(), p.y + jitter());
        emit({ lat: ll.lat, lng: ll.lng, t: Date.now(), accuracyM: 4, speedMps: p.done ? 0 : speed });
      }, SIM_TICK_MS);
      return () => {
        cancelled = true;
        clearInterval(timer);
      };
    }

    let subscription: Location.LocationSubscription | null = null;
    (async () => {
      try {
        setState('asking');
        const permission = await Location.requestForegroundPermissionsAsync();
        if (cancelled) return;
        if (permission.status !== 'granted') {
          setState('denied');
          return;
        }
        setState('searching');
        const sub = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 0 },
          (location) => {
            const accuracy = location.coords.accuracy;
            const speed = location.coords.speed;
            setState('live');
            emit({
              lat: location.coords.latitude,
              lng: location.coords.longitude,
              t: location.timestamp || Date.now(),
              accuracyM: typeof accuracy === 'number' && Number.isFinite(accuracy) ? accuracy : null,
              speedMps: typeof speed === 'number' && Number.isFinite(speed) && speed >= 0 ? speed : null,
            });
          }
        );
        if (cancelled) {
          sub.remove();
          return;
        }
        subscription = sub;
      } catch (error) {
        console.log('Track GPS unavailable:', error);
        if (!cancelled) setState('denied');
      }
    })();
    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, [active, simulate, replay, retryTick]);

  const retry = useCallback(() => setRetryTick((tick) => tick + 1), []);
  return { state, lastFix, retry };
}

type XY = { x: number; y: number };

function buildSimCourse(replay?: TrackPoint[]) {
  let origin = SIM_ORIGIN;
  let points: XY[];
  let loop = false;
  if (replay && replay.length > 1) {
    origin = replay[0];
    const xy = replay.map((p) => toXY(origin, p));
    const lead = offsetAway(xy[0], xy[Math.min(3, xy.length - 1)], 35);
    const tail = offsetAway(xy[xy.length - 1], xy[Math.max(0, xy.length - 4)], 25);
    points = [lead, ...xy, tail];
  } else {
    // A wiggly ~330 m practice loop.
    points = [];
    for (let i = 0; i <= 120; i += 1) {
      const a = (i / 120) * Math.PI * 2;
      points.push({ x: 70 * Math.cos(a) + 14 * Math.cos(3 * a) - 84, y: 42 * Math.sin(a) + 10 * Math.sin(2 * a) });
    }
    loop = true;
  }
  const cumulative = [0];
  for (let i = 1; i < points.length; i += 1) {
    cumulative.push(cumulative[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
  }
  const total = cumulative[cumulative.length - 1];
  return {
    origin,
    at(distance: number): XY & { done: boolean } {
      let d = distance;
      let done = false;
      if (loop) d = total > 0 ? d % total : 0;
      else if (d >= total) {
        d = total;
        done = true;
      }
      let i = 1;
      while (i < cumulative.length - 1 && cumulative[i] < d) i += 1;
      const span = cumulative[i] - cumulative[i - 1] || 1;
      const u = Math.min(1, Math.max(0, (d - cumulative[i - 1]) / span));
      return {
        x: points[i - 1].x + u * (points[i].x - points[i - 1].x),
        y: points[i - 1].y + u * (points[i].y - points[i - 1].y),
        done,
      };
    },
  };
}

/** A point `meters` from `from`, heading directly away from `toward`. */
function offsetAway(from: XY, toward: XY, meters: number): XY {
  const dx = from.x - toward.x;
  const dy = from.y - toward.y;
  const len = Math.hypot(dx, dy) || 1;
  return { x: from.x + (dx / len) * meters, y: from.y + (dy / len) * meters };
}
