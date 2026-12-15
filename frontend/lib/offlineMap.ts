import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { useEffect, useState } from 'react';
import { Directory, File, Paths } from 'expo-file-system';

/**
 * Offline satellite maps for Track mode.
 *
 * Imagery: USGS The National Map "USGSImageryOnly" tiles. It is US government
 * public-domain data with no API key, so caching it on the phone is allowed
 * (unlike Google, Apple, Esri World Imagery or Mapbox tiles). Coverage is the
 * US only, and USGS serves real imagery up to zoom 16; closer than that we
 * stretch the zoom-16 tiles.
 *
 * Native: tiles are saved as files under <documents>/offline-tiles/<areaId>/.
 * Web: tiles go in the browser Cache API (works on a Chromebook preview), and
 * the page falls back to live tiles when that is not available.
 */
export const TILE_URL = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile';
export const ATTRIBUTION = 'Imagery: USGS';
export const MIN_ZOOM = 13;
/** Highest zoom USGS has real imagery for. */
export const MAX_ZOOM = 16;
export const MAX_TILES = 1500;
/** Average size seen for USGS JPEG tiles (20–30 KB). Used for the estimate only. */
export const AVG_TILE_BYTES = 26 * 1024;
export const WARN_BYTES = 25 * 1024 * 1024;
export const AREA_RADII_M = [500, 1000, 2000] as const;
export const DEFAULT_RADIUS_M = 1000;
/** Padding around a saved track's bounding box. */
export const TRACK_PAD_M = 200;

const STORAGE_KEY = 'wreckless_offline_maps_v1';
const WEB_CACHE = 'wreckless-usgs-tiles-v1';
const CONCURRENCY = 4;

export type BBox = { n: number; s: number; e: number; w: number };
export type Tile = { z: number; x: number; y: number };

export interface OfflineArea {
  id: string;
  kind: 'track' | 'area';
  trackId?: string;
  name: string;
  bbox: BBox;
  minZoom: number;
  maxZoom: number;
  tileCount: number;
  /** Tiles actually saved (some can fail, e.g. outside US coverage). */
  savedTiles: number;
  bytes: number;
  savedAt: number;
}

export const tileUrl = (t: Tile) => `${TILE_URL}/${t.z}/${t.y}/${t.x}`;
const tileKey = (t: Tile) => `${t.z}/${t.x}/${t.y}`;

/* ---------- Web Mercator math ---------- */

export function lngToX(lng: number, z: number) {
  return ((lng + 180) / 360) * 2 ** z;
}
export function latToY(lat: number, z: number) {
  const r = (Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z;
}
export function metersPerPixel(lat: number, z: number) {
  return (156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** z;
}

export function bboxAround(center: { lat: number; lng: number }, radiusM: number): BBox {
  const dLat = radiusM / 111320;
  const dLng = radiusM / (111320 * Math.cos((center.lat * Math.PI) / 180));
  return { n: center.lat + dLat, s: center.lat - dLat, e: center.lng + dLng, w: center.lng - dLng };
}

export function bboxOfPath(path: { lat: number; lng: number }[], padM: number): BBox | null {
  if (path.length === 0) return null;
  let n = -90;
  let s = 90;
  let e = -180;
  let w = 180;
  for (const p of path) {
    n = Math.max(n, p.lat);
    s = Math.min(s, p.lat);
    e = Math.max(e, p.lng);
    w = Math.min(w, p.lng);
  }
  const midLat = (n + s) / 2;
  const dLat = padM / 111320;
  const dLng = padM / (111320 * Math.cos((midLat * Math.PI) / 180));
  return { n: n + dLat, s: s - dLat, e: e + dLng, w: w - dLng };
}

function tileRange(b: BBox, z: number) {
  const max = 2 ** z - 1;
  const clamp = (v: number) => Math.max(0, Math.min(max, Math.floor(v)));
  return { x0: clamp(lngToX(b.w, z)), x1: clamp(lngToX(b.e, z)), y0: clamp(latToY(b.n, z)), y1: clamp(latToY(b.s, z)) };
}

export function countTiles(b: BBox, minZoom = MIN_ZOOM, maxZoom = MAX_ZOOM) {
  let count = 0;
  for (let z = minZoom; z <= maxZoom; z += 1) {
    const r = tileRange(b, z);
    count += (r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1);
  }
  return count;
}

export function tilesFor(b: BBox, minZoom = MIN_ZOOM, maxZoom = MAX_ZOOM): Tile[] {
  const out: Tile[] = [];
  for (let z = minZoom; z <= maxZoom; z += 1) {
    const r = tileRange(b, z);
    for (let x = r.x0; x <= r.x1; x += 1) for (let y = r.y0; y <= r.y1; y += 1) out.push({ z, x, y });
  }
  return out;
}

export function estimate(b: BBox) {
  const tiles = countTiles(b);
  return { tiles, bytes: tiles * AVG_TILE_BYTES, tooBig: tiles > MAX_TILES, heavy: tiles * AVG_TILE_BYTES > WARN_BYTES };
}

export function formatMB(bytes: number) {
  const mb = bytes / (1024 * 1024);
  if (mb < 0.1) return '<0.1 MB';
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

export function bboxContains(outer: BBox, inner: BBox) {
  return outer.n >= inner.n && outer.s <= inner.s && outer.e >= inner.e && outer.w <= inner.w;
}

/* ---------- Registry (which areas are saved) ---------- */

type Listener = (areas: OfflineArea[]) => void;
const listeners = new Set<Listener>();
let cache: OfflineArea[] | null = null;

export async function listAreas(): Promise<OfflineArea[]> {
  if (cache) return cache;
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as OfflineArea[]) : [];
    cache = Array.isArray(parsed) ? parsed.filter((a) => a && a.bbox) : [];
  } catch (error) {
    console.error('Could not read offline maps:', error);
    cache = [];
  }
  return cache;
}

async function writeAreas(areas: OfflineArea[]) {
  cache = areas;
  listeners.forEach((l) => l(areas));
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(areas));
  } catch (error) {
    console.error('Could not save offline maps:', error);
  }
}

export function useOfflineAreas() {
  const [areas, setAreas] = useState<OfflineArea[]>(cache ?? []);
  const [loaded, setLoaded] = useState(cache !== null);
  useEffect(() => {
    let alive = true;
    void listAreas().then((list) => {
      if (alive) {
        setAreas(list);
        setLoaded(true);
      }
    });
    const l: Listener = (list) => setAreas(list);
    listeners.add(l);
    return () => {
      alive = false;
      listeners.delete(l);
    };
  }, []);
  return { areas, loaded };
}

/** Which saved area holds this tile, if any. Used by the map to load offline first. */
export function areaForTile(areas: OfflineArea[], t: Tile): OfflineArea | null {
  if (t.z < MIN_ZOOM || t.z > MAX_ZOOM) return null;
  for (const a of areas) {
    if (t.z < a.minZoom || t.z > a.maxZoom) continue;
    const r = tileRange(a.bbox, t.z);
    if (t.x >= r.x0 && t.x <= r.x1 && t.y >= r.y0 && t.y <= r.y1) return a;
  }
  return null;
}

export const trackAreaId = (trackId: string) => `track-${trackId}`;

/* ---------- Tile storage ---------- */

const isWeb = Platform.OS === 'web';
const webCacheOk = () => isWeb && typeof caches !== 'undefined';

function areaDir(areaId: string) {
  return new Directory(Paths.document, 'offline-tiles', areaId);
}
function tileFile(areaId: string, t: Tile) {
  return new File(areaDir(areaId), `${t.z}_${t.x}_${t.y}.jpg`);
}

/** Saves one tile. Returns its size in bytes, or 0 when the server had no imagery. */
async function saveTile(areaId: string, t: Tile): Promise<number> {
  const url = tileUrl(t);
  if (isWeb) {
    if (!webCacheOk()) return 0;
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok || !(res.headers.get('content-type') ?? '').startsWith('image')) return 0;
    const blob = await res.clone().blob();
    const store = await caches.open(WEB_CACHE);
    await store.put(url, res);
    return blob.size;
  }
  const file = tileFile(areaId, t);
  if (file.exists) file.delete();
  try {
    const saved = await File.downloadFileAsync(url, file);
    const size = saved.size ?? 0;
    // A 404 from USGS is a small HTML page, not a JPEG.
    if (size < 1500) {
      saved.delete();
      return 0;
    }
    return size;
  } catch {
    if (file.exists) file.delete();
    return 0;
  }
}

const webUrls = new Map<string, string>();

/**
 * Where to load a tile from: the saved copy when it is in an offline area,
 * otherwise the live USGS tile (used only when online).
 */
export async function resolveTileSrc(areas: OfflineArea[], t: Tile): Promise<{ uri: string; offline: boolean }> {
  const area = areaForTile(areas, t);
  const live = tileUrl(t);
  if (!area) return { uri: live, offline: false };
  if (isWeb) {
    if (!webCacheOk()) return { uri: live, offline: false };
    const key = tileKey(t);
    const known = webUrls.get(key);
    if (known) return { uri: known, offline: true };
    try {
      const store = await caches.open(WEB_CACHE);
      const hit = await store.match(live);
      if (!hit) return { uri: live, offline: false };
      const objectUrl = URL.createObjectURL(await hit.blob());
      webUrls.set(key, objectUrl);
      return { uri: objectUrl, offline: true };
    } catch {
      return { uri: live, offline: false };
    }
  }
  try {
    const file = tileFile(area.id, t);
    if (file.exists) return { uri: file.uri, offline: true };
  } catch {
    // fall through to live
  }
  return { uri: live, offline: false };
}

/** Synchronous best guess, so tiles render on the first frame on native. */
export function quickTileSrc(areas: OfflineArea[], t: Tile): string {
  const area = areaForTile(areas, t);
  if (area && !isWeb) {
    try {
      const file = tileFile(area.id, t);
      if (file.exists) return file.uri;
    } catch {
      // ignore
    }
  }
  if (area && isWeb) {
    const known = webUrls.get(tileKey(t));
    if (known) return known;
  }
  return tileUrl(t);
}

export type DownloadProgress = { done: number; total: number; bytes: number; failed: number };

export interface DownloadHandle {
  cancel: () => void;
  /** Set by the UI when the rider tapped Cancel. */
  cancelledByUser?: boolean;
  promise: Promise<OfflineArea | null>;
}

/**
 * Downloads every tile in `bbox` (zoom 13–16) and records the area.
 * Resolves null when cancelled (partial files are removed) or when nothing could be saved.
 */
export function downloadArea(
  input: { id: string; kind: OfflineArea['kind']; trackId?: string; name: string; bbox: BBox },
  onProgress: (p: DownloadProgress) => void
): DownloadHandle {
  let cancelled = false;
  const promise = (async () => {
    const tiles = tilesFor(input.bbox);
    if (tiles.length > MAX_TILES) throw new Error(`Too many tiles (${tiles.length}). Pick a smaller area.`);
    if (!isWeb) areaDir(input.id).create({ intermediates: true, idempotent: true });
    const progress: DownloadProgress = { done: 0, total: tiles.length, bytes: 0, failed: 0 };
    onProgress({ ...progress });
    let next = 0;
    const worker = async () => {
      while (!cancelled && next < tiles.length) {
        const t = tiles[next];
        next += 1;
        let size = 0;
        try {
          size = await saveTile(input.id, t);
        } catch {
          size = 0;
        }
        if (cancelled) return;
        progress.done += 1;
        if (size > 0) progress.bytes += size;
        else progress.failed += 1;
        onProgress({ ...progress });
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    if (cancelled) {
      await removeTiles(input.id, input.bbox);
      return null;
    }
    const saved = progress.done - progress.failed;
    if (saved === 0) {
      await removeTiles(input.id, input.bbox);
      return null;
    }
    const area: OfflineArea = {
      ...input,
      minZoom: MIN_ZOOM,
      maxZoom: MAX_ZOOM,
      tileCount: tiles.length,
      savedTiles: saved,
      bytes: progress.bytes,
      savedAt: Date.now(),
    };
    const list = (await listAreas()).filter((a) => a.id !== area.id);
    await writeAreas([area, ...list]);
    return area;
  })();
  return { cancel: () => (cancelled = true), promise };
}

async function removeTiles(areaId: string, bbox: BBox) {
  if (isWeb) {
    if (!webCacheOk()) return;
    const others = (await listAreas()).filter((a) => a.id !== areaId);
    const store = await caches.open(WEB_CACHE);
    // Keep tiles another saved area still needs.
    await Promise.all(
      tilesFor(bbox).map(async (t) => {
        if (areaForTile(others, t)) return;
        webUrls.delete(tileKey(t));
        await store.delete(tileUrl(t));
      })
    );
    return;
  }
  try {
    const dir = areaDir(areaId);
    if (dir.exists) dir.delete();
  } catch (error) {
    console.error('Could not delete offline tiles:', error);
  }
}

export async function deleteArea(areaId: string) {
  const list = await listAreas();
  const area = list.find((a) => a.id === areaId);
  if (!area) return;
  await writeAreas(list.filter((a) => a.id !== areaId));
  await removeTiles(area.id, area.bbox);
}

export async function deleteAllAreas() {
  const list = await listAreas();
  await writeAreas([]);
  for (const a of list) await removeTiles(a.id, a.bbox);
}

export function totalBytes(areas: OfflineArea[]) {
  return areas.reduce((sum, a) => sum + a.bytes, 0);
}
