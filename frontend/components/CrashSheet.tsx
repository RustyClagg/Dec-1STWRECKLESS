import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Platform, ScrollView, StyleSheet, TouchableOpacity, Vibration, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle } from 'react-native-svg';
import { AccessibilityText as Text } from '@/lib/accessibilityMode';
import { getMedicalId, MedicalId } from '@/lib/medicalId';
import type { RiderAlertSeverity } from '@/lib/appSupport';
import type { RiderAlertOutcome } from '@/lib/crashActions';
import { MIN_TAP, V2 } from '@/lib/v2Theme';
import MedicalIdCard from './MedicalIdCard';

export type { RiderAlertOutcome };

export type CrashReason = 'manual' | 'impact';

/** Seconds before the 911 dialer opens on its own after a detected impact. */
export const CRASH_COUNTDOWN_SECONDS = 12;

type CrashSheetProps = {
  visible: boolean;
  reason: CrashReason;
  /** Short line under the title, e.g. "Big hit, then no movement". */
  detail?: string;
  onClose: () => void;
  /** Logs the attempt and opens the phone dialer with 911. */
  onCall911: () => Promise<void>;
  /** Sends the nearby-riders alert and reports what happened. */
  onSendRiderAlert: (severity: RiderAlertSeverity) => Promise<RiderAlertOutcome>;
  onEditMedicalId: () => void;
};

type CrashView = 'choose' | 'medical' | 'alert';

const RING = 150;
const STROKE = 10;

function CountdownRing({ seconds, total }: { seconds: number; total: number }) {
  const radius = (RING - STROKE) / 2;
  const circumference = 2 * Math.PI * radius;
  const fraction = Math.max(0, seconds / total);
  return (
    <View style={styles.ringWrap} accessible accessibilityLabel={`${seconds} seconds until the 911 dialer opens`}>
      <Svg width={RING} height={RING}>
        <Circle cx={RING / 2} cy={RING / 2} r={radius} stroke={V2.surface2} strokeWidth={STROKE} fill="none" />
        <Circle
          cx={RING / 2}
          cy={RING / 2}
          r={radius}
          stroke={V2.red}
          strokeWidth={STROKE}
          fill="none"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={circumference * (1 - fraction)}
          strokeLinecap="round"
          transform={`rotate(-90 ${RING / 2} ${RING / 2})`}
        />
      </Svg>
      <Text style={styles.ringNumber}>{seconds}</Text>
    </View>
  );
}

/**
 * Full-screen crash screen: CALL 911 NOW (red) and ALERT RIDERS (amber), plus
 * a big "I'm OK — cancel". After a detected impact a 12 s countdown runs and
 * then opens the 911 dialer and the Medical ID by itself.
 */
export default function CrashSheet({
  visible,
  reason,
  detail,
  onClose,
  onCall911,
  onSendRiderAlert,
  onEditMedicalId,
}: CrashSheetProps) {
  const [view, setView] = useState<CrashView>('choose');
  const [medicalId, setMedicalId] = useState<MedicalId | null>(null);
  const [didDial, setDidDial] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [alertOutcome, setAlertOutcome] = useState<RiderAlertOutcome | null>(null);
  // The provider remounts this sheet (new key) on every open, so state starts fresh.
  const [secondsLeft, setSecondsLeft] = useState<number | null>(
    reason === 'impact' ? CRASH_COUNTDOWN_SECONDS : null
  );

  useEffect(() => {
    if (!visible) return;
    let isMounted = true;
    void getMedicalId().then((value) => {
      if (isMounted) setMedicalId(value);
    });
    return () => {
      isMounted = false;
    };
  }, [visible]);

  // Countdown: one tick a second with a short buzz, then open the dialer.
  useEffect(() => {
    if (!visible || secondsLeft === null) return;
    const timer = setTimeout(() => {
      if (secondsLeft <= 1) {
        setSecondsLeft(null);
        setDidDial(true);
        setView('medical');
        void onCall911();
        return;
      }
      Vibration.vibrate(secondsLeft <= 5 ? 400 : 120);
      setSecondsLeft(secondsLeft - 1);
    }, 1000);
    return () => clearTimeout(timer);
  }, [visible, secondsLeft, onCall911]);

  // Reset on close so the next SOS always opens on the two big buttons.
  const close = () => {
    Vibration.cancel();
    setView('choose');
    setDidDial(false);
    setAlertOutcome(null);
    setSecondsLeft(null);
    onClose();
  };

  const call911 = async () => {
    setSecondsLeft(null);
    // Show the Medical ID first so it is on screen when the rider (or a
    // bystander) comes back from the dialer.
    setDidDial(true);
    setView('medical');
    await onCall911();
  };

  const sendAlert = async (severity: RiderAlertSeverity) => {
    setAlertOutcome(null);
    setIsSending(true);
    try {
      setAlertOutcome(await onSendRiderAlert(severity));
    } finally {
      setIsSending(false);
    }
  };

  const isImpact = reason === 'impact';

  return (
    <Modal visible={visible} animationType="fade" presentationStyle="fullScreen" onRequestClose={close}>
      {view === 'medical' ? (
        <SafeAreaView style={styles.medicalRoot} edges={['top', 'bottom']}>
          <MedicalIdCard
            medicalId={medicalId}
            statusLine={
              didDial
                ? Platform.OS === 'web'
                  ? 'Dial 911 now from your phone.'
                  : '911 dialer opened. Press the green Call button if it has not connected.'
                : undefined
            }
            onClose={() => setView('choose')}
            onEdit={() => {
              close();
              onEditMedicalId();
            }}
          />
        </SafeAreaView>
      ) : view === 'alert' ? (
        <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
          <View style={styles.alertHeader}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Back"
              onPress={() => setView('choose')}
              style={styles.backButton}
            >
              <Ionicons name="arrow-back" size={30} color={V2.white} />
            </TouchableOpacity>
            <Text style={styles.alertTitle} accessibilityRole="header">
              ALERT RIDERS
            </Text>
          </View>
          <ScrollView contentContainerStyle={styles.alertPane}>
            <Text style={styles.alertQuestion}>How bad is it?</Text>
            <TouchableOpacity
              accessibilityRole="button"
              disabled={isSending}
              onPress={() => void sendAlert('injured')}
              style={[styles.severityButton, styles.severityHurt]}
            >
              <Text style={styles.severityTitle} numberOfLines={1} adjustsFontSizeToFit>
                HURT – NEED HELP NOW
              </Text>
              <Text style={styles.severitySub}>Ask riders within 5 mi to come to me</Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              disabled={isSending}
              onPress={() => void sendAlert('check_on_me')}
              style={[styles.severityButton, styles.severityOk]}
            >
              <Text style={[styles.severityTitle, styles.severityTitleLight]}>DOWN, PROBABLY OK</Text>
              <Text style={[styles.severitySub, styles.severitySubLight]}>Someone check on me</Text>
            </TouchableOpacity>

            {isSending && (
              <View style={styles.sendingRow}>
                <ActivityIndicator color={V2.alert} />
                <Text style={styles.sendingText}>Sending alert…</Text>
              </View>
            )}
            {alertOutcome && (
              <View accessibilityRole="alert" style={[styles.outcomeBox, !alertOutcome.ok && styles.outcomeBoxError]}>
                <Text style={styles.outcomeTitle}>{alertOutcome.title}</Text>
                <Text style={styles.outcomeText}>{alertOutcome.message}</Text>
              </View>
            )}
            <Text style={styles.disclaimer}>
              Sends your approximate location only to opted-in riders within 5 miles. It does not call 911. If anyone
              is seriously hurt, call 911 first.
            </Text>
          </ScrollView>
        </SafeAreaView>
      ) : (
        <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
          <ScrollView contentContainerStyle={styles.choose} bounces={false}>
            <Text style={styles.title} accessibilityRole="header">
              {isImpact ? 'Hard impact detected' : 'Crashed?'}
            </Text>
            <Text style={styles.subtitle}>
              {detail ?? (isImpact ? 'Big hit, then little movement' : 'Pick one. Both work without typing.')}
            </Text>

            {secondsLeft !== null && (
              <View style={styles.countdown}>
                <CountdownRing seconds={secondsLeft} total={CRASH_COUNTDOWN_SECONDS} />
                <Text style={styles.countdownText}>
                  {Platform.OS === 'web' ? 'then shows your Medical ID' : 'then opens the 911 dialer'}
                </Text>
              </View>
            )}

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Call 911 now. Opens your phone dialer with 911, then shows your Medical ID for paramedics."
              onPress={() => void call911()}
              style={[styles.bigButton, styles.callButton]}
              testID="crash-call-911"
            >
              <Text style={styles.callText} adjustsFontSizeToFit>
                CALL 911 NOW
              </Text>
              <Text style={styles.callSub}>Opens the dialer · then shows your Medical ID</Text>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Alert riders. Notifies other Wreck-Less riders within 5 miles."
              onPress={() => {
                setSecondsLeft(null);
                setView('alert');
              }}
              style={[styles.bigButton, styles.alertButton]}
              testID="crash-alert-riders"
            >
              <Text style={styles.alertText} adjustsFontSizeToFit>
                ALERT RIDERS
              </Text>
              <Text style={styles.alertSub}>Riders within 5 mi get your pin</Text>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="I'm OK, cancel"
              onPress={close}
              style={styles.okButton}
              testID="crash-im-ok"
            >
              <Text style={styles.okText}>{"I'm OK — cancel"}</Text>
            </TouchableOpacity>

            <TouchableOpacity accessibilityRole="button" onPress={() => setView('medical')} style={styles.medicalLink}>
              <Ionicons name="medical" size={18} color={V2.crashInk} />
              <Text style={styles.medicalLinkText}>Show Medical ID</Text>
            </TouchableOpacity>
          </ScrollView>
        </SafeAreaView>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: V2.crashBg },
  medicalRoot: { flex: 1, backgroundColor: '#C8102E' },
  choose: { flexGrow: 1, paddingHorizontal: 18, paddingTop: 18, paddingBottom: 18, gap: 14, alignItems: 'stretch' },
  title: { color: V2.white, fontSize: 32, fontWeight: '900', textAlign: 'center' },
  subtitle: { color: V2.crashInk, fontSize: 16, fontWeight: '600', textAlign: 'center', marginTop: -6 },
  countdown: { alignItems: 'center', gap: 6 },
  ringWrap: { width: RING, height: RING, alignItems: 'center', justifyContent: 'center' },
  ringNumber: { position: 'absolute', color: V2.white, fontSize: 64, fontWeight: '900' },
  countdownText: { color: V2.crashInk, fontSize: 16, fontWeight: '600' },
  bigButton: {
    minHeight: 150,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 26,
    paddingHorizontal: 16,
    paddingVertical: 18,
    gap: 8,
  },
  callButton: { backgroundColor: V2.red },
  callText: { color: V2.white, fontSize: 36, fontWeight: '900', letterSpacing: 0.5 },
  callSub: { color: V2.white, fontSize: 16, fontWeight: '600', textAlign: 'center' },
  alertButton: { backgroundColor: V2.alert },
  alertText: { color: V2.black, fontSize: 36, fontWeight: '900', letterSpacing: 0.5 },
  alertSub: { color: V2.black, fontSize: 16, fontWeight: '600', textAlign: 'center' },
  okButton: {
    minHeight: 76,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    borderWidth: 3,
    borderColor: V2.white,
    marginTop: 4,
  },
  okText: { color: V2.white, fontSize: 24, fontWeight: '900' },
  medicalLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: MIN_TAP,
  },
  medicalLinkText: { color: V2.crashInk, fontSize: 16, fontWeight: '800' },
  alertHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingTop: 6, gap: 4 },
  backButton: { width: MIN_TAP, height: MIN_TAP, alignItems: 'center', justifyContent: 'center' },
  alertTitle: { color: V2.alert, fontSize: 30, fontWeight: '900' },
  alertPane: { paddingHorizontal: 18, paddingBottom: 24, gap: 14 },
  alertQuestion: { color: V2.white, fontSize: 24, fontWeight: '900', marginTop: 4 },
  severityButton: { minHeight: 110, justifyContent: 'center', paddingHorizontal: 20, borderRadius: 22, gap: 4 },
  severityHurt: { backgroundColor: V2.alert },
  severityOk: { borderWidth: 3, borderColor: V2.alert, backgroundColor: V2.surface },
  severityTitle: { color: V2.black, fontSize: 22, fontWeight: '900' },
  severityTitleLight: { color: V2.alert },
  severitySub: { color: V2.black, fontSize: 16, fontWeight: '700' },
  severitySubLight: { color: V2.white },
  sendingRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sendingText: { color: V2.white, fontSize: 16, fontWeight: '800' },
  outcomeBox: { padding: 16, borderRadius: 16, borderWidth: 2, borderColor: V2.hold },
  outcomeBoxError: { borderColor: V2.alert },
  outcomeTitle: { color: V2.white, fontSize: 18, fontWeight: '900' },
  outcomeText: { color: V2.muted, fontSize: 15, lineHeight: 21, marginTop: 4 },
  disclaimer: { color: V2.dim, fontSize: 14, lineHeight: 20 },
});
