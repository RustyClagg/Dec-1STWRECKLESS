import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AccessibilityText as Text } from '@/lib/accessibilityMode';
import { formatDistance, formatRunTime, TOP_SLOTS, type Track } from '@/lib/tracks';
import { MIN_TAP, MONO, RADIUS, V2 } from '@/lib/v2Theme';

/** One saved track: name, length, slots used, and the personal best. */
export default function TrackRow({ track, metric, onPress }: { track: Track; metric: boolean; onPress: () => void }) {
  const best = track.times[0];
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Track ${track.name}`} onPress={onPress} style={styles.row}>
      <Ionicons name="flag" size={26} color={V2.white} />
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {track.name}
        </Text>
        <Text style={styles.rowSub}>
          {formatDistance(track.distanceM, metric)} · {track.times.length}/{TOP_SLOTS} slots
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={styles.rowKicker}>BEST</Text>
        <Text style={[styles.rowBest, !best && { color: V2.dim }]}>{best ? formatRunTime(best.ms) : '—'}</Text>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: MIN_TAP + 16,
    paddingHorizontal: 18,
    borderRadius: RADIUS.card,
    backgroundColor: V2.surface,
  },
  rowTitle: { color: V2.white, fontSize: 18, fontWeight: '900' },
  rowSub: { color: V2.muted, fontSize: 14, fontWeight: '500', marginTop: 2 },
  rowKicker: { color: V2.dim, fontSize: 12, fontWeight: '900', letterSpacing: 1 },
  rowBest: { color: V2.hold, fontSize: 20, fontWeight: '900', fontFamily: MONO },
});
