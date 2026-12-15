// Settings row: how much space offline satellite maps (Track mode) use, with Delete all.
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AccessibilityText as Text } from '@/lib/accessibilityMode';
import { RACING_THEME } from '@/lib/appTheme';
import { deleteAllAreas, formatMB, totalBytes, useOfflineAreas } from '@/lib/offlineMap';

export default function OfflineMapsSetting() {
  const { areas } = useOfflineAreas();
  const [confirm, setConfirm] = useState(false);
  const total = totalBytes(areas);
  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <Ionicons name="map-outline" size={24} color={RACING_THEME.text} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Offline satellite maps</Text>
          <Text style={styles.sub} testID="offline-total">
            {areas.length === 0
              ? 'None saved. Download one from a track or Create track.'
              : `${areas.length} saved · ${formatMB(total)} on this phone`}
          </Text>
        </View>
      </View>
      {areas.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={confirm ? 'Tap again to delete all offline maps' : 'Delete all offline maps'}
          onPress={() => {
            if (!confirm) {
              setConfirm(true);
              return;
            }
            setConfirm(false);
            void deleteAllAreas();
          }}
          style={[styles.btn, confirm && { backgroundColor: RACING_THEME.primary, borderColor: RACING_THEME.primary }]}
        >
          <Ionicons name="trash-outline" size={20} color={RACING_THEME.text} />
          <Text style={styles.btnText}>{confirm ? 'TAP AGAIN TO DELETE ALL' : 'Delete all offline maps'}</Text>
        </Pressable>
      ) : null}
      <Text style={styles.fine}>Imagery: USGS (public domain, US only).</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12, paddingVertical: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { color: RACING_THEME.text, fontSize: 17, fontWeight: '800' },
  sub: { color: RACING_THEME.textSecondary, fontSize: 15, marginTop: 2 },
  fine: { color: RACING_THEME.textMuted, fontSize: 13 },
  btn: {
    minHeight: 64,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: RACING_THEME.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  btnText: { color: RACING_THEME.text, fontSize: 17, fontWeight: '800' },
});
