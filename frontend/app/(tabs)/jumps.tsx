import React from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRouter } from 'expo-router';
import { AccessibilityText as Text } from '@/lib/accessibilityMode';
import { requestOpenScan, useRecentScans } from '@/lib/recentScans';
import { MIN_TAP, RADIUS, V2 , useV2Theme } from '@/lib/v2Theme';
import V2Header from '@/components/v2/V2Header';
import { RecentJumpRow } from '@/components/RideScreens';
import TrackRow from '@/components/tracks/TrackRow';
import { requestTrackView, useTracks } from '@/lib/tracks';
import { getPreferredUnitSystem } from '@/lib/preferences';

/** Jumps tab: every scan on this device, plus the saved-spots log and explore map. */
export default function JumpsScreen() {
  const theme = useV2Theme();
  const router = useRouter();
  const navigation = useNavigation();
  const { scans } = useRecentScans();
  const goRide = () => navigation.navigate('index' as never);
  const { tracks } = useTracks();
  const [metric, setMetric] = React.useState(false);
  React.useEffect(() => {
    void getPreferredUnitSystem().then((unit) => setMetric(unit === 'metric')).catch(() => {});
  }, []);
  const openTracks = (request: Parameters<typeof requestTrackView>[0]) => {
    requestTrackView(request);
    router.navigate('/tracks');
  };

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <StatusBar style="light" />
      <V2Header />
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.hero}>Jumps</Text>

        <Text style={styles.section}>SCANNED</Text>
        {scans.length === 0 ? (
          <TouchableOpacity accessibilityRole="button" onPress={goRide} style={styles.empty}>
            <Text style={styles.emptyTitle}>No scans yet</Text>
            <Text style={styles.emptySub}>Tap SCAN JUMP on Ride. Each scan lands here.</Text>
          </TouchableOpacity>
        ) : (
          scans.map((scan) => (
            <RecentJumpRow
              key={scan.id}
              scan={scan}
              onPress={() => {
                requestOpenScan(scan.id);
                goRide();
              }}
            />
          ))
        )}

        <Text style={styles.section}>TRACKS</Text>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Create track"
          onPress={() => openTracks({ kind: 'create' })}
          style={[styles.createBtn, { backgroundColor: theme.accent }]}
          testID="jumps-create-track"
        >
          <Ionicons name="flag" size={26} color={theme.onAccent} />
          <Text style={[styles.createText, { color: theme.onAccent }]}>CREATE TRACK</Text>
        </TouchableOpacity>
        {tracks.length === 0 ? (
          <Text style={styles.emptySub}>Set a start, ride any line, set a finish. Then race your best times on it.</Text>
        ) : (
          tracks.slice(0, 3).map((track) => (
            <TrackRow key={track.id} track={track} metric={metric} onPress={() => openTracks({ kind: 'detail', id: track.id })} />
          ))
        )}
        {tracks.length > 3 ? (
          <Row icon="flag-outline" title="All tracks" sub={`${tracks.length} tracks on this phone`} onPress={() => openTracks({ kind: 'list' })} />
        ) : null}

        <Text style={styles.section}>MORE</Text>
        <Row icon="bookmark" title="Saved spots" sub="Jump log with location and sharing" onPress={() => router.navigate('/saved')} />
        <Row icon="map" title="Explore" sub="Rider-shared spots and track intel" onPress={() => router.navigate('/map')} />
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({
  icon,
  title,
  sub,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  sub: string;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={title} onPress={onPress} style={styles.row}>
      <Ionicons name={icon} size={26} color={V2.white} />
      <View style={styles.rowCopy}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowSub}>{sub}</Text>
      </View>
      <Ionicons name="chevron-forward" size={22} color={V2.dim} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: V2.bg },
  body: { paddingHorizontal: 18, paddingBottom: 28, gap: 12 },
  hero: { color: V2.white, fontSize: 40, fontWeight: '900', marginBottom: 4 },
  section: { color: V2.dim, fontSize: 14, fontWeight: '900', letterSpacing: 1.2, marginTop: 8 },
  empty: {
    minHeight: 96,
    borderRadius: RADIUS.card,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: V2.line,
    padding: 18,
    justifyContent: 'center',
    gap: 4,
  },
  emptyTitle: { color: V2.white, fontSize: 19, fontWeight: '900' },
  emptySub: { color: V2.muted, fontSize: 15, fontWeight: '500' },
  createBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    minHeight: MIN_TAP + 8,
    borderRadius: RADIUS.button,
    backgroundColor: V2.red,
  },
  createText: { color: V2.white, fontSize: 22, fontWeight: '900', letterSpacing: 0.5 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: MIN_TAP + 16,
    paddingHorizontal: 18,
    borderRadius: RADIUS.card,
    backgroundColor: V2.surface,
  },
  rowCopy: { flex: 1 },
  rowTitle: { color: V2.white, fontSize: 18, fontWeight: '900' },
  rowSub: { color: V2.muted, fontSize: 14, fontWeight: '500', marginTop: 2 },
});
