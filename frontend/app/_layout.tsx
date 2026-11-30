import React, { useState, useEffect, useCallback, useRef, createContext, useContext } from 'react';
import { Stack, useSegments } from 'expo-router';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import {
  APP_CANVAS_HEIGHT,
  APP_CANVAS_WIDTH,
  AppCanvasProvider,
} from '@/lib/appCanvas';
import {
  fetchJsonWithBackend,
  getDeviceId,
  isBackendConfigured,
  isPaywallEnabled,
  TrialInfo,
} from '@/lib/appSupport';
import { AccessibilityModeProvider } from '@/lib/accessibilityMode';

interface SubscriptionContextType {
  isSubscribed: boolean;
  isLoading: boolean;
  deviceId: string;
  isTrial: boolean;
  trialInfo: TrialInfo | null;
  statusMessage: string;
  checkSubscription: () => Promise<void>;
  setSubscribed: (value: boolean) => void;
}

export const SubscriptionContext = createContext<SubscriptionContextType>({
  isSubscribed: false,
  isLoading: true,
  deviceId: '',
  isTrial: false,
  trialInfo: null,
  statusMessage: '',
  checkSubscription: async () => {},
  setSubscribed: () => {},
});

export const useSubscription = () => useContext(SubscriptionContext);

export default function RootLayout() {
  const segments = useSegments();
  const { width, height } = useWindowDimensions();
  const [isSubscribed, setIsSubscribed] = useState(!isPaywallEnabled);
  const [isLoading, setIsLoading] = useState(isPaywallEnabled);
  const [deviceId, setDeviceId] = useState('');
  const [isTrial, setIsTrial] = useState(false);
  const [trialInfo, setTrialInfo] = useState<TrialInfo | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const isMountedRef = useRef(true);

  const checkSubscription = useCallback(async () => {
    try {
      const id = await getDeviceId();
      if (!isMountedRef.current) {
        return;
      }

      setDeviceId(id);
      
      if (!isBackendConfigured) {
        setIsSubscribed(true);
        setIsTrial(false);
        setTrialInfo(null);
        setStatusMessage('Offline mode enabled');
        setIsLoading(false);
        return;
      }

      if (!isPaywallEnabled) {
        setIsSubscribed(true);
        setIsTrial(false);
        setTrialInfo(null);
        setStatusMessage('Backend connected; subscriptions disabled');
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      const data = await fetchJsonWithBackend<{
        is_active: boolean;
        is_trial?: boolean;
        trial_info?: TrialInfo | null;
        status_message?: string;
      }>(`/api/subscription/status/${id}`);

      if (!isMountedRef.current) {
        return;
      }

      setIsSubscribed(Boolean(data.is_active));
      setIsTrial(Boolean(data.is_trial));
      setTrialInfo(data.trial_info ?? null);
      setStatusMessage(data.status_message ?? '');
      setIsLoading(false);
    } catch (error) {
      console.error('Error checking subscription:', error);
      if (!isMountedRef.current) {
        return;
      }

      setIsSubscribed(true);
      setIsTrial(false);
      setTrialInfo(null);
      setStatusMessage('Offline mode enabled');
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    const task =
      typeof requestIdleCallback === 'function'
        ? requestIdleCallback(() => {
            void checkSubscription();
          })
        : setTimeout(() => {
            void checkSubscription();
          }, 1);

    return () => {
      if (typeof cancelIdleCallback === 'function') {
        cancelIdleCallback(task);
      } else {
        clearTimeout(task);
      }
      isMountedRef.current = false;
    };
  }, [checkSubscription]);

  const setSubscribed = useCallback((value: boolean) => {
    setIsSubscribed(value);
    setIsTrial(false);
  }, []);
  const isSplashScreen = segments.length === 1 && segments[0] === 'index';
  const isCompactViewport = Math.min(width, height) <= 430;
  const useViewportCanvas = isSplashScreen || isCompactViewport;
  const uiScale = useViewportCanvas
    ? 1
    : Math.min(width / APP_CANVAS_WIDTH, height / APP_CANVAS_HEIGHT);
  const frameWidth = useViewportCanvas ? width : APP_CANVAS_WIDTH;
  const frameHeight = useViewportCanvas ? height : APP_CANVAS_HEIGHT;

  return (
    <AccessibilityModeProvider>
      <SubscriptionContext.Provider value={{
        isSubscribed,
        isLoading,
        deviceId,
        isTrial,
        trialInfo,
        statusMessage,
        checkSubscription,
        setSubscribed,
      }}>
        <AppCanvasProvider dimensions={{ width: frameWidth, height: frameHeight }}>
          <View style={styles.appViewport}>
            <View
              style={{
                width: frameWidth,
                height: frameHeight,
                transform: [{ scale: uiScale }],
              }}
            >
              <Stack screenOptions={{ headerShown: false }}>
                <Stack.Screen name="index" />
                <Stack.Screen name="(tabs)" />
                <Stack.Screen name="paywall" />
                <Stack.Screen name="payment-success" />
                <Stack.Screen name="payment-cancel" />
              </Stack>
            </View>
          </View>
        </AppCanvasProvider>
      </SubscriptionContext.Provider>
    </AccessibilityModeProvider>
  );
}

const styles = StyleSheet.create({
  appViewport: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
