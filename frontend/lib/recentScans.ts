import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import type { CalculationResult } from './appSupport';
import type { ScanConfidence, ScanSources } from './scanConfidence';

/**
 * Recent jump scans, kept on this device only (AsyncStorage, works on web too).
 * These feed "Recent" on the Ride screen and the Jumps tab. Saved Spots (the
 * older, richer log with location and sharing) is separate and unchanged.
 */
export interface RecentScan {
  id: string;
  name: string;
  createdAt: number;
  result: CalculationResult;
  sources: ScanSources;
  confidence: ScanConfidence;
  /** GPS accuracy (meters) of the fix taken when the scan ran, if any. */
  gpsAccuracyM: number | null;
}

const STORAGE_KEY = 'wreckless_recent_scans_v1';
const MAX_SCANS = 30;

type Listener = (scans: RecentScan[]) => void;
const listeners = new Set<Listener>();
let cache: RecentScan[] | null = null;

export async function listRecentScans(): Promise<RecentScan[]> {
  if (cache) return cache;
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as RecentScan[]) : [];
    cache = Array.isArray(parsed) ? parsed.filter((scan) => scan && scan.result) : [];
  } catch (error) {
    console.error('Could not read recent scans:', error);
    cache = [];
  }
  return cache;
}

async function write(scans: RecentScan[]) {
  cache = scans;
  listeners.forEach((listener) => listener(scans));
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(scans));
  } catch (error) {
    console.error('Could not save recent scans:', error);
  }
}

export async function addRecentScan(scan: Omit<RecentScan, 'id' | 'createdAt'>): Promise<RecentScan> {
  const entry: RecentScan = {
    ...scan,
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: Date.now(),
  };
  const scans = await listRecentScans();
  await write([entry, ...scans].slice(0, MAX_SCANS));
  return entry;
}

export async function updateRecentScan(id: string, patch: Partial<Omit<RecentScan, 'id'>>) {
  const scans = await listRecentScans();
  await write(scans.map((scan) => (scan.id === id ? { ...scan, ...patch } : scan)));
}

export async function deleteRecentScan(id: string) {
  const scans = await listRecentScans();
  await write(scans.filter((scan) => scan.id !== id));
}

export async function getRecentScan(id: string): Promise<RecentScan | null> {
  const scans = await listRecentScans();
  return scans.find((scan) => scan.id === id) ?? null;
}

export function useRecentScans() {
  const [scans, setScans] = useState<RecentScan[]>(cache ?? []);
  useEffect(() => {
    let mounted = true;
    void listRecentScans().then((value) => {
      if (mounted) setScans(value);
    });
    const listener: Listener = (value) => setScans(value);
    listeners.add(listener);
    return () => {
      mounted = false;
      listeners.delete(listener);
    };
  }, []);
  const remove = useCallback((id: string) => deleteRecentScan(id), []);
  return { scans, remove };
}

/** Speed window for a result, in the result's own unit system. */
export function speedWindow(result: CalculationResult) {
  const metric = result.input_data.unit_system === 'metric';
  const low = Math.round(metric ? result.required_speed_kph : result.required_speed_mph);
  const high = Math.max(low, Math.round(metric ? result.safety_speed_kph : result.safety_speed_mph));
  return { low, high, unit: metric ? 'km/h' : 'mph' };
}

/** Plain-language name from the shape, since the app cannot see jump type. */
export function nameForJump(result: CalculationResult) {
  const metric = result.input_data.unit_system === 'metric';
  const landing = result.input_data.landing_height;
  const threshold = metric ? 0.3 : 1;
  if (landing > threshold) return 'Step-up';
  if (landing < -threshold) return 'Step-down';
  return 'Gap jump';
}

export function timeAgo(timestamp: number, now = Date.now()) {
  const seconds = Math.max(0, Math.round((now - timestamp) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

/* Opening a scan on the Ride screen from another tab (Jumps). */
type OpenListener = (id: string) => void;
const openListeners = new Set<OpenListener>();
let pendingOpenId: string | null = null;

export function requestOpenScan(id: string) {
  if (openListeners.size === 0) {
    pendingOpenId = id;
    return;
  }
  openListeners.forEach((listener) => listener(id));
}

/** Ride screen: called with a scan id whenever another tab asks to open one. */
export function useOpenScanRequests(onOpen: (id: string) => void) {
  useEffect(() => {
    openListeners.add(onOpen);
    if (pendingOpenId) {
      const id = pendingOpenId;
      pendingOpenId = null;
      onOpen(id);
    }
    return () => {
      openListeners.delete(onOpen);
    };
  }, [onOpen]);
}
