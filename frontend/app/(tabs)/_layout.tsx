import React, { useCallback, useEffect, useState } from 'react';
import { Tabs, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { View, StyleSheet, Pressable, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import { useSubscription } from '../_layout';
import { BeginnerGuideProvider } from '@/lib/BeginnerGuideContext';
import { RACING_FONT, RACING_THEME } from '@/lib/appTheme';
import { AccessibilityText as Text } from '@/lib/accessibilityMode';
import BeginnerGuide from '@/components/BeginnerGuide';

// v2: the guide was rebuilt around the Ride flow, so everyone sees the new one once.
const TUTORIAL_STORAGE_KEY = 'wreckless_beginner_guide_seen_v2';

/** Tabs shown in the bar, in order. Everything else is reached from More. */
const VISIBLE_TABS = ['index', 'profile', 'more'] as const;
const MORE_ROUTES = new Set(['more', 'ride-better', 'saved', 'map', 'settings', 'medical-id']);

const APP_THEME = {
  accent: RACING_THEME.primary,
  accentSoft: RACING_THEME.accentSoft,
  tabBar: RACING_THEME.background,
  tabBarBorder: RACING_THEME.primary,
  inactive: RACING_THEME.textMuted,
  text: RACING_THEME.text,
  panel: RACING_THEME.background,
};

const routeLabelMap: Record<string, string> = {
  index: 'Ride',
  profile: 'Me',
  more: 'More',
};

const routeIconMap: Record<string, keyof typeof Ionicons.glyphMap> = {
  index: 'speedometer',
  profile: 'person',
  more: 'menu',
};

type CustomTabBarProps = {
  state: {
    index: number;
    routes: { key: string; name: string }[];
  };
  navigateToTab: (routeKey: string) => void;
};

function CustomTabBar({
  state,
  navigateToTab,
}: CustomTabBarProps) {
  const insets = useSafeAreaInsets();
  const viewport = useWindowDimensions();
  const isCompactViewport = Math.min(viewport.width, viewport.height) <= 430;
  const currentRoute = state.routes[state.index]?.name;

  return (
    <View
      style={[
        styles.tabRail,
        {
          backgroundColor: APP_THEME.tabBar,
          borderTopColor: APP_THEME.tabBarBorder,
          paddingBottom: insets.bottom + (isCompactViewport ? 2 : 8),
          paddingTop: isCompactViewport ? 3 : 6,
        },
      ]}
    >
      {VISIBLE_TABS.map((name) => state.routes.find((route) => route.name === name))
        .filter((route): route is { key: string; name: string } => Boolean(route))
        .map((route) => {
        const isFocused =
          state.routes[state.index]?.key === route.key ||
          (route.name === 'more' && !!currentRoute && MORE_ROUTES.has(currentRoute));

        return (
          <Pressable
            key={route.key}
            accessibilityRole="button"
            accessibilityLabel={routeLabelMap[route.name] ?? route.name}
            accessibilityState={{ selected: isFocused }}
            onPress={() => {
              navigateToTab(route.key);
            }}
            style={[
              styles.tabButton,
              isFocused && {
                backgroundColor: RACING_THEME.primary,
                borderWidth: 1,
                borderColor: RACING_THEME.accent,
                borderRadius: 7,
                shadowColor: RACING_THEME.primary,
                shadowOpacity: 0.45,
                shadowRadius: 8,
              },
              isCompactViewport && styles.compactTabButton,
            ]}
          >
            <Ionicons
              name={routeIconMap[route.name] ?? 'ellipse'}
              size={isCompactViewport ? 18 : 20}
              color={isFocused ? RACING_THEME.text : APP_THEME.inactive}
            />
            <Text
              style={[
                styles.tabLabel,
                isCompactViewport && styles.compactTabLabel,
                { color: isFocused ? RACING_THEME.text : APP_THEME.inactive },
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

      <BeginnerGuideProvider value={{ startBeginnerGuide, reportGuideTarget }}>
        {/* Only VISIBLE_TABS are drawn in the bar. The other screens stay routable
            (no `href: null`, which now redirects hidden tabs) and are opened from More. */}
        <Tabs
          screenOptions={{
            headerShown: false,
            lazy: true,
            sceneStyle: { backgroundColor: RACING_THEME.background },
            tabBarStyle: { display: 'none' },
            tabBarShowLabel: false,
          }}
          tabBar={(props) => {
            if (props.state.routes[props.state.index]?.name === 'settings') {
              return null;
            }
            return (
              <CustomTabBar {...props} />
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
              title: 'Skills & Safety',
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
            name="profile"
            options={{
              title: 'Me',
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
    borderTopWidth: 2,
    borderTopColor: RACING_THEME.primary,
    paddingTop: 6,
    paddingHorizontal: 4,
    justifyContent: 'space-around',
    backgroundColor: RACING_THEME.background,
    shadowColor: RACING_THEME.primary,
    shadowOpacity: 0.32,
    shadowRadius: 10,
    elevation: 8,
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    minHeight: 58,
    marginHorizontal: 1,
    paddingHorizontal: 2,
    paddingVertical: 4,
    borderWidth: 1,
    borderTopColor: RACING_THEME.borderSubtle,
    borderBottomColor: RACING_THEME.borderSubtle,
    borderLeftColor: RACING_THEME.borderSubtle,
    borderRightColor: RACING_THEME.borderSubtle,
    borderRadius: 7,
    backgroundColor: RACING_THEME.background,
  },
  compactTabButton: {
    minHeight: 50,
    gap: 1,
    paddingVertical: 2,
  },
  tabLabel: {
    fontFamily: RACING_FONT.display,
    fontSize: 14,
    fontStyle: 'italic',
    letterSpacing: 0.25,
    textAlign: 'center',
  },
  compactTabLabel: {
    fontSize: 12,
    letterSpacing: 0,
  },
});
