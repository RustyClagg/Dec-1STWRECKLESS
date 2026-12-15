import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Polyline, Rect } from 'react-native-svg';
import { AccessibilityText as Text } from '@/lib/accessibilityMode';
import { GATE_RADIUS_M, toXY } from '@/lib/tracks';
import { RADIUS, V2 } from '@/lib/v2Theme';

type LL = { lat: number; lng: number };

/**
 * A top-down trace of a track: no map tiles (works offline), just the line.
 * `path` is the saved track (white), `live` is what is being ridden now (red),
 * `rider` is the current position. Start gate green, finish gate checkered.
 */
export default function TrackTrace({
  path,
  live,
  rider,
  height = 220,
  showGates = true,
  label,
}: {
  path?: LL[];
  live?: LL[];
  rider?: LL | null;
  height?: number;
  showGates?: boolean;
  label?: string;
}) {
  const width = 340;
  const geometry = useMemo(() => {
    const all: LL[] = [...(path ?? []), ...(live ?? []), ...(rider ? [rider] : [])];
    if (all.length === 0) return null;
    const origin = all[0];
    const xy = (p: LL) => toXY(origin, p);
    const pts = all.map(xy);
    let minX = Math.min(...pts.map((p) => p.x));
    let maxX = Math.max(...pts.map((p) => p.x));
    let minY = Math.min(...pts.map((p) => p.y));
    let maxY = Math.max(...pts.map((p) => p.y));
    // Never zoom in tighter than ~60 m across, so a parked rider is not a smear.
    const span = Math.max(60, maxX - minX, maxY - minY);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    minX = cx - span / 2;
    maxX = cx + span / 2;
    minY = cy - span / 2;
    maxY = cy + span / 2;
    const pad = 18;
    const scale = Math.min((width - pad * 2) / (maxX - minX), (height - pad * 2) / (maxY - minY));
    const ox = width / 2 - cx * scale;
    const oy = height / 2 + cy * scale;
    const screen = (p: LL) => {
      const q = xy(p);
      return { x: ox + q.x * scale, y: oy - q.y * scale };
    };
    const line = (list?: LL[]) =>
      (list ?? []).map((p) => {
        const s = screen(p);
        return `${s.x.toFixed(1)},${s.y.toFixed(1)}`;
      }).join(' ');
    return { screen, line, gateR: Math.max(6, GATE_RADIUS_M * scale) };
  }, [path, live, rider, height]);

  const start = path && path.length > 0 ? path[0] : live && live.length > 0 ? live[0] : null;
  const finish = path && path.length > 1 ? path[path.length - 1] : null;

  return (
    <View style={[styles.box, { height }]} accessibilityLabel={label ?? 'Track trace'}>
      {geometry ? (
        <Svg width="100%" height="100%" viewBox={`0 0 ${width} ${height}`}>
          {path && path.length > 1 ? (
            <Polyline points={geometry.line(path)} fill="none" stroke={V2.muted} strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" />
          ) : null}
          {live && live.length > 1 ? (
            <Polyline points={geometry.line(live)} fill="none" stroke={V2.red} strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" />
          ) : null}
          {showGates && start ? <Gate at={geometry.screen(start)} r={geometry.gateR} color={V2.hold} /> : null}
          {showGates && finish ? <FinishGate at={geometry.screen(finish)} r={geometry.gateR} /> : null}
          {rider ? (
            <>
              <Circle cx={geometry.screen(rider).x} cy={geometry.screen(rider).y} r={11} fill={V2.faster} opacity={0.3} />
              <Circle cx={geometry.screen(rider).x} cy={geometry.screen(rider).y} r={6} fill={V2.white} stroke={V2.faster} strokeWidth={3} />
            </>
          ) : null}
        </Svg>
      ) : (
        <Text style={styles.empty}>Waiting for GPS…</Text>
      )}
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
});
