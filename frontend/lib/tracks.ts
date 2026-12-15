import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

/**
 * Rider-made tracks, kept on this device only (AsyncStorage, works on web too).
 *
 * A track is a GPS breadcrumb the rider recorded between a START they tapped
 * and a FINISH they tapped. Each track keeps its best times in TOP_SLOTS
 * leaderboard slots. GPS timing is approximate (about ±1–2 s), and the UI says so.
 */
export interface TrackPoint {
  lat: number;
  lng: number;
  /** ms since epoch of the GPS fix */
  t: number;
}

export interface TrackTime {
  id: string;
  /** Run time in ms */
  ms: number;
  /** When the run happened (ms since epoch) */
  at: number;
  /** True when start or finish was tapped by hand instead of the GPS gate. */
  manual: boolean;
}

export interface Track {
  id: string;
  name: string;
  createdAt: number;
  path: TrackPoint[];
  distanceM: number;
  /** How long the recording ride took, in ms. */
  recordedMs: number;
  /** Best times, fastest first, at most TOP_SLOTS. */
  times: TrackTime[];
}

export const TOP_SLOTS = 5;
/** Start/finish gate radius in meters. */
export const GATE_RADIUS_M = 12;
/** Farther than this from the recorded path counts as off course. */
export const OFF_COURSE_M = 30;
const MAX_POINTS = 2000;
const STORAGE_KEY = 'wreckless_tracks_v1';

type Listener = (tracks: Track[]) => void;
const listeners = new Set<Listener>();
let cache: Track[] | null = null;

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export async function listTracks(): Promise<Track[]> {
  if (cache) return cache;
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Track[]) : [];
    cache = Array.isArray(parsed) ? parsed.filter((track) => track && Array.isArray(track.path)) : [];
  } catch (error) {
    console.error('Could not read tracks:', error);
    cache = [];
  }
  return cache;
}

async function write(tracks: Track[]) {
  cache = tracks;
  listeners.forEach((listener) => listener(tracks));
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(tracks));
  } catch (error) {
    console.error('Could not save tracks:', error);
  }
}

export async function addTrack(input: { name: string; path: TrackPoint[]; recordedMs: number }): Promise<Track> {
  const path = downsample(input.path, MAX_POINTS);
  const track: Track = {
    id: newId(),
    name: input.name.trim() || 'My track',
    createdAt: Date.now(),
    path,
    distanceM: pathDistance(path),
    recordedMs: input.recordedMs,
    times: [],
  };
  const tracks = await listTracks();
  await write([track, ...tracks]);
  return track;
}

export async function deleteTrack(id: string) {
  const tracks = await listTracks();
  await write(tracks.filter((track) => track.id !== id));
}

export async function renameTrack(id: string, name: string) {
  const tracks = await listTracks();
  await write(tracks.map((track) => (track.id === id ? { ...track, name: name.trim() || track.name } : track)));
}

/**
 * Offer a finished run to the track's leaderboard.
 * Returns the slot it landed in (0 = new personal best), or null when it was
 * slower than every one of the TOP_SLOTS times and was not kept.
 */
export async function addTrackTime(
  trackId: string,
  run: { ms: number; manual: boolean; at?: number }
): Promise<{ slot: number | null; previousBestMs: number | null }> {
  const tracks = await listTracks();
  const track = tracks.find((item) => item.id === trackId);
  if (!track) return { slot: null, previousBestMs: null };
  const entry: TrackTime = { id: newId(), ms: Math.round(run.ms), at: run.at ?? Date.now(), manual: run.manual };
  const previousBestMs = track.times[0]?.ms ?? null;
  const times = [...track.times, entry].sort((a, b) => a.ms - b.ms).slice(0, TOP_SLOTS);
  const slotIndex = times.findIndex((time) => time.id === entry.id);
  await write(tracks.map((item) => (item.id === trackId ? { ...item, times } : item)));
  return { slot: slotIndex >= 0 ? slotIndex : null, previousBestMs };
}

export async function deleteTrackTime(trackId: string, timeId: string) {
  const tracks = await listTracks();
  await write(
    tracks.map((track) =>
      track.id === trackId ? { ...track, times: track.times.filter((time) => time.id !== timeId) } : track
    )
  );
}

export function useTracks() {
  const [tracks, setTracks] = useState<Track[]>(cache ?? []);
  useEffect(() => {
    let mounted = true;
    void listTracks().then((value) => {
      if (mounted) setTracks(value);
    });
    const listener: Listener = (value) => setTracks(value);
    listeners.add(listener);
    return () => {
      mounted = false;
      listeners.delete(listener);
    };
  }, []);
  const remove = useCallback((id: string) => deleteTrack(id), []);
  return { tracks, remove };
}

/* ---------- Geometry ---------- */

const EARTH_R = 6371000;
const toRad = (deg: number) => (deg * Math.PI) / 180;

/** Great-circle distance in meters. */
export function haversine(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function pathDistance(path: { lat: number; lng: number }[]) {
  let total = 0;
  for (let i = 1; i < path.length; i += 1) total += haversine(path[i - 1], path[i]);
  return total;
}

/** Local flat x/y (meters) around an origin; fine for a track a few km across. */
export function toXY(origin: { lat: number; lng: number }, p: { lat: number; lng: number }) {
  return {
    x: toRad(p.lng - origin.lng) * EARTH_R * Math.cos(toRad(origin.lat)),
    y: toRad(p.lat - origin.lat) * EARTH_R,
  };
}

export function fromXY(origin: { lat: number; lng: number }, x: number, y: number) {
  return {
    lat: origin.lat + (y / EARTH_R) * (180 / Math.PI),
    lng: origin.lng + (x / (EARTH_R * Math.cos(toRad(origin.lat)))) * (180 / Math.PI),
  };
}

/**
 * Closest approach of the segment a→b to `gate`: distance in meters and the
 * interpolated time of that closest point. Treating each pair of fixes as a
 * segment means a fast rider whose fixes straddle the gate still triggers it.
 */
export function segmentClosest(a: TrackPoint, b: TrackPoint, gate: { lat: number; lng: number }) {
  const pa = toXY(gate, a);
  const pb = toXY(gate, b);
  const dx = pb.x - pa.x;
  const dy = pb.y - pa.y;
  const len2 = dx * dx + dy * dy;
  let u = len2 > 0 ? -(pa.x * dx + pa.y * dy) / len2 : 1;
  u = Math.max(0, Math.min(1, u));
  const x = pa.x + u * dx;
  const y = pa.y + u * dy;
  return { d: Math.sqrt(x * x + y * y), t: a.t + u * (b.t - a.t) };
}

/** Meters from `p` to the nearest point on the recorded path. */
export function distanceToPath(p: { lat: number; lng: number }, path: { lat: number; lng: number }[]) {
  if (path.length === 0) return Infinity;
  if (path.length === 1) return haversine(p, path[0]);
  let best = Infinity;
  for (let i = 1; i < path.length; i += 1) {
    const { d } = segmentClosest({ ...path[i - 1], t: 0 }, { ...path[i], t: 0 }, p);
    if (d < best) best = d;
  }
  return best;
}

function downsample(path: TrackPoint[], max: number) {
  if (path.length <= max) return path;
  const step = path.length / max;
  const out: TrackPoint[] = [];
  for (let i = 0; i < max - 1; i += 1) out.push(path[Math.floor(i * step)]);
  out.push(path[path.length - 1]);
  return out;
}

/* ---------- Formatting ---------- */

/** 1:07.4 / 42.8 s */
export function formatRunTime(ms: number) {
  const tenths = Math.max(0, Math.round(ms / 100));
  const totalSeconds = Math.floor(tenths / 10);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const t = tenths % 10;
  if (minutes === 0) return `${seconds}.${t} s`;
  return `${minutes}:${String(seconds).padStart(2, '0')}.${t}`;
}

/** Clock-style elapsed for the live recorder: 1:07 */
export function formatClock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function formatDistance(m: number, metric: boolean) {
  if (metric) return m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`;
  const ft = m * 3.28084;
  return ft >= 1320 ? `${(m / 1609.344).toFixed(2)} mi` : `${Math.round(ft)} ft`;
}

export function formatDate(at: number) {
  try {
    return new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return new Date(at).toDateString();
  }
}

/* ---------- Opening a track view from the Jumps tab ---------- */

export type TrackViewRequest = { kind: 'list' } | { kind: 'create' } | { kind: 'detail'; id: string } | { kind: 'run'; id: string };
type ViewListener = (request: TrackViewRequest) => void;
const viewListeners = new Set<ViewListener>();
let pendingView: TrackViewRequest | null = null;

export function requestTrackView(request: TrackViewRequest) {
  if (viewListeners.size === 0) {
    pendingView = request;
    return;
  }
  viewListeners.forEach((listener) => listener(request));
}

export function useTrackViewRequests(onRequest: (request: TrackViewRequest) => void) {
  useEffect(() => {
    viewListeners.add(onRequest);
    if (pendingView) {
      const request = pendingView;
      pendingView = null;
      onRequest(request);
    }
    return () => {
      viewListeners.delete(onRequest);
    };
  }, [onRequest]);
}
