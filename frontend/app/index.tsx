import { Redirect } from 'expo-router';

/**
 * The app opens straight onto the Ride screen (the "10-second moment").
 * The old image splash with Jump / Learn / Explore hotspots is kept in
 * components/StartupSplash.tsx in case it is wanted again.
 */
export default function StartupScreen() {
  return <Redirect href="/(tabs)" />;
}
