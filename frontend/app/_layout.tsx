import React, { useState, useEffect, useCallback, useRef, createContext, useContext } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import { AppState, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import * as Notifications from 'expo-notifications';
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
  refreshSharedLocationIfEnabled,
  TrialInfo,
} from '@/lib/appSupport';
import { AccessibilityModeProvider, ColorSchemeToast } from '@/lib/accessibilityMode';
import {
  ensureRiderAlertChannel,
  installNotificationHandler,
  riderAlertParamsFromData,
} from '@/lib/pushNotifications';

installNotificationHandler();

/**
 * Opens the rider-alert screen when a rider-alert push is tapped (also on cold start), and
 * keeps this rider's shared location fresh when the app opens or returns to the foreground
 * (only if they already turned location sharing on; never prompts).
 */
function useRiderAlertPlumbing(segments: string[]) {
  const router = useRouter();
  const routerRef = useRef(router);
  // Wait until the app has left the launch redirect, so the alert screen is pushed on top
  // of the tabs instead of being replaced by the redirect on a cold start.
  const isReady = segments.length > 0 && segments[0] !== 'index';
  const isReadyRef = useRef(isReady);
  const pendingAlertRef = useRef<Record<string, string> | null>(null);

  useEffect(() => {
    routerRef.current = router;
    isReadyRef.current = isReady;
    if (isReady && pendingAlertRef.current) {
      const params = pendingAlertRef.current;
      pendingAlertRef.current = null;
      router.push({ pathname: '/rider-alert', params });
    }
  }, [isReady, router]);

  useEffect(() => {
    if (Platform.OS === 'web') {
      return;
    }
    let handledId: string | null = null;
    const open = (response: Notifications.NotificationResponse | null) => {
      if (!response) {
        return;
      }
      const id = response.notification.request.identifier;
      if (id === handledId) {
        return;
      }
      const params = riderAlertParamsFromData(response.notification.request.content.data);
      if (!params) {
        return;
      }
      handledId = id;
      if (isReadyRef.current) {
        routerRef.current.push({ pathname: '/rider-alert', params });
      } else {
        pendingAlertRef.current = { ...params };
      }
    };

    void ensureRiderAlertChannel().catch(() => {});
    Notifications.getLastNotificationResponseAsync()
      .then(open)
      .catch(() => {});
    const subscription = Notifications.addNotificationResponseReceivedListener(open);
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    void refreshSharedLocationIfEnabled();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void refreshSharedLocationIfEnabled();
      }
    });
    return () => subscription.remove();
  }, []);
}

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
  useRiderAlertPlumbing(segments);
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
                <Stack.Screen name="rider-alert" options={{ presentation: 'modal' }} />
              </Stack>
              <ColorSchemeToast />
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
