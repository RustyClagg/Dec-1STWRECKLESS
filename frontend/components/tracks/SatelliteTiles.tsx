import React, { memo, useEffect, useState } from 'react';
import { Image, StyleSheet } from 'react-native';
import { quickTileSrc, resolveTileSrc, type OfflineArea, type Tile } from '@/lib/offlineMap';

export type PlacedTile = Tile & { left: number; top: number; size: number; key: string };

/**
 * A plain grid of USGS satellite tiles (no native map module). The parent does
 * the lat/lng → tile math and passes where each tile sits on screen. Each tile
 * loads its saved offline copy first, and the live tile only when it is not saved.
 */
export default function SatelliteTiles({
  tiles,
  areas,
  onStatus,
}: {
  tiles: PlacedTile[];
  areas: OfflineArea[];
  onStatus: (key: string, status: 'ok' | 'fail', offline: boolean) => void;
}) {
  return (
    <>
      {tiles.map((t) => (
        <TileImage key={t.key} tile={t} areas={areas} onStatus={onStatus} />
      ))}
    </>
  );
}

const TileImage = memo(function TileImage({
  tile,
  areas,
  onStatus,
}: {
  tile: PlacedTile;
  areas: OfflineArea[];
  onStatus: (key: string, status: 'ok' | 'fail', offline: boolean) => void;
}) {
  const [src, setSrc] = useState<{ uri: string; offline: boolean }>(() => {
    const uri = quickTileSrc(areas, tile);
    return { uri, offline: !uri.startsWith('http') };
  });
  const { z, x, y } = tile;
  useEffect(() => {
    let alive = true;
    void resolveTileSrc(areas, { z, x, y }).then((next) => {
      if (alive) setSrc((prev) => (prev.uri === next.uri ? prev : next));
    });
    return () => {
      alive = false;
    };
  }, [areas, z, x, y]);

  return (
    <Image
      source={{ uri: src.uri }}
      style={[styles.tile, { left: tile.left, top: tile.top, width: tile.size + 0.5, height: tile.size + 0.5 }]}
      onLoad={() => onStatus(tile.key, 'ok', src.offline)}
      onError={() => onStatus(tile.key, 'fail', src.offline)}
      accessibilityIgnoresInvertColors
      fadeDuration={0}
    />
  );
});

const styles = StyleSheet.create({
  tile: { position: 'absolute' },
});
