import React, { createContext, PropsWithChildren, useCallback, useContext, useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import CrashSheet, { CrashReason } from '@/components/CrashSheet';
import { dial911, sendCrashRiderAlert } from './crashActions';

type OpenSOSOptions = { reason?: CrashReason; detail?: string };

type SOSContextValue = {
  /** Opens the full-screen crash screen from anywhere in the app. */
  openSOS: (options?: OpenSOSOptions) => void;
  isOpen: boolean;
};

const SOSContext = createContext<SOSContextValue>({ openSOS: () => {}, isOpen: false });

export function SOSProvider({ children }: PropsWithChildren) {
  const router = useRouter();
  const [state, setState] = useState<{ visible: boolean; reason: CrashReason; detail?: string; openCount: number }>({
    visible: false,
    reason: 'manual',
    openCount: 0,
  });

  const openSOS = useCallback((options?: OpenSOSOptions) => {
    setState((previous) =>
      // A detected impact never downgrades an SOS the rider already opened.
      previous.visible
        ? previous
        : {
            visible: true,
            reason: options?.reason ?? 'manual',
            detail: options?.detail,
            openCount: previous.openCount + 1,
          }
    );
  }, []);

  const value = useMemo(() => ({ openSOS, isOpen: state.visible }), [openSOS, state.visible]);

  return (
    <SOSContext.Provider value={value}>
      {children}
      <CrashSheet
        key={state.openCount}
        visible={state.visible}
        reason={state.reason}
        detail={state.detail}
        onClose={() => setState((previous) => ({ ...previous, visible: false }))}
        onCall911={dial911}
        onSendRiderAlert={sendCrashRiderAlert}
        onEditMedicalId={() => router.navigate('/medical-id')}
      />
    </SOSContext.Provider>
  );
}

export function useSOS() {
  return useContext(SOSContext);
}
