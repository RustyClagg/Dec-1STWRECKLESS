import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Platform, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AccessibilityText as Text } from '@/lib/accessibilityMode';
import { RACING_FONT, RACING_THEME } from '@/lib/appTheme';
import { getMedicalId, MedicalId } from '@/lib/medicalId';
import type { RiderAlertSeverity } from '@/lib/appSupport';
import MedicalIdCard from './MedicalIdCard';

export type RiderAlertOutcome = { ok: boolean; title: string; message: string };

type CrashSheetProps = {
  visible: boolean;
  onClose: () => void;
  /** Logs the attempt and opens the phone dialer with 911. */
  onCall911: () => Promise<void>;
  /** Sends the nearby-riders alert and reports what happened. */
  onSendRiderAlert: (severity: RiderAlertSeverity) => Promise<RiderAlertOutcome>;
  isSendingAlert: boolean;
  onEditMedicalId: () => void;
};

const AMBER = '#FFB81C';
const SOS_RED = '#E10600';

type CrashView = 'choose' | 'medical' | 'alert';

export default function CrashSheet({
  visible,
  onClose,
  onCall911,
  onSendRiderAlert,
  isSendingAlert,
  onEditMedicalId,
}: CrashSheetProps) {
  const [view, setView] = useState<CrashView>('choose');
  const [medicalId, setMedicalId] = useState<MedicalId | null>(null);
  const [didDial, setDidDial] = useState(false);
  const [alertOutcome, setAlertOutcome] = useState<RiderAlertOutcome | null>(null);

  useEffect(() => {
    if (!visible) {
      return;
    }
    let isMounted = true;
    void getMedicalId().then((value) => {
      if (isMounted) {
        setMedicalId(value);
      }
    });
    return () => {
      isMounted = false;
    };
  }, [visible]);

  // Reset on close (not in the effect) so the next SOS always opens on the two big buttons.
  const close = () => {
    setView('choose');
    setDidDial(false);
    setAlertOutcome(null);
    onClose();
  };

  const call911 = async () => {
    // Show the Medical ID first so it is already on screen when the rider (or
    // a bystander) comes back from the dialer.
    setDidDial(true);
    setView('medical');
    await onCall911();
  };

  const sendAlert = async (severity: RiderAlertSeverity) => {
    setAlertOutcome(null);
    const outcome = await onSendRiderAlert(severity);
    setAlertOutcome(outcome);
  };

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
      ) : (
        <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
          <View style={styles.header}>
            <Text style={styles.title} accessibilityRole="header">
              {view === 'alert' ? 'ALERT RIDERS' : 'CRASHED?'}
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={view === 'alert' ? 'Back' : "I'm OK, close"}
              onPress={() => (view === 'alert' ? setView('choose') : close())}
              style={styles.headerButton}
              hitSlop={10}
            >
              <Ionicons name={view === 'alert' ? 'arrow-back' : 'close'} size={30} color={RACING_THEME.text} />
            </TouchableOpacity>
          </View>

          {view === 'choose' ? (
            <View style={styles.choices}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Call 911. Opens your phone dialer with 911, then shows your Medical ID for paramedics."
                onPress={() => void call911()}
                style={[styles.bigButton, styles.callButton]}
              >
                <Ionicons name="call" size={64} color="#FFFFFF" />
                <Text style={styles.callText}>CALL 911</Text>
                <Text style={styles.callSub}>Opens dialer · then shows Medical ID</Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Alert riders. Notifies other Wreck-Less riders within 5 miles that you crashed."
                onPress={() => setView('alert')}
                style={[styles.bigButton, styles.alertButton]}
              >
                <Ionicons name="megaphone" size={60} color="#000000" />
                <Text style={styles.alertText}>ALERT RIDERS</Text>
                <Text style={styles.alertSub}>Riders within 5 miles</Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => setView('medical')}
                style={styles.medicalLink}
              >
                <Ionicons name="medical" size={18} color={RACING_THEME.text} />
                <Text style={styles.medicalLinkText}>Show Medical ID</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.alertPane}>
              <Text style={styles.alertQuestion}>How bad is it?</Text>
              <TouchableOpacity
                accessibilityRole="button"
                disabled={isSendingAlert}
                onPress={() => void sendAlert('injured')}
                style={[styles.severityButton, styles.severityHurt]}
              >
                <Ionicons name="warning" size={34} color="#000000" />
                <View style={styles.severityCopy}>
                  <Text style={styles.severityTitle} numberOfLines={1} adjustsFontSizeToFit>
                    HURT – NEED HELP NOW
                  </Text>
                  <Text style={styles.severitySub}>Ask nearby riders to come to me</Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                disabled={isSendingAlert}
                onPress={() => void sendAlert('check_on_me')}
                style={[styles.severityButton, styles.severityOk]}
              >
                <Ionicons name="hand-left" size={30} color={AMBER} />
                <View style={styles.severityCopy}>
                  <Text style={[styles.severityTitle, styles.severityTitleLight]}>DOWN, PROBABLY OK</Text>
                  <Text style={[styles.severitySub, styles.severitySubLight]}>Someone check on me</Text>
                </View>
              </TouchableOpacity>

              {isSendingAlert && (
                <View style={styles.sendingRow}>
                  <ActivityIndicator color={AMBER} />
                  <Text style={styles.sendingText}>Sending alert…</Text>
                </View>
              )}
              {alertOutcome && (
                <View
                  accessibilityRole="alert"
                  style={[styles.outcomeBox, !alertOutcome.ok && styles.outcomeBoxError]}
                >
                  <Text style={styles.outcomeTitle}>{alertOutcome.title}</Text>
                  <Text style={styles.outcomeText}>{alertOutcome.message}</Text>
                </View>
              )}
              <Text style={styles.alertDisclaimer}>
                Sending shares your approximate location only with opted-in riders within 5 miles. It does not call 911. If anyone is seriously hurt, call 911 first.
              </Text>
            </View>
          )}
        </SafeAreaView>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  medicalRoot: { flex: 1, backgroundColor: '#C8102E' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingTop: 6,
    paddingBottom: 4,
  },
  title: {
    flex: 1,
    color: RACING_THEME.text,
    fontFamily: RACING_FONT.display,
    fontSize: 40,
    lineHeight: 44,
    letterSpacing: 1,
  },
  headerButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  choices: { flex: 1, paddingHorizontal: 16, paddingBottom: 10, gap: 14 },
  bigButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    paddingHorizontal: 12,
  },
  callButton: { backgroundColor: SOS_RED, borderWidth: 4, borderColor: '#FFFFFF' },
  callText: {
    color: '#FFFFFF',
    fontFamily: RACING_FONT.display,
    fontSize: 64,
    lineHeight: 68,
    marginTop: 4,
  },
  callSub: { color: '#FFFFFF', fontSize: 16, fontWeight: '800', textAlign: 'center' },
  alertButton: { backgroundColor: AMBER, borderWidth: 4, borderColor: '#000000', borderStyle: 'dashed' },
  alertText: {
    color: '#000000',
    fontFamily: RACING_FONT.display,
    fontSize: 54,
    lineHeight: 58,
    marginTop: 4,
  },
  alertSub: { color: '#000000', fontSize: 16, fontWeight: '800', textAlign: 'center' },
  medicalLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 48,
    borderWidth: 1,
    borderColor: RACING_THEME.border,
    borderRadius: 12,
  },
  medicalLinkText: { color: RACING_THEME.text, fontSize: 16, fontWeight: '800' },
  alertPane: { flex: 1, paddingHorizontal: 16, gap: 14 },
  alertQuestion: { color: RACING_THEME.text, fontSize: 22, fontWeight: '900', marginTop: 4 },
  severityButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 104,
    paddingHorizontal: 18,
    borderRadius: 18,
  },
  severityHurt: { backgroundColor: AMBER },
  severityOk: { borderWidth: 3, borderColor: AMBER, backgroundColor: '#141414' },
  severityCopy: { flex: 1 },
  severityTitle: {
    color: '#000000',
    fontFamily: RACING_FONT.display,
    fontSize: 28,
    lineHeight: 31,
  },
  severityTitleLight: { color: AMBER },
  severitySub: { color: '#000000', fontSize: 15, fontWeight: '800' },
  severitySubLight: { color: RACING_THEME.text },
  sendingRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sendingText: { color: RACING_THEME.text, fontSize: 16, fontWeight: '800' },
  outcomeBox: { padding: 14, borderRadius: 12, borderWidth: 2, borderColor: RACING_THEME.positive },
  outcomeBoxError: { borderColor: AMBER },
  outcomeTitle: { color: RACING_THEME.text, fontSize: 18, fontWeight: '900' },
  outcomeText: { color: RACING_THEME.textSecondary, fontSize: 15, lineHeight: 21, marginTop: 4 },
  alertDisclaimer: { color: RACING_THEME.textMuted, fontSize: 13, lineHeight: 19 },
});
