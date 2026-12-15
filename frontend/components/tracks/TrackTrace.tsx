import React, { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Polyline, Rect } from 'react-native-svg';
import { AccessibilityText as Text } from '@/lib/accessibilityMode';
import { GATE_RADIUS_M } from '@/lib/tracks';
import { ATTRIBUTION, MAX_ZOOM, latToY, lngToX, metersPerPixel, useOfflineAreas } from '@/lib/offlineMap';
import { RADIUS, V2 } from '@/lib/v2Theme';
import SatelliteTiles, { type PlacedTile } from './SatelliteTiles';

type LL = { lat: number; lng: number };

/** Reference zoom for the math; screen pixels are a scaled view of it. */
const REF_Z = 20;
const TILE = 256;
const MAX_VISIBLE_TILES = 48;

/**
 * A top-down trace of a track over USGS satellite imagery (saved offline when
 * the rider downloaded the area, live otherwise). Without imagery it is still a
 * plain trace on dark. `path` is the saved track (white), `live` is what is
 * being ridden now (red), `rider` is the current position. Start gate green,
 * finish gate checkered.
 */
export default function TrackTrace({
  path,
  live,
  rider,
  height = 220,
  showGates = true,
  satellite = true,
  label,
}: {
  path?: LL[];
  live?: LL[];
  rider?: LL | null;
  height?: number;
  showGates?: boolean;
  satellite?: boolean;
  label?: string;
}) {
  const [width, setWidth] = useState(340);
  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w > 0 && w !== width) setWidth(w);
  };
  const { areas } = useOfflineAreas();
  const [status, setStatus] = useState<Record<string, { s: 'ok' | 'fail'; offline: boolean }>>({});
  const onStatus = useCallback((key: string, s: 'ok' | 'fail', offline: boolean) => {
    setStatus((prev) => {
      const old = prev[key];
      if (old && old.s === s && old.offline === offline) return prev;
      return { ...prev, [key]: { s, offline } };
    });
  }, []);

  const geometry = useMemo(() => {
    const all: LL[] = [...(path ?? []), ...(live ?? []), ...(rider ? [rider] : [])];
    if (all.length === 0) return null;
    const wx = (p: LL) => lngToX(p.lng, REF_Z) * TILE;
    const wy = (p: LL) => latToY(p.lat, REF_Z) * TILE;
    const xs = all.map(wx);
    const ys = all.map(wy);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const midLat = all.reduce((sum, p) => sum + p.lat, 0) / all.length;
    // Never zoom in tighter than ~160 m across: a parked rider is not a smear, and
    // USGS imagery stops at zoom 16 (about 2 m per pixel), so closer only blurs.
    const minSpan = 160 / metersPerPixel(midLat, REF_Z);
    const spanX = Math.max(minSpan, maxX - minX);
    const spanY = Math.max(minSpan, maxY - minY);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const pad = 22;
    const scale = Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanY);
    const screen = (p: LL) => ({ x: width / 2 + (wx(p) - cx) * scale, y: height / 2 + (wy(p) - cy) * scale });
    const line = (list?: LL[]) =>
      (list ?? [])
        .map((p) => {
          const s = screen(p);
          return `${s.x.toFixed(1)},${s.y.toFixed(1)}`;
        })
        .join(' ');
    const mpp = metersPerPixel(midLat, REF_Z) / scale;

    // Tiles: pick the tile zoom nearest the view, capped at what USGS has.
    const zf = REF_Z + Math.log2(scale);
    const zt = Math.max(0, Math.min(MAX_ZOOM, Math.round(zf)));
    const worldPerTile = TILE * 2 ** (REF_Z - zt);
    const size = worldPerTile * scale;
    const left = cx - width / 2 / scale;
    const top = cy - height / 2 / scale;
    const x0 = Math.floor(left / worldPerTile);
    const x1 = Math.floor((left + width / scale) / worldPerTile);
    const y0 = Math.floor(top / worldPerTile);
    const y1 = Math.floor((top + height / scale) / worldPerTile);
    const tiles: PlacedTile[] = [];
    if ((x1 - x0 + 1) * (y1 - y0 + 1) <= MAX_VISIBLE_TILES) {
      for (let x = x0; x <= x1; x += 1) {
        for (let y = y0; y <= y1; y += 1) {
          tiles.push({
            z: zt,
            x,
            y,
            key: `${zt}/${x}/${y}`,
            left: Math.round((x * worldPerTile - cx) * scale + width / 2),
            top: Math.round((y * worldPerTile - cy) * scale + height / 2),
            size: Math.ceil(size),
          });
        }
      }
    }
    return { screen, line, gateR: Math.max(6, GATE_RADIUS_M / mpp), tiles };
  }, [path, live, rider, height, width]);

  const start = path && path.length > 0 ? path[0] : live && live.length > 0 ? live[0] : null;
  const finish = path && path.length > 1 ? path[path.length - 1] : null;

  const tiles = satellite && geometry ? geometry.tiles : [];
  const states = tiles.map((t) => status[t.key]);
  const okCount = states.filter((s) => s?.s === 'ok').length;
  const failCount = states.filter((s) => s?.s === 'fail').length;
  const allOffline = okCount > 0 && states.every((s) => !s || s.s !== 'ok' || s.offline);
  const imageryMissing = tiles.length > 0 && okCount === 0 && failCount >= Math.min(tiles.length, 2);
  const hasImagery = okCount > 0;

  return (
    <View style={[styles.box, { height }]} accessibilityLabel={label ?? 'Track trace'} onLayout={onLayout}>
      {tiles.length > 0 ? <SatelliteTiles tiles={tiles} areas={areas} onStatus={onStatus} /> : null}
      {hasImagery ? <View style={styles.scrim} pointerEvents="none" /> : null}
      {geometry ? (
        <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={StyleSheet.absoluteFill}>
          {path && path.length > 1 ? (
            <>
              {hasImagery ? <Polyline points={geometry.line(path)} fill="none" stroke={V2.black} strokeOpacity={0.7} strokeWidth={9} strokeLinejoin="round" strokeLinecap="round" /> : null}
              <Polyline points={geometry.line(path)} fill="none" stroke={hasImagery ? V2.white : V2.muted} strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" />
            </>
          ) : null}
          {live && live.length > 1 ? (
            <>
              {hasImagery ? <Polyline points={geometry.line(live)} fill="none" stroke={V2.black} strokeOpacity={0.7} strokeWidth={9} strokeLinejoin="round" strokeLinecap="round" /> : null}
              <Polyline points={geometry.line(live)} fill="none" stroke={V2.red} strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" />
            </>
          ) : null}
          {showGates && start ? <Gate at={geometry.screen(start)} r={geometry.gateR} color={V2.hold} /> : null}
          {showGates && finish ? <FinishGate at={geometry.screen(finish)} r={geometry.gateR} /> : null}
          {rider ? (
            <>
              <Circle cx={geometry.screen(rider).x} cy={geometry.screen(rider).y} r={11} fill={V2.faster} opacity={0.35} />
              <Circle cx={geometry.screen(rider).x} cy={geometry.screen(rider).y} r={6} fill={V2.white} stroke={V2.faster} strokeWidth={3} />
            </>
          ) : null}
        </Svg>
      ) : (
        <Text style={styles.empty}>Waiting for GPS…</Text>
      )}
      {hasImagery ? (
        <View style={styles.attrib} pointerEvents="none">
          <Text style={styles.attribText}>
            {allOffline ? 'OFFLINE · ' : ''}
            {ATTRIBUTION}
          </Text>
        </View>
      ) : null}
      {imageryMissing ? (
        <View style={styles.missing} pointerEvents="none">
          <Text style={styles.missingText}>No satellite imagery: offline, or outside the US (USGS covers the US only).</Text>
        </View>
      ) : null}
    </View>
  );
}

function Gate({ at, r, color }: { at: { x: number; y: number }; r: number; color: string }) {
  return (
    <>
      <Circle cx={at.x} cy={at.y} r={r} fill={color} opacity={0.18} />
      <Circle cx={at.x} cy={at.y} r={7} fill={color} stroke={V2.black} strokeWidth={2} />
    </>
  );
}

function FinishGate({ at, r }: { at: { x: number; y: number }; r: number }) {
  const s = 5;
  return (
    <>
      <Circle cx={at.x} cy={at.y} r={r} fill={V2.white} opacity={0.12} />
      <Rect x={at.x - s} y={at.y - s} width={s} height={s} fill={V2.white} />
      <Rect x={at.x} y={at.y - s} width={s} height={s} fill={V2.black} />
      <Rect x={at.x - s} y={at.y} width={s} height={s} fill={V2.black} />
      <Rect x={at.x} y={at.y} width={s} height={s} fill={V2.white} />
      <Rect x={at.x - s} y={at.y - s} width={s * 2} height={s * 2} fill="none" stroke={V2.white} strokeWidth={1.5} />
    </>
  );
}

const styles = StyleSheet.create({
  box: {
    width: '100%',
    borderRadius: RADIUS.card,
    backgroundColor: V2.surface,
    borderWidth: 1,
    borderColor: V2.line,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: { color: V2.muted, fontSize: 16, fontWeight: '700' },
  scrim: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.18)' },
  attrib: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: 'rgba(0,0,0,0.65)',
  },
  attribText: { color: V2.white, fontSize: 11, fontWeight: '800' },
  missing: { position: 'absolute', left: 8, right: 8, bottom: 6 },
  missingText: { color: V2.dim, fontSize: 12, fontWeight: '700', textAlign: 'center' },
});
