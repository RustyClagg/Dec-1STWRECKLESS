import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AccessibilityText as Text } from '@/lib/accessibilityMode';
import {
  AREA_RADII_M,
  bboxAround,
  bboxContains,
  bboxOfPath,
  DEFAULT_RADIUS_M,
  deleteArea,
  downloadArea,
  estimate,
  formatMB,
  MAX_TILES,
  MAX_ZOOM,
  MIN_ZOOM,
  TRACK_PAD_M,
  trackAreaId,
  useOfflineAreas,
  type BBox,
  type DownloadHandle,
  type DownloadProgress,
} from '@/lib/offlineMap';
import { MIN_TAP, RADIUS, V2 } from '@/lib/v2Theme';

type Target =
  | { kind: 'area'; center: { lat: number; lng: number } | null }
  | { kind: 'track'; trackId: string; name: string; path: { lat: number; lng: number }[] };

const radiusLabel = (m: number, metric: boolean) =>
  metric ? (m < 1000 ? `${m} m` : `${m / 1000} km`) : `${(m / 1609.34).toFixed(1)} mi`;

const AREA_KEY_DEG = 0.002;
/** Still counts as "this area" while the rider is at least this far inside a saved area's edge. */
const NEAR_M = 300;
const areaIdFor = (c: { lat: number; lng: number }, r: number) =>
  `area-${(Math.round(c.lat / AREA_KEY_DEG) * AREA_KEY_DEG).toFixed(3)}_${(Math.round(c.lng / AREA_KEY_DEG) * AREA_KEY_DEG).toFixed(3)}_${r}`;

/**
 * "Download area map": saves USGS satellite tiles for this spot (or this
 * track) on the phone so the map works with no signal at the riding spot.
 */
export default function OfflineMapCard({ target, metric }: { target: Target; metric: boolean }) {
  const { areas } = useOfflineAreas();
  const [open, setOpen] = useState(false);
  const [radius, setRadius] = useState<number>(DEFAULT_RADIUS_M);
  const [progress, setProgress] = useState<DownloadProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const handle = useRef<DownloadHandle | null>(null);
  // Freeze the center when the panel opens, so a moving rider does not change the plan mid-download.
  const [frozenCenter, setFrozenCenter] = useState<{ lat: number; lng: number } | null>(null);

  useEffect(() => () => handle.current?.cancel(), []);

  const center = target.kind === 'area' ? frozenCenter ?? target.center : null;
  const plan = useMemo((): { id: string; name: string; bbox: BBox } | null => {
    if (target.kind === 'track') {
      const bbox = bboxOfPath(target.path, TRACK_PAD_M);
      return bbox ? { id: trackAreaId(target.trackId), name: target.name, bbox } : null;
    }
    if (!center) return null;
    return {
      id: areaIdFor(center, radius),
      name: `Area ${center.lat.toFixed(3)}, ${center.lng.toFixed(3)} · ${radiusLabel(radius, metric)}`,
      bbox: bboxAround(center, radius),
    };
  }, [target, center, radius, metric]);

  const saved = useMemo(() => {
    if (!plan) return null;
    const own = areas.find((a) => a.id === plan.id);
    if (own) return { area: own, covering: false };
    if (target.kind === 'area' && center) {
      // The rider moves around inside an area they already saved: still saved.
      const near = bboxAround(center, NEAR_M);
      const area = areas.find((a) => a.kind === 'area' && bboxContains(a.bbox, near));
      if (area) return { area, covering: false };
    }
    // Another saved map already covers this spot.
    const cover = areas.find((a) => bboxContains(a.bbox, plan.bbox));
    return cover ? { area: cover, covering: true } : null;
  }, [areas, plan, target.kind, center]);

  const est = plan ? estimate(plan.bbox) : null;

  const start = () => {
    if (!plan || !est || est.tooBig) return;
    setError(null);
    setConfirmDelete(false);
    const h = downloadArea({ id: plan.id, kind: target.kind, trackId: target.kind === 'track' ? target.trackId : undefined, name: plan.name, bbox: plan.bbox }, setProgress);
    handle.current = h;
    setDownloading(true);
    h.promise
      .then((area) => {
        if (handle.current !== h) return;
        handle.current = null;
        setDownloading(false);
        setProgress(null);
        if (!area) {
          // Cancelled resolves null too; only complain when nothing saved.
          if (!h.cancelledByUser) setError('No imagery could be saved. You may be offline, or outside the US (USGS covers the US only).');
        } else {
          setOpen(false);
          setFrozenCenter(null);
        }
      })
      .catch((e: unknown) => {
        handle.current = null;
        setDownloading(false);
        setProgress(null);
        setError(e instanceof Error ? e.message : 'Download failed.');
      });
  };

  const cancel = () => {
    const h = handle.current;
    if (!h) return;
    h.cancelledByUser = true;
    h.cancel();
    handle.current = null;
    setDownloading(false);
    setProgress(null);
  };

  const remove = () => {
    if (!saved || saved.covering) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setConfirmDelete(false);
    void deleteArea(saved.area.id);
  };

  // ----- Saved -----
  if (saved && !downloading) {
    return (
      <View style={styles.card}>
        <View style={styles.badge} accessibilityRole="text" accessibilityLabel={`Offline map saved, ${formatMB(saved.area.bytes)}`}>
          <Ionicons name="cloud-done" size={22} color={V2.hold} />
          <Text style={styles.badgeText} testID="offline-badge">
            Offline map saved ✓ ({formatMB(saved.area.bytes)})
          </Text>
        </View>
        <Text style={styles.fine}>
          {saved.covering
            ? `Covered by a saved area map (${saved.area.name}). Satellite imagery works here with no signal.`
            : `Satellite imagery for this ${target.kind === 'track' ? 'track' : 'area'} is on this phone and works with no signal.`}
          {saved.area.savedTiles < saved.area.tileCount ? ` ${saved.area.tileCount - saved.area.savedTiles} tiles had no imagery.` : ''}
        </Text>
        {!saved.covering ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={confirmDelete ? 'Tap again to delete offline map' : 'Delete offline map'}
            onPress={remove}
            style={[styles.ghost, confirmDelete && { borderColor: V2.red, backgroundColor: V2.red }]}
            testID="delete-offline-map"
          >
            <Ionicons name="trash-outline" size={22} color={V2.white} />
            <Text style={styles.ghostText}>{confirmDelete ? 'TAP AGAIN TO DELETE' : 'Delete offline map'}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  }

  // ----- Closed -----
  if (!open && !downloading) {
    const disabled = !plan;
    return (
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="Download area map for offline use"
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => {
          if (target.kind === 'area') setFrozenCenter(target.center);
          setOpen(true);
        }}
        style={[styles.ghost, disabled && { opacity: 0.5 }]}
        testID="open-offline-map"
      >
        <Ionicons name="cloud-download-outline" size={24} color={V2.white} />
        <Text style={styles.ghostText}>{disabled ? 'Download area map (needs GPS)' : 'Download area map'}</Text>
      </TouchableOpacity>
    );
  }

  // ----- Open / downloading -----
  const pct = progress && progress.total > 0 ? progress.done / progress.total : 0;
  return (
    <View style={styles.card}>
      <Text style={styles.kicker}>OFFLINE SATELLITE MAP</Text>
      <Text style={styles.sub}>
        {target.kind === 'track'
          ? 'Saves satellite imagery around this track to your phone, so the map works with no signal.'
          : 'Saves satellite imagery around where you are now, so the map works with no signal at your spot.'}
      </Text>
      {target.kind === 'area' ? (
        <View style={styles.radii} accessibilityRole="radiogroup">
          {AREA_RADII_M.map((r) => (
            <TouchableOpacity
              key={r}
              accessibilityRole="radio"
              accessibilityState={{ selected: radius === r, disabled: downloading }}
              accessibilityLabel={`Radius ${radiusLabel(r, metric)}`}
              disabled={downloading}
              onPress={() => setRadius(r)}
              style={[styles.radius, radius === r && styles.radiusOn]}
              testID={`radius-${r}`}
            >
              <Text style={[styles.radiusText, radius === r && { color: V2.black }]}>{radiusLabel(r, metric)}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}
      {est ? (
        <Text style={styles.estimate} testID="offline-estimate">
          {est.tiles} tiles · about {formatMB(est.bytes)} · zoom {MIN_ZOOM}–{MAX_ZOOM}
        </Text>
      ) : null}
      {est?.tooBig ? (
        <Text style={styles.warn}>Too big: over {MAX_TILES} tiles. Pick a smaller area.</Text>
      ) : est?.heavy ? (
        <Text style={styles.warn}>That is a big download. Use Wi-Fi if you can.</Text>
      ) : null}
      {downloading && progress ? (
        <>
          <View style={styles.barTrack} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: progress.total, now: progress.done }}>
            <View style={[styles.barFill, { width: `${Math.round(pct * 100)}%` }]} />
          </View>
          <Text style={styles.fine} testID="offline-progress">
            {progress.done} / {progress.total} tiles · {formatMB(progress.bytes)}
            {progress.failed > 0 ? ` · ${progress.failed} without imagery` : ''}
          </Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Cancel download" onPress={cancel} style={styles.ghost} testID="cancel-offline-map">
            <Ionicons name="close" size={24} color={V2.white} />
            <Text style={styles.ghostText}>Cancel download</Text>
          </TouchableOpacity>
        </>
      ) : (
        <View style={styles.row}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Download map"
            accessibilityState={{ disabled: !est || est.tooBig }}
            disabled={!est || est.tooBig}
            onPress={start}
            style={[styles.primary, (!est || est.tooBig) && { opacity: 0.5 }]}
            testID="start-offline-map"
          >
            <Ionicons name="download" size={24} color={V2.black} />
            <Text style={styles.primaryText}>DOWNLOAD</Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Close"
            onPress={() => {
              setOpen(false);
              setFrozenCenter(null);
              setError(null);
            }}
            style={styles.close}
          >
            <Text style={styles.ghostText}>Not now</Text>
          </TouchableOpacity>
        </View>
      )}
      {error ? <Text style={styles.warn}>{error}</Text> : null}
      <Text style={styles.fine}>Imagery: USGS (public domain, US only).</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: RADIUS.card, backgroundColor: V2.surface, borderWidth: 1, borderColor: V2.line, padding: 14, gap: 10 },
  kicker: { color: V2.dim, fontSize: 13, fontWeight: '900', letterSpacing: 1.2 },
  sub: { color: V2.muted, fontSize: 15, fontWeight: '500', lineHeight: 21 },
  fine: { color: V2.dim, fontSize: 13, fontWeight: '600', lineHeight: 18 },
  estimate: { color: V2.white, fontSize: 16, fontWeight: '800' },
  warn: { color: V2.alert, fontSize: 15, fontWeight: '800' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  badgeText: { color: V2.holdInk, fontSize: 17, fontWeight: '900', flex: 1 },
  radii: { flexDirection: 'row', gap: 8 },
  radius: {
    flex: 1,
    minHeight: MIN_TAP,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: V2.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radiusOn: { backgroundColor: V2.white, borderColor: V2.white },
  radiusText: { color: V2.white, fontSize: 18, fontWeight: '900' },
  row: { flexDirection: 'row', gap: 10 },
  primary: {
    flex: 1,
    minHeight: MIN_TAP,
    borderRadius: RADIUS.button,
    backgroundColor: V2.hold,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryText: { color: V2.black, fontSize: 20, fontWeight: '900', letterSpacing: 0.5 },
  close: { minHeight: MIN_TAP, paddingHorizontal: 16, borderRadius: RADIUS.button, borderWidth: 2, borderColor: V2.line, alignItems: 'center', justifyContent: 'center' },
  ghost: {
    minHeight: MIN_TAP,
    borderRadius: RADIUS.button,
    borderWidth: 2,
    borderColor: V2.line,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 16,
  },
  ghostText: { color: V2.white, fontSize: 18, fontWeight: '800' },
  barTrack: { height: 14, borderRadius: 7, backgroundColor: V2.surface2, overflow: 'hidden' },
  barFill: { height: 14, borderRadius: 7, backgroundColor: V2.hold },
});
