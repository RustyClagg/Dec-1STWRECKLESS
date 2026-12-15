import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, Vibration, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import * as Speech from 'expo-speech';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { AccessibilityText as Text, AccessibilityTextInput as TextInput } from '@/lib/accessibilityMode';
import V2Header from '@/components/v2/V2Header';
import TrackTrace from '@/components/tracks/TrackTrace';
import TrackRow from '@/components/tracks/TrackRow';
import OfflineMapCard from '@/components/tracks/OfflineMapCard';
import { deleteArea, trackAreaId } from '@/lib/offlineMap';
import { useHideTabBar } from '@/lib/TabChromeContext';
import { getPreferredUnitSystem } from '@/lib/preferences';
import {
  addTrack,
  addTrackTime,
  deleteTrack,
  deleteTrackTime,
  distanceToPath,
  formatClock,
  formatDate,
  formatDistance,
  formatRunTime,
  GATE_RADIUS_M,
  haversine,
  OFF_COURSE_M,
  segmentClosest,
  TOP_SLOTS,
  type Track,
  type TrackPoint,
  type TrackViewRequest,
  useTrackViewRequests,
  useTracks,
} from '@/lib/tracks';
import { CAN_SIMULATE, getSimulateDefault, setSimulateDefault, type TrackFix, useTrackGps } from '@/lib/useTrackGps';
import { MIN_TAP, MONO, RADIUS, V2 , useV2Theme } from '@/lib/v2Theme';

const KEEP_AWAKE_TAG = 'wreckless-track-mode';
const APPROX_NOTE = 'GPS timing is approximate, about ±1–2 seconds. Great for beating yourself, not for race results.';

function useMetric() {
  const [metric, setMetric] = useState(false);
  useEffect(() => {
    void getPreferredUnitSystem().then((unit) => setMetric(unit === 'metric')).catch(() => {});
  }, []);
  return metric;
}

function say(text: string) {
  try {
    void Speech.stop()
      .then(() => Speech.speak(text, { language: 'en-US', rate: 1.05 }))
      .catch(() => {});
  } catch {
    // Voice is a nice-to-have.
  }
}

function buzz(pattern: number[]) {
  try {
    Vibration.vibrate(pattern);
  } catch {
    // Not every device or browser vibrates.
  }
}

function useKeepAwake(on: boolean) {
  useEffect(() => {
    if (!on) return;
    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
    return () => {
      deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
    };
  }, [on]);
}

/** Tracks: make a track from any ride, then race your own best times on it. */
export default function TracksScreen() {
  const router = useRouter();
  const [view, setView] = useState<TrackViewRequest>({ kind: 'list' });
  const [simulate, setSimulate] = useState(getSimulateDefault());
  const [busy, setBusy] = useState(false);
  const { tracks } = useTracks();
  const metric = useMetric();

  const onRequest = useCallback((request: TrackViewRequest) => setView(request), []);
  useTrackViewRequests(onRequest);
  useHideTabBar(busy);

  const track = 'id' in view ? tracks.find((item) => item.id === view.id) ?? null : null;

  const toggleSim = () => {
    setSimulateDefault(!simulate);
    setSimulate(!simulate);
  };

  let title = 'Tracks';
  let onBack = () => router.navigate('/jumps');
  if (view.kind === 'create') {
    title = 'Create track';
    onBack = () => setView({ kind: 'list' });
  } else if (view.kind === 'detail') {
    title = track?.name ?? 'Track';
    onBack = () => setView({ kind: 'list' });
  } else if (view.kind === 'run') {
    title = 'Timed run';
    onBack = () => setView(track ? { kind: 'detail', id: track.id } : { kind: 'list' });
  }

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <StatusBar style="light" />
      <View style={styles.headerWrap}>
        <V2Header title={title} onBack={busy ? undefined : onBack} />
      </View>
      {CAN_SIMULATE ? (
        <TouchableOpacity
          accessibilityRole="switch"
          accessibilityState={{ checked: simulate }}
          accessibilityLabel={`Simulated GPS ${simulate ? 'on' : 'off'}`}
          onPress={toggleSim}
          disabled={busy}
          style={[styles.simChip, simulate && styles.simChipOn, busy && { opacity: 0.6 }]}
          testID="sim-toggle"
        >
          <Ionicons name={simulate ? 'flask' : 'navigate'} size={18} color={simulate ? V2.black : V2.white} />
          <Text style={[styles.simText, simulate && { color: V2.black }]}>
            {simulate ? 'SIMULATED GPS · tap for real GPS' : 'REAL GPS · tap to simulate'}
          </Text>
        </TouchableOpacity>
      ) : null}

      {view.kind === 'list' ? (
        <TrackList tracks={tracks} metric={metric} onCreate={() => setView({ kind: 'create' })} onOpen={(id) => setView({ kind: 'detail', id })} />
      ) : null}
      {view.kind === 'create' ? (
        <CreateTrack
          simulate={simulate}
          metric={metric}
          onBusy={setBusy}
          onDone={(id) => setView(id ? { kind: 'detail', id } : { kind: 'list' })}
        />
      ) : null}
      {view.kind === 'detail' && track ? (
        <TrackDetail
          track={track}
          metric={metric}
          onRide={() => setView({ kind: 'run', id: track.id })}
          onDeleted={() => setView({ kind: 'list' })}
        />
      ) : null}
      {view.kind === 'run' && track ? (
        <TimedRun
          key={`${track.id}-${simulate}`}
          track={track}
          simulate={simulate}
          metric={metric}
          onBusy={setBusy}
          onExit={() => setView({ kind: 'detail', id: track.id })}
        />
      ) : null}
      {(view.kind === 'detail' || view.kind === 'run') && !track ? (
        <View style={styles.body}>
          <Text style={styles.sub}>That track is gone.</Text>
          <BigButton label="Back to tracks" onPress={() => setView({ kind: 'list' })} kind="ghost" />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

/* ---------------- List ---------------- */

function TrackList({
  tracks,
  metric,
  onCreate,
  onOpen,
}: {
  tracks: Track[];
  metric: boolean;
  onCreate: () => void;
  onOpen: (id: string) => void;
}) {
  return (
    <ScrollView contentContainerStyle={styles.body}>
      <Text style={styles.lede}>Turn any ride into a track, then race your own best times on it.</Text>
      <BigButton icon="flag" label="CREATE TRACK" onPress={onCreate} testID="create-track" />
      <Text style={styles.section}>YOUR TRACKS</Text>
      {tracks.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyTitle}>No tracks yet</Text>
          <Text style={styles.sub}>Tap CREATE TRACK, set a start, ride your line, set a finish.</Text>
        </View>
      ) : (
        tracks.map((track) => <TrackRow key={track.id} track={track} metric={metric} onPress={() => onOpen(track.id)} />)
      )}
    </ScrollView>
  );
}

/* ---------------- Create ---------------- */

type CreatePhase = 'ready' | 'recording' | 'naming';

function CreateTrack({
  simulate,
  metric,
  onBusy,
  onDone,
}: {
  simulate: boolean;
  metric: boolean;
  onBusy: (busy: boolean) => void;
  onDone: (savedId: string | null) => void;
}) {
  const [phase, setPhase] = useState<CreatePhase>('ready');
  const [path, setPath] = useState<TrackPoint[]>([]);
  const [startedAt, setStartedAt] = useState(0);
  const [endedAt, setEndedAt] = useState(0);
  const [now, setNow] = useState(0);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [weakFixes, setWeakFixes] = useState(0);
  const recordingRef = useRef(false);
  useEffect(() => {
    recordingRef.current = phase === 'recording';
  }, [phase]);

  const onFix = useCallback((fix: TrackFix) => {
    if (!recordingRef.current) return;
    if (fix.accuracyM !== null && fix.accuracyM > 35) {
      setWeakFixes((n) => n + 1);
      return;
    }
    setPath((prev) => {
      const last = prev[prev.length - 1];
      if (last && haversine(last, fix) < 2) return prev;
      return [...prev, { lat: fix.lat, lng: fix.lng, t: fix.t }];
    });
  }, []);

  const gps = useTrackGps({ active: phase !== 'naming', simulate, onFix });
  const fix = gps.lastFix;

  useEffect(() => {
    onBusy(phase === 'recording');
    return () => onBusy(false);
  }, [phase, onBusy]);
  useKeepAwake(phase === 'recording');

  useEffect(() => {
    if (phase !== 'recording') return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [phase]);

  const distance = useMemo(() => {
    let d = 0;
    for (let i = 1; i < path.length; i += 1) d += haversine(path[i - 1], path[i]);
    return d;
  }, [path]);

  const setStart = () => {
    if (!fix) return;
    setPath([{ lat: fix.lat, lng: fix.lng, t: fix.t }]);
    setWeakFixes(0);
    setStartedAt(Date.now());
    setNow(Date.now());
    recordingRef.current = true;
    setPhase('recording');
    say('Start set. Ride your track.');
    buzz([0, 120]);
  };

  const setFinish = () => {
    const finalPath = [...path];
    if (fix) {
      const last = finalPath[finalPath.length - 1];
      if (!last || haversine(last, fix) >= 1) finalPath.push({ lat: fix.lat, lng: fix.lng, t: fix.t });
    }
    setPath(finalPath);
    recordingRef.current = false;
    setEndedAt(Date.now());
    setPhase('naming');
    say('Finish set.');
    buzz([0, 120, 80, 120]);
  };

  const discard = () => {
    if (!confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    onDone(null);
  };

  const save = async () => {
    setSaving(true);
    try {
      const saved = await addTrack({ name: name || 'My track', path, recordedMs: endedAt - startedAt });
      onDone(saved.id);
    } finally {
      setSaving(false);
    }
  };

  const tooShort = distance < 20 || path.length < 3;

  if (phase === 'naming') {
    return (
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={styles.kicker}>FINISH SET</Text>
        <View style={styles.statsRow}>
          <Stat label="DISTANCE" value={formatDistance(distance, metric)} />
          <Stat label="RIDE TIME" value={formatClock(endedAt - startedAt)} />
          <Stat label="GPS POINTS" value={String(path.length)} />
        </View>
        <TrackTrace path={path} height={200} label="Your recorded track" />
        {tooShort ? (
          <Banner tone="warn" text="This track is very short. GPS may not have caught your ride. You can still save it, or discard and try again." />
        ) : null}
        <Text style={styles.section}>NAME IT</Text>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="e.g. Backyard loop"
          placeholderTextColor={V2.dim}
          style={styles.input}
          maxLength={40}
          accessibilityLabel="Track name"
          testID="track-name"
        />
        <BigButton icon="save" label={saving ? 'SAVING…' : 'SAVE TRACK'} onPress={() => void save()} disabled={saving} testID="save-track" />
        <BigButton
          icon="trash"
          label={confirmDiscard ? 'TAP AGAIN TO DISCARD' : 'Discard'}
          onPress={discard}
          kind="ghost"
          testID="discard-track"
        />
      </ScrollView>
    );
  }

  const recording = phase === 'recording';
  return (
    <ScrollView contentContainerStyle={styles.body}>
      <GpsLine state={gps.state} accuracyM={fix?.accuracyM ?? null} metric={metric} onRetry={gps.retry} />
      {recording ? (
        <>
          <Text style={styles.kicker}>RECORDING YOUR TRACK</Text>
          <Text style={styles.bigClock} accessibilityLabel={`Elapsed ${formatClock(now - startedAt)}`}>
            {formatClock(now - startedAt)}
          </Text>
          <View style={styles.statsRow}>
            <Stat label="DISTANCE" value={formatDistance(distance, metric)} />
            <Stat label="GPS POINTS" value={String(path.length)} />
          </View>
        </>
      ) : (
        <>
          <Text style={styles.stepTitle}>Ride to where your track starts.</Text>
          <Text style={styles.sub}>Tap SET START HERE, ride your line, then tap SET FINISH HERE where it ends.</Text>
        </>
      )}
      <TrackTrace live={recording ? path : undefined} rider={fix} height={recording ? 220 : 180} showGates={recording} label="Live trace" />
      {recording && weakFixes > 3 ? <Banner tone="warn" text="Weak GPS: some points were skipped. Open sky helps." /> : null}
      {recording ? (
        <>
          <BigButton icon="flag" label="SET FINISH HERE" onPress={setFinish} testID="set-finish" />
          <BigButton
            icon="close"
            label={confirmDiscard ? 'TAP AGAIN TO DISCARD' : 'Discard'}
            onPress={discard}
            kind="ghost"
            testID="discard-recording"
          />
        </>
      ) : (
        <BigButton
          icon="location"
          label={fix ? 'SET START HERE' : 'WAITING FOR GPS…'}
          onPress={setStart}
          disabled={!fix}
          kind="go"
          testID="set-start"
        />
      )}
      <OfflineMapCard target={{ kind: 'area', center: fix ? { lat: fix.lat, lng: fix.lng } : null }} metric={metric} />
      <Text style={styles.fine}>Keep the screen on while recording. Everything stays on this phone.</Text>
    </ScrollView>
  );
}

/* ---------------- Detail ---------------- */

function TrackDetail({
  track,
  metric,
  onRide,
  onDeleted,
}: {
  track: Track;
  metric: boolean;
  onRide: () => void;
  onDeleted: () => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmTime, setConfirmTime] = useState<string | null>(null);
  const best = track.times[0];
  const slots = Array.from({ length: TOP_SLOTS }, (_, i) => track.times[i] ?? null);

  return (
    <ScrollView contentContainerStyle={styles.body}>
      <View style={styles.pbCard} accessibilityLabel={best ? `Personal best ${formatRunTime(best.ms)}` : 'No personal best yet'}>
        <Text style={styles.pbKicker}>PERSONAL BEST</Text>
        <Text style={[styles.pbTime, !best && { color: V2.dim }]}>{best ? formatRunTime(best.ms) : '—'}</Text>
        <Text style={styles.pbSub}>{best ? formatDate(best.at) : 'Ride it to set your first time'}</Text>
      </View>
      <TrackTrace path={track.path} height={190} label={`Trace of ${track.name}`} />
      <View style={styles.statsRow}>
        <Stat label="LENGTH" value={formatDistance(track.distanceM, metric)} />
        <Stat label="CREATED" value={formatDate(track.createdAt)} />
      </View>
      <BigButton icon="stopwatch" label="RIDE THIS TRACK" onPress={onRide} kind="go" testID="ride-track" />
      <OfflineMapCard target={{ kind: 'track', trackId: track.id, name: track.name, path: track.path }} metric={metric} />

      <Text style={styles.section}>BEST TIMES · TOP {TOP_SLOTS}</Text>
      {slots.map((time, index) => (
        <View key={time?.id ?? `open-${index}`} style={[styles.slot, index === 0 && time && styles.slotPb]}>
          <Text style={[styles.slotRank, index === 0 && time && { color: V2.hold }]}>{index + 1}</Text>
          {time ? (
            <>
              <View style={{ flex: 1 }}>
                <Text style={styles.slotTime}>{formatRunTime(time.ms)}</Text>
                <Text style={styles.rowSub}>
                  {formatDate(time.at)}
                  {time.manual ? ' · hand-timed' : ''}
                </Text>
              </View>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={confirmTime === time.id ? `Confirm delete time ${index + 1}` : `Delete time ${index + 1}`}
                onPress={() => {
                  if (confirmTime === time.id) {
                    void deleteTrackTime(track.id, time.id);
                    setConfirmTime(null);
                  } else setConfirmTime(time.id);
                }}
                style={[styles.iconBtn, confirmTime === time.id && { backgroundColor: V2.red, width: 110 }]}
              >
                {confirmTime === time.id ? (
                  <Text style={styles.iconBtnText}>DELETE</Text>
                ) : (
                  <Ionicons name="trash-outline" size={24} color={V2.muted} />
                )}
              </TouchableOpacity>
            </>
          ) : (
            <Text style={[styles.rowSub, { flex: 1 }]}>Open slot</Text>
          )}
        </View>
      ))}
      <Text style={styles.fine}>{APPROX_NOTE}</Text>
      <BigButton
        icon="trash"
        label={confirmDelete ? 'TAP AGAIN TO DELETE TRACK' : 'Delete track'}
        kind="ghost"
        onPress={() => {
          if (!confirmDelete) {
            setConfirmDelete(true);
            return;
          }
          void deleteTrack(track.id)
            .then(() => deleteArea(trackAreaId(track.id)))
            .then(onDeleted);
        }}
        testID="delete-track"
      />
    </ScrollView>
  );
}

/* ---------------- Timed run ---------------- */

type RunPhase = 'armed' | 'running' | 'finished';
type Candidate = { d: number; t: number } | null;

function TimedRun({
  track,
  simulate,
  metric,
  onBusy,
  onExit,
}: {
  track: Track;
  simulate: boolean;
  metric: boolean;
  onBusy: (busy: boolean) => void;
  onExit: () => void;
}) {
  const [phase, setPhase] = useState<RunPhase>('armed');
  const [startT, setStartT] = useState(0);
  const [result, setResult] = useState<{ ms: number; manual: boolean; slot: number | null; previousBestMs: number | null } | null>(null);
  const [now, setNow] = useState(0);
  const [toStart, setToStart] = useState<number | null>(null);
  const [offCourse, setOffCourse] = useState(false);
  const [trail, setTrail] = useState<TrackPoint[]>([]);
  const [runId, setRunId] = useState(0);

  const start = track.path[0];
  const finish = track.path[track.path.length - 1];
  const machine = useRef({
    phase: 'armed' as RunPhase,
    prev: null as TrackPoint | null,
    startCand: null as Candidate,
    finishCand: null as Candidate,
    startT: 0,
    manualStart: false,
    travelled: 0,
  });

  const finishRun = useCallback(
    (endT: number, manual: boolean) => {
      const m = machine.current;
      if (m.phase !== 'running') return;
      m.phase = 'finished';
      const ms = Math.max(0, endT - m.startT);
      const wasManual = manual || m.manualStart;
      setPhase('finished');
      say(`Finish. ${formatRunTime(ms).replace(' s', ' seconds')}`);
      buzz([0, 300, 100, 300]);
      void addTrackTime(track.id, { ms, manual: wasManual }).then(({ slot, previousBestMs }) => {
        setResult({ ms, manual: wasManual, slot, previousBestMs });
        if (slot === 0) say('New personal best!');
      });
    },
    [track.id]
  );

  const startRun = useCallback((t: number, manual: boolean) => {
    const m = machine.current;
    if (m.phase !== 'armed') return;
    m.phase = 'running';
    m.startT = t;
    m.manualStart = manual;
    m.travelled = 0;
    m.finishCand = null;
    setStartT(t);
    setNow(Date.now());
    setPhase('running');
    say('Go!');
    buzz([0, 200]);
  }, []);

  const onFix = useCallback(
    (fix: TrackFix) => {
      const m = machine.current;
      const point = { lat: fix.lat, lng: fix.lng, t: fix.t };
      const prev = m.prev;
      m.prev = point;
      if (m.phase === 'armed') {
        setToStart(haversine(point, start));
        if (!prev) return;
        const c = segmentClosest(prev, point, start);
        if (c.d <= GATE_RADIUS_M && (!m.startCand || c.d <= m.startCand.d)) {
          m.startCand = c;
        } else if (m.startCand && (c.d > GATE_RADIUS_M || c.d > m.startCand.d + 3)) {
          startRun(m.startCand.t, false);
          setTrail([point]);
        }
        return;
      }
      if (m.phase !== 'running') return;
      if (prev) m.travelled += haversine(prev, point);
      setTrail((list) => [...list, point]);
      setOffCourse(distanceToPath(point, track.path) > OFF_COURSE_M);
      // The finish only counts after riding at least half the track, so a loop
      // that starts and ends in the same spot does not finish instantly.
      if (!prev || m.travelled < track.distanceM * 0.5) return;
      const c = segmentClosest(prev, point, finish);
      if (c.d <= GATE_RADIUS_M && (!m.finishCand || c.d <= m.finishCand.d)) {
        m.finishCand = c;
      } else if (m.finishCand && (c.d > GATE_RADIUS_M || c.d > m.finishCand.d + 3 || point.t - m.finishCand.t > 3000)) {
        finishRun(m.finishCand.t, false);
      }
    },
    [start, finish, track.path, track.distanceM, startRun, finishRun]
  );

  const gps = useTrackGps({
    active: phase !== 'finished',
    simulate,
    replay: simulate ? replayFor(track, runId) : undefined,
    onFix,
  });

  useEffect(() => {
    onBusy(phase === 'running');
    return () => onBusy(false);
  }, [phase, onBusy]);
  useKeepAwake(phase !== 'finished');

  useEffect(() => {
    if (phase !== 'running') return;
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, [phase]);

  const rideAgain = () => {
    machine.current = { phase: 'armed', prev: null, startCand: null, finishCand: null, startT: 0, manualStart: false, travelled: 0 };
    setPhase('armed');
    setResult(null);
    setTrail([]);
    setOffCourse(false);
    setToStart(null);
    setRunId((n) => n + 1);
  };

  const cancel = () => {
    machine.current.phase = 'finished';
    onExit();
  };

  if (phase === 'finished') {
    const slot = result?.slot ?? null;
    const isPb = slot === 0;
    const improvedBy = isPb && result?.previousBestMs != null ? result.previousBestMs - result.ms : null;
    return (
      <ScrollView contentContainerStyle={styles.body}>
        <View style={[styles.finishCard, isPb && styles.finishCardPb]}>
          <Text style={[styles.pbKicker, { color: isPb ? V2.holdInk : V2.muted }]}>
            {isPb ? 'NEW PERSONAL BEST' : slot !== null ? `SAVED IN SLOT ${slot + 1} OF ${TOP_SLOTS}` : 'FINISHED'}
          </Text>
          <Text style={styles.finishTime} testID="run-result">
            {result ? formatRunTime(result.ms) : '…'}
          </Text>
          <Text style={styles.pbSub}>
            {!result
              ? 'Saving…'
              : improvedBy !== null && improvedBy > 0
                ? `${formatRunTime(improvedBy)} faster than your old best`
                : slot === null
                  ? `Not in your top ${TOP_SLOTS}, so it was not kept`
                  : result.manual
                    ? 'Hand-timed (tapped start or stop)'
                    : 'Timed by the GPS gates'}
          </Text>
        </View>
        <TrackTrace path={track.path} live={trail} height={190} label="Your run over the track" />
        <BigButton icon="refresh" label="RIDE AGAIN" onPress={rideAgain} kind="go" testID="ride-again" />
        <BigButton icon="list" label="See best times" onPress={onExit} kind="ghost" testID="see-times" />
        <Text style={styles.fine}>{APPROX_NOTE}</Text>
      </ScrollView>
    );
  }

  const running = phase === 'running';
  const atGate = toStart !== null && toStart <= GATE_RADIUS_M;
  return (
    <ScrollView contentContainerStyle={styles.body}>
      <GpsLine state={gps.state} accuracyM={gps.lastFix?.accuracyM ?? null} metric={metric} onRetry={gps.retry} />
      {running ? (
        <>
          <Text style={styles.kicker}>{track.name.toUpperCase()}</Text>
          <Text style={styles.runClock} testID="run-clock">
            {formatRunTime(now - startT)}
          </Text>
          {track.times[0] ? <Text style={styles.sub}>Best to beat: {formatRunTime(track.times[0].ms)}</Text> : null}
          {offCourse ? <Banner tone="warn" text={`Off course: more than ${formatDistance(OFF_COURSE_M, metric)} from your track line.`} /> : null}
        </>
      ) : (
        <>
          <Text style={styles.kicker}>ARMED · {track.name.toUpperCase()}</Text>
          <Text style={styles.stepTitle}>
            {atGate ? 'You are at the start gate. Roll through it.' : 'Ride to the green start gate.'}
          </Text>
          <Text style={styles.sub}>
            {toStart === null ? 'Finding you…' : `Start gate: ${formatDistance(toStart, metric)} away.`} The timer starts itself as
            you pass the gate, and stops at the checkered finish.
          </Text>
        </>
      )}
      <TrackTrace path={track.path} live={running ? trail : undefined} rider={gps.lastFix} height={210} label="Track with your position" />
      {running ? (
        <BigButton icon="stop" label="STOP BY HAND" onPress={() => finishRun(Date.now(), true)} kind="stop" testID="manual-stop" />
      ) : (
        <BigButton icon="play" label="START BY HAND" onPress={() => startRun(Date.now(), true)} kind="go" testID="manual-start" />
      )}
      <BigButton icon="close" label="Cancel run" onPress={cancel} kind="ghost" testID="cancel-run" />
      <Text style={styles.fine}>{APPROX_NOTE}</Text>
    </ScrollView>
  );
}

/** A fresh array per "Ride again" so the simulated rider restarts from the run-up. */
const replayCache = new Map<string, { runId: number; path: TrackPoint[] }>();
function replayFor(track: Track, runId: number) {
  const hit = replayCache.get(track.id);
  if (hit && hit.runId === runId && hit.path.length === track.path.length) return hit.path;
  const path = [...track.path];
  replayCache.set(track.id, { runId, path });
  return path;
}

/* ---------------- Small pieces ---------------- */

function GpsLine({
  state,
  accuracyM,
  metric,
  onRetry,
}: {
  state: string;
  accuracyM: number | null;
  metric: boolean;
  onRetry: () => void;
}) {
  if (state === 'denied') {
    return (
      <TouchableOpacity accessibilityRole="button" onPress={onRetry} style={[styles.gpsLine, { borderColor: V2.red }]}>
        <Ionicons name="warning" size={20} color={V2.slower} />
        <Text style={styles.gpsText}>Location is off. Tap to allow GPS.</Text>
      </TouchableOpacity>
    );
  }
  const color = state === 'simulated' ? V2.alert : state === 'live' ? V2.hold : V2.muted;
  const text =
    state === 'simulated'
      ? 'Simulated GPS (preview only)'
      : state === 'live'
        ? `GPS locked${accuracyM !== null ? ` · ${metric ? `±${Math.round(accuracyM)} m` : `±${Math.round(accuracyM * 3.28084)} ft`}` : ''}`
        : 'Finding GPS…';
  return (
    <View style={styles.gpsLine}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={styles.gpsText}>{text}</Text>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function Banner({ tone, text }: { tone: 'warn'; text: string }) {
  return (
    <View style={[styles.banner, tone === 'warn' && { backgroundColor: V2.alertSoft, borderColor: V2.alert }]} accessibilityRole="alert">
      <Ionicons name="warning" size={22} color={V2.alert} />
      <Text style={styles.bannerText}>{text}</Text>
    </View>
  );
}

function BigButton({
  label,
  onPress,
  icon,
  kind = 'primary',
  disabled,
  testID,
}: {
  label: string;
  onPress: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  kind?: 'primary' | 'go' | 'stop' | 'ghost';
  disabled?: boolean;
  testID?: string;
}) {
  const theme = useV2Theme();
  // 'stop' keeps the fixed red so STOP never looks like GO in a green scheme.
  const bg = kind === 'primary' ? theme.accent : kind === 'go' ? V2.hold : kind === 'stop' ? V2.red : 'transparent';
  const fg = kind === 'go' ? V2.black : kind === 'primary' ? theme.onAccent : V2.white;
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      onPress={onPress}
      disabled={disabled}
      style={[styles.bigBtn, { backgroundColor: bg }, kind === 'ghost' && styles.ghostBtn, disabled && { opacity: 0.5 }]}
      testID={testID}
    >
      {icon ? <Ionicons name={icon} size={26} color={fg} /> : null}
      <Text style={[styles.bigBtnText, { color: fg }, kind === 'ghost' && { fontSize: 18 }]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: V2.bg },
  headerWrap: { borderBottomWidth: 1, borderBottomColor: V2.line },
  body: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 32, gap: 12 },
  lede: { color: V2.muted, fontSize: 17, fontWeight: '600' },
  section: { color: V2.dim, fontSize: 14, fontWeight: '900', letterSpacing: 1.2, marginTop: 8 },
  kicker: { color: V2.dim, fontSize: 14, fontWeight: '900', letterSpacing: 1.2 },
  stepTitle: { color: V2.white, fontSize: 26, fontWeight: '900' },
  sub: { color: V2.muted, fontSize: 16, fontWeight: '500', lineHeight: 22 },
  fine: { color: V2.dim, fontSize: 14, fontWeight: '500', lineHeight: 19 },
  simChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    marginHorizontal: 18,
    marginTop: 10,
    paddingHorizontal: 14,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    borderColor: V2.line,
    alignSelf: 'flex-start',
  },
  simChipOn: { backgroundColor: V2.alert, borderColor: V2.alert },
  simText: { color: V2.white, fontSize: 13, fontWeight: '900', letterSpacing: 0.4 },
  emptyBox: {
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
  bigBtn: {
    minHeight: MIN_TAP + 8,
    borderRadius: RADIUS.button,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 18,
  },
  ghostBtn: { borderWidth: 2, borderColor: V2.line, minHeight: MIN_TAP },
  bigBtnText: { fontSize: 22, fontWeight: '900', letterSpacing: 0.5 },
  gpsLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    borderColor: V2.line,
    alignSelf: 'flex-start',
  },
  dot: { width: 12, height: 12, borderRadius: 6 },
  gpsText: { color: V2.white, fontSize: 15, fontWeight: '800' },
  bigClock: { color: V2.white, fontSize: 72, fontWeight: '900', fontFamily: MONO, textAlign: 'center' },
  runClock: { color: V2.white, fontSize: 76, fontWeight: '900', fontFamily: MONO, textAlign: 'center' },
  statsRow: { flexDirection: 'row', gap: 10 },
  stat: { flex: 1, backgroundColor: V2.surface, borderRadius: 16, padding: 12, gap: 2 },
  statLabel: { color: V2.dim, fontSize: 12, fontWeight: '900', letterSpacing: 1 },
  statValue: { color: V2.white, fontSize: 20, fontWeight: '900', fontFamily: MONO },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  bannerText: { color: V2.white, fontSize: 16, fontWeight: '700', flex: 1 },
  input: {
    minHeight: MIN_TAP,
    borderRadius: 16,
    backgroundColor: V2.surface,
    borderWidth: 1,
    borderColor: V2.line,
    color: V2.white,
    fontSize: 20,
    fontWeight: '700',
    paddingHorizontal: 16,
  },
  pbCard: {
    borderRadius: RADIUS.card,
    backgroundColor: V2.holdSoft,
    borderWidth: 2,
    borderColor: V2.hold,
    padding: 18,
    alignItems: 'center',
    gap: 2,
  },
  pbKicker: { color: V2.holdInk, fontSize: 14, fontWeight: '900', letterSpacing: 1.4 },
  pbTime: { color: V2.white, fontSize: 56, fontWeight: '900', fontFamily: MONO },
  pbSub: { color: V2.muted, fontSize: 15, fontWeight: '600', textAlign: 'center' },
  finishCard: {
    borderRadius: RADIUS.card,
    backgroundColor: V2.surface,
    borderWidth: 2,
    borderColor: V2.line,
    padding: 20,
    alignItems: 'center',
    gap: 4,
  },
  finishCardPb: { backgroundColor: V2.holdSoft, borderColor: V2.hold },
  finishTime: { color: V2.white, fontSize: 64, fontWeight: '900', fontFamily: MONO },
  slot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: MIN_TAP + 8,
    paddingLeft: 16,
    paddingRight: 6,
    borderRadius: 16,
    backgroundColor: V2.surface,
  },
  slotPb: { borderWidth: 2, borderColor: V2.hold },
  slotRank: { color: V2.dim, fontSize: 24, fontWeight: '900', width: 24, textAlign: 'center' },
  slotTime: { color: V2.white, fontSize: 22, fontWeight: '900', fontFamily: MONO },
  iconBtn: { width: MIN_TAP, height: MIN_TAP, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  iconBtnText: { color: V2.white, fontSize: 16, fontWeight: '900' },
});
