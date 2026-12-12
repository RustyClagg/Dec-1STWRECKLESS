// Previously app/index.tsx (opening splash). No longer routed; the app opens on the Ride screen.
import React from 'react';
import {
  ImageBackground,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { RACING_THEME } from '@/lib/appTheme';
import { AccessibilityModeButton } from '@/lib/accessibilityMode';

export default function StartupScreen() {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const imageWidth = Math.min(width, height * (570 / 665));
  const imageHeight = imageWidth * (665 / 570);

  return (
    <View style={styles.screen}>
      <ImageBackground
        source={require('../assets/images/wreckless-splash-screen.png')}
        style={[styles.imageFrame, { width: imageWidth, height: imageHeight }]}
        resizeMode="contain"
        accessible={false}
        imageStyle={styles.backgroundImage}
      />
      <StatusBar hidden />
      <View style={styles.safeArea} pointerEvents="box-none">
        <View style={styles.accessibilityModeButton}>
          <AccessibilityModeButton />
        </View>
        <View style={styles.topActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Settings"
            onPress={() => router.push('/(tabs)/settings')}
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open saved jumps"
            onPress={() => router.replace('/(tabs)/saved')}
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Jump, open the jump calculator"
          onPress={() => router.replace('/(tabs)')}
          style={({ pressed }) => [
            styles.jumpButton,
            pressed && styles.pressed,
          ]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Learn, open skills and safety"
          onPress={() => router.replace('/(tabs)/ride-better')}
          style={({ pressed }) => [styles.learnButton, pressed && styles.pressed]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Explore, open explore tab"
          onPress={() => router.replace('/(tabs)/map')}
          style={({ pressed }) => [styles.exploreButton, pressed && styles.pressed]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: RACING_THEME.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageFrame: {
    overflow: 'hidden',
  },
  backgroundImage: {
    width: '100%',
    height: '100%',
  },
  safeArea: {
    ...StyleSheet.absoluteFill,
  },
  topActions: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    zIndex: 2,
  },
  accessibilityModeButton: {
    position: 'absolute',
    top: 82,
    right: 12,
    zIndex: 3,
  },
  iconButton: {
    width: '18%',
    height: 76,
  },
  jumpButton: {
    position: 'absolute',
    left: '56%',
    top: '49%',
    width: '40%',
    height: '7.5%',
  },
  learnButton: {
    position: 'absolute',
    left: '56%',
    top: '57.5%',
    width: '40%',
    height: '7.5%',
  },
  exploreButton: {
    position: 'absolute',
    left: '56%',
    top: '66%',
    width: '40%',
    height: '7.5%',
  },
  pressed: {
    opacity: 0.7,
  },
});
