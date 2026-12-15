import React, { useCallback, useEffect, useState } from 'react';
import { Tabs, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { View, StyleSheet, Pressable, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import { useSubscription } from '../_layout';
import { BeginnerGuideProvider } from '@/lib/BeginnerGuideContext';
import { RACING_THEME } from '@/lib/appTheme';
import { AccessibilityText as Text } from '@/lib/accessibilityMode';
import BeginnerGuide from '@/components/BeginnerGuide';
import V2Header from '@/components/v2/V2Header';
import { SOSProvider } from '@/lib/SOSContext';
import { TabChromeContext } from '@/lib/TabChromeContext';
import { MIN_TAP, V2 , useV2Theme } from '@/lib/v2Theme';

// v2: the guide was rebuilt around the Ride flow, so everyone sees the new one once.
const TUTORIAL_STORAGE_KEY = 'wreckless_beginner_guide_seen_v2';

/** Tabs shown in the bar, in order. Everything else is reached from Jumps or Me. */
const VISIBLE_TABS = ['index', 'jumps', 'me'] as const;
const JUMPS_ROUTES = new Set(['jumps', 'saved', 'map', 'tracks']);
const ME_ROUTES = new Set(['me', 'more', 'profile', 'ride-better', 'settings', 'medical-id']);

/** Secondary screens get a v2 top bar (back + title + SOS) drawn by this layout. */
const SECONDARY_TITLES: Record<string, { title: string; back: '/jumps' | '/me' }> = {
  saved: { title: 'Saved spots', back: '/jumps' },
  map: { title: 'Explore', back: '/jumps' },
  profile: { title: 'Rider & bike', back: '/me' },
  'ride-better': { title: 'Safety', back: '/me' },
  'medical-id': { title: 'Medical ID', back: '/me' },
  settings: { title: 'Settings', back: '/me' },
  more: { title: 'More', back: '/me' },
};

function SecondaryHeader({ route }: { route: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const config = SECONDARY_TITLES[route];
  return (
    <View style={{ paddingTop: insets.top, backgroundColor: V2.bg, borderBottomWidth: 1, borderBottomColor: V2.line }}>
      <V2Header title={config?.title} onBack={() => router.navigate(config?.back ?? '/me')} />
    </View>
  );
}

const routeLabelMap: Record<string, string> = {
  index: 'Ride',
  jumps: 'Jumps',
  me: 'Me',
};

const routeIconMap: Record<string, keyof typeof Ionicons.glyphMap> = {
  index: 'radio-button-on',
  jumps: 'triangle',
  me: 'person-circle',
};

type CustomTabBarProps = {
  state: {
    index: number;
    routes: { key: string; name: string }[];
  };
  navigateToTab: (routeKey: string) => void;
  onTabPress: (routeName: string, isFocused: boolean, navigate: () => void) => void;
};

function CustomTabBar({
  state,
  navigateToTab,
  onTabPress,
}: CustomTabBarProps) {
  const insets = useSafeAreaInsets();
  const viewport = useWindowDimensions();
  const isCompactViewport = Math.min(viewport.width, viewport.height) <= 430;
  const currentRoute = state.routes[state.index]?.name;
  const theme = useV2Theme();

  return (
    <View
      style={[
        styles.tabRail,
        {
          paddingBottom: insets.bottom + (isCompactViewport ? 4 : 8),
          paddingTop: 6,
        },
      ]}
    >
      {VISIBLE_TABS.map((name) => state.routes.find((route) => route.name === name))
        .filter((route): route is { key: string; name: string } => Boolean(route))
        .map((route) => {
        const isFocused =
          state.routes[state.index]?.key === route.key ||
          (route.name === 'jumps' && !!currentRoute && JUMPS_ROUTES.has(currentRoute)) ||
          (route.name === 'me' && !!currentRoute && ME_ROUTES.has(currentRoute));

        return (
          <Pressable
            key={route.key}
            accessibilityRole="button"
            accessibilityLabel={routeLabelMap[route.name] ?? route.name}
            accessibilityState={{ selected: isFocused }}
            onPress={() => {
              onTabPress(route.name, isFocused, () => navigateToTab(route.key));
            }}
            style={styles.tabButton}
          >
            <Ionicons
              name={routeIconMap[route.name] ?? 'ellipse'}
              size={26}
              color={isFocused ? theme.accentInk : V2.dim}
            />
            <Text
              style={[
                styles.tabLabel,
                isCompactViewport && styles.compactTabLabel,
                { color: isFocused ? theme.accentInk : V2.muted },
              ]}
            >
              {routeLabelMap[route.name] ?? route.name}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function TabLayout() {
  const { isTrial, trialInfo } = useSubscription();
  const [, fontError] = useFonts({
    ...Ionicons.font,
    TekoBold: require('../../assets/fonts/Teko-Bold.ttf'),
  });
  const router = useRouter();
  const [showTutorial, setShowTutorial] = useState(false);
  const [tutorialStorageError, setTutorialStorageError] = useState(false);
  const [tabBarHidden, setTabBarHidden] = useState(false);
  const rideReselectRef = React.useRef<(() => void) | null>(null);
  const tabChrome = React.useMemo(
    () => ({
      setTabBarHidden,
      setRideReselectHandler: (handler: (() => void) | null) => {
        rideReselectRef.current = handler;
      },
    }),
    []
  );
  const handleTabPress = useCallback((routeName: string, isFocused: boolean, navigate: () => void) => {
    if (routeName === 'index' && isFocused) {
      rideReselectRef.current?.();
    }
    navigate();
  }, []);

  // Kept for screens that still report layout targets; the full-screen guide
  // no longer points at on-screen elements.
  const reportGuideTarget = useCallback(() => {}, []);

  useEffect(() => {
    if (fontError) {
      console.error('Could not load app fonts:', fontError);
    }
  }, [fontError]);

  useEffect(() => {
    let isMounted = true;

    AsyncStorage.getItem(TUTORIAL_STORAGE_KEY)
      .then((hasSeenTutorial) => {
        if (isMounted && hasSeenTutorial !== 'true') {
          setShowTutorial(true);
        }
      })
      .catch((error: unknown) => {
        console.error('Could not read beginner guide preference:', error);
        if (isMounted) {
          setShowTutorial(true);
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const finishTutorial = async ({ setUpMedicalId }: { setUpMedicalId: boolean }) => {
    try {
      await AsyncStorage.setItem(TUTORIAL_STORAGE_KEY, 'true');
      setTutorialStorageError(false);
    } catch (error) {
      console.error('Could not save beginner guide preference:', error);
      setTutorialStorageError(true);
    }
    // Never trap the rider in the guide, even if the preference could not be saved.
    setShowTutorial(false);
    if (setUpMedicalId) {
      router.navigate('/medical-id');
    }
  };

  const startBeginnerGuide = useCallback(() => {
    setTutorialStorageError(false);
    setShowTutorial(true);
  }, []);

  return (
    <View style={{ flex: 1 }}>
      {/* Trial Banner */}
      {isTrial && trialInfo && (
        <View style={styles.trialBanner}>
          <Ionicons name="time" size={16} color={RACING_THEME.text} />
          <Text style={styles.trialBannerText}>
            Free Trial: {trialInfo.trial_days_remaining?.toFixed(1)} days remaining
          </Text>
        </View>
      )}

      <SOSProvider>
      <TabChromeContext.Provider value={tabChrome}>
      <BeginnerGuideProvider value={{ startBeginnerGuide, reportGuideTarget }}>
        {/* Only VISIBLE_TABS are drawn in the bar. The other screens stay routable
            (no `href: null`, which now redirects hidden tabs) and are opened from More. */}
        <Tabs
          screenOptions={({ route }) => ({
            headerShown: route.name in SECONDARY_TITLES,
            header: () => <SecondaryHeader route={route.name} />,
            lazy: true,
            sceneStyle: { backgroundColor: V2.bg },
            tabBarStyle: { display: 'none' },
            tabBarShowLabel: false,
          })}
          tabBar={(props) => {
            if (tabBarHidden || props.state.routes[props.state.index]?.name === 'settings') {
              return null;
            }
            return (
              <CustomTabBar {...props} onTabPress={handleTabPress} />
            );
          }}
        >
          <Tabs.Screen
            name="index"
            options={{
              title: 'Ride',
            }}
          />
          <Tabs.Screen
            name="ride-better"
            options={{
              title: 'Safety',
            }}
          />
          <Tabs.Screen
            name="measure"
            options={{
              href: null,
            }}
          />
          <Tabs.Screen
            name="saved"
            options={{
              title: 'Saved Spots',
            }}
          />
          <Tabs.Screen
            name="map"
            options={{
              title: 'Explore',
            }}
          />
          <Tabs.Screen
            name="jumps"
            options={{
              title: 'Jumps',
            }}
          />
          <Tabs.Screen
            name="tracks"
            options={{
              title: 'Tracks',
            }}
          />
          <Tabs.Screen
            name="me"
            options={{
              title: 'Me',
            }}
          />
          <Tabs.Screen
            name="profile"
            options={{
              title: 'Rider & bike',
            }}
          />
          <Tabs.Screen
            name="more"
            options={{
              title: 'More',
            }}
          />
          <Tabs.Screen
            name="medical-id"
            options={{
              title: 'Medical ID',
            }}
          />
          <Tabs.Screen
            name="settings"
            options={{
            }}
          />
        </Tabs>
      </BeginnerGuideProvider>
      </TabChromeContext.Provider>
      </SOSProvider>

      {showTutorial && (
        <BeginnerGuide onFinish={(options) => void finishTutorial(options)} storageError={tutorialStorageError} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  trialBanner: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: RACING_THEME.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 16,
    gap: 8,
    zIndex: 10,
  },
  trialBannerText: {
    color: RACING_THEME.text,
    fontSize: 14,
    fontWeight: '600',
  },
  tabRail: {
    width: '100%',
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: V2.line,
    paddingHorizontal: 4,
    justifyContent: 'space-around',
    backgroundColor: '#0E0E11',
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    minHeight: MIN_TAP + 6,
    paddingVertical: 4,
  },
  tabLabel: {
    fontSize: 16,
    fontWeight: '900',
    textAlign: 'center',
  },
  compactTabLabel: {
    fontSize: 15,
  },
});
