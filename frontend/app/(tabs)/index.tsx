import React, { Suspense, lazy, useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
  Modal,
  Share,
  Image,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import { useFocusEffect, useRouter } from 'expo-router';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import * as Speech from 'expo-speech';
import { getPreferredUnitSystem, savePreferredUnitSystem } from '@/lib/preferences';
import type { MeasureScreenHandle, Measurements } from './measure';
import { useBeginnerGuide } from '@/lib/BeginnerGuideContext';
import type { MotorcycleModel } from '@/lib/motorcycleData';
import { useAppCanvasDimensions } from '@/lib/appCanvas';
import { RACING_THEME } from '@/lib/appTheme';

// Temporary: on the web preview, Next skips validation so every step can be viewed.
const PREVIEW_NEXT = Platform.OS === 'web';
import {
  AccessibilityModeButton,
  AccessibilityText as Text,
  AccessibilityTextInput as TextInput,
} from '@/lib/accessibilityMode';
import Svg, {
  Path,
  Circle,
  Line,
  Text as SvgText,
  G,
  Polygon,
  Rect as SvgRect,
} from 'react-native-svg';
import * as Location from 'expo-location';
import {
  calculateJumpLocally,
  BackendConnectionError,
  BackendHttpError,
  CalculationResult,
  applyMotorcycleAdjustmentsToResult,
  fetchJsonWithBackend,
  getDeviceId,
  getSavedRiderWeight,
  getSelectedMotorcycle,
  getEmergencyDeviceId,
  getEmergencySettings,
  getLastNearbyAlertSentAt,
  getRemainingAlertCooldownMs,
  getRiderProfileData,
  isBackendConfigured,
  JumpCalculationInput,
  LocationData,
  logCallForHelp,
  recordRiderJump,
  SavedCalculation,
  saveCalculationLocally,
  sendNearbyRidersAlert,
  describeNearbyAlertResult,
  refreshSharedLocationIfEnabled,
  setLastNearbyAlertSentAt,
  updateEmergencySettings,
  saveRiderWeight,
} from '@/lib/appSupport';
import NeedHelpButton from '@/components/NeedHelpButton';
import { PocketMode, RideHome, RideResult, SOSButton } from '@/components/RideScreens';
import ScanFlow, { type ScanComplete } from '@/components/ScanFlow';
import { useSOS } from '@/lib/SOSContext';
import { useHideTabBar, useRideReselect } from '@/lib/TabChromeContext';
import { useGpsStatus } from '@/lib/useGpsStatus';
import { useImpactDetector } from '@/lib/useImpactDetector';
import { cueFeedback, type PocketCue } from '@/lib/cueFeedback';
import { assessScan, type ScanSources } from '@/lib/scanConfidence';
import {
  addRecentScan,
  getRecentScan,
  nameForJump,
  useOpenScanRequests,
  updateRecentScan,
  type RecentScan,
} from '@/lib/recentScans';
import { V2, MIN_TAP , useV2Theme } from '@/lib/v2Theme';

const POCKET_KEEP_AWAKE_TAG = 'wreckless-pocket-mode';
const POCKET_CUE_REPEAT_MS = 3000;
const POCKET_MIN_GAP_MS = 1200;

const MeasureScreen = lazy(() =>
  import('./measure').then((module) => ({ default: module.default }))
);

export default function Index() {
  const accentTheme = useV2Theme();
  const { width: windowWidth, height: windowHeight } = useAppCanvasDimensions();
  const isCompactPhone = Math.min(windowWidth, windowHeight) <= 430;
  const isWideLayout = windowWidth >= 400 && windowWidth > windowHeight;
  const { startBeginnerGuide } = useBeginnerGuide();
  const router = useRouter();
  const { openSOS } = useSOS();
  // Ride flow: home -> 3-step scan (or the older wizard/photo tool) -> result / pocket mode
  const [screen, setScreen] = useState<'ride' | 'scan' | 'legacy' | 'result'>('ride');
  const [isFocused, setIsFocused] = useState(true);
  const [currentScan, setCurrentScan] = useState<RecentScan | null>(null);
  const [showRiderEdit, setShowRiderEdit] = useState(false);
  const [riderEditBike, setRiderEditBike] = useState('');
  const [riderEditRider, setRiderEditRider] = useState('');
  const [isStartingPocket, setIsStartingPocket] = useState(false);
  // Input states
  const [rampHeight, setRampHeight] = useState('23');
  const [rampAngle, setRampAngle] = useState('30');
  const [gapDistance, setGapDistance] = useState('23');
  const [bikeWeight, setBikeWeight] = useState('');
  const [selectedMotorcycle, setSelectedMotorcycle] = useState<MotorcycleModel | null>(null);
  const [riderWeight, setRiderWeight] = useState('');
  const [landingHeight, setLandingHeight] = useState('0');
  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [inputStep, setInputStep] = useState(0);

  // UI states
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<CalculationResult | null>(null);
  const [showResultsPage, setShowResultsPage] = useState(false);
  const [useMetric, setUseMetric] = useState(false);
  const [inputMethod, setInputMethod] = useState<'manual' | 'measure'>('measure');
  const measureScreenRef = useRef<MeasureScreenHandle>(null);
  const [animationProgress, setAnimationProgress] = useState(0);
  const [isAnimating, setIsAnimating] = useState(false);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [isPacingActive, setIsPacingActive] = useState(false);
  const [pacingSpeed, setPacingSpeed] = useState<number | null>(null);
  const [pacingStatus, setPacingStatus] = useState('');
  const pacingSubscriptionRef = useRef<Location.LocationSubscription | null>(null);
  const pacingRequestedRef = useRef(false);
  const lastPacingAnnouncementRef = useRef<{ status: string; timestamp: number } | null>(null);
  const lastPacingStatusRef = useRef<string | null>(null);
  const pacingConfigRef = useRef<{
    requiredSpeed: number;
    recommendedSpeed: number;
    isMetric: boolean;
  } | null>(null);

  // Save modal states
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [saveDescription, setSaveDescription] = useState('');
  const [includeLocation, setIncludeLocation] = useState(true);
  const [shareCalculation, setShareCalculation] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isLoggingSimulatedJump, setIsLoggingSimulatedJump] = useState(false);
  const [currentLocation, setCurrentLocation] = useState<LocationData | null>(null);

  // Emergency alert states
  const [showCallHelpModal, setShowCallHelpModal] = useState(false);
  const [showAlertRidersModal, setShowAlertRidersModal] = useState(false);
  const [isSendingAlert, setIsSendingAlert] = useState(false);

  useEffect(() => {
    pacingConfigRef.current = result
      ? {
          requiredSpeed: useMetric ? result.required_speed_kph : result.required_speed_mph,
          recommendedSpeed: useMetric ? result.safety_speed_kph : result.safety_speed_mph,
          isMetric: useMetric,
        }
      : null;
  }, [result, useMetric]);

  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      return () => setIsFocused(false);
    }, [])
  );

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;
      const loadRiderSettings = async () => {
        try {
          const preferredUnits = await getPreferredUnitSystem();
          if (!isMounted) {
            return;
          }
          const metric = preferredUnits === 'metric';
          setUseMetric(metric);

          try {
            const motorcycle = await getSelectedMotorcycle();
            if (isMounted) {
              setSelectedMotorcycle(motorcycle);
              const weight = metric ? motorcycle.weight_lbs / 2.20462 : motorcycle.weight_lbs;
              setBikeWeight(weight.toFixed(1));
            }
          } catch (error) {
            console.error('Could not load selected bike weight:', error);
          }

          try {
            const savedRiderWeight = await getSavedRiderWeight();
            if (isMounted && savedRiderWeight !== null) {
              const riderWeightValue = metric ? savedRiderWeight / 2.20462 : savedRiderWeight;
              setRiderWeight(riderWeightValue.toFixed(1));
            }
          } catch (error) {
            console.error('Could not load saved rider weight:', error);
          }
        } catch (error) {
          console.error('Could not load unit preference:', error);
        }
      };

      void loadRiderSettings();

      return () => {
        isMounted = false;
      };
    }, [])
  );

  const updateUnitPreference = async (metric: boolean) => {
    const previousValue = useMetric;
    if (previousValue !== metric) {
      const convertDistanceValue = (value: string) => {
        const parsed = Number.parseFloat(value);
        if (!Number.isFinite(parsed)) {
          return value;
        }
        const converted = metric ? parsed / 3.28084 : parsed * 3.28084;
        return converted.toFixed(1);
      };
      const convertWeightValue = (value: string) => {
        const parsed = Number.parseFloat(value);
        if (!Number.isFinite(parsed)) {
          return value;
        }
        const converted = metric ? parsed / 2.20462 : parsed * 2.20462;
        return converted.toFixed(1);
      };

      setRampHeight((value) => convertDistanceValue(value));
      setLandingHeight((value) => convertDistanceValue(value));
      setGapDistance((value) => convertDistanceValue(value));
      setBikeWeight((value) => convertWeightValue(value));
      setRiderWeight((value) => convertWeightValue(value));
    }
    setUseMetric(metric);
    try {
      await savePreferredUnitSystem(metric ? 'metric' : 'imperial');
    } catch (error) {
      console.error('Could not save unit preference:', error);
      setUseMetric(previousValue);
      Alert.alert('Could not save units', 'Your unit preference was not changed. Please try again.');
    }
  };

  const stopPacing = useCallback(() => {
    pacingRequestedRef.current = false;
    setIsStartingPocket(false);
    deactivateKeepAwake(POCKET_KEEP_AWAKE_TAG).catch(() => {});
    pacingSubscriptionRef.current?.remove();
    pacingSubscriptionRef.current = null;
    setIsPacingActive(false);
    setPacingSpeed(null);
    setPacingStatus('');
    lastPacingAnnouncementRef.current = null;
    lastPacingStatusRef.current = null;
    void Speech.stop().catch((error: unknown) => {
      console.error('Could not stop pacing speech:', error);
    });
  }, []);

  useFocusEffect(
    useCallback(() => {
      return () => {
        pacingRequestedRef.current = false;
        deactivateKeepAwake(POCKET_KEEP_AWAKE_TAG).catch(() => {});
        pacingSubscriptionRef.current?.remove();
        pacingSubscriptionRef.current = null;
        setIsPacingActive(false);
        setPacingSpeed(null);
        setPacingStatus('');
        lastPacingAnnouncementRef.current = null;
        lastPacingStatusRef.current = null;
        void Speech.stop().catch((error: unknown) => {
          console.error('Could not stop pacing speech:', error);
        });
      };
    }, [])
  );

  const handlePacingLocation = useCallback((location: Location.LocationObject) => {
    const config = pacingConfigRef.current;
    const speedMetersPerSecond = location.coords.speed;
    if (!config || speedMetersPerSecond === null || speedMetersPerSecond < 0) {
      return;
    }

    const currentSpeed = config.isMetric
      ? speedMetersPerSecond * 3.6
      : speedMetersPerSecond * 2.236936;
    // Short spoken cues for Pocket Mode. Hysteresis (1.5 units) stops the cue
    // flapping when the rider sits right on a boundary.
    const previousStatus = lastPacingStatusRef.current;
    const status =
      previousStatus === 'FASTER' && currentSpeed < config.requiredSpeed + 1.5
        ? previousStatus
        : previousStatus === 'SLOWER' && currentSpeed > config.recommendedSpeed - 1.5
          ? previousStatus
          : currentSpeed < config.requiredSpeed
            ? 'FASTER'
            : currentSpeed <= config.recommendedSpeed
              ? 'HOLD IT'
              : 'SLOWER';
    lastPacingStatusRef.current = status;
    setPacingSpeed(currentSpeed);
    setPacingStatus(status);

    // Speak immediately when the cue changes, otherwise repeat it every few
    // seconds so the rider keeps hearing it on the approach.
    const now = Date.now();
    const lastAnnouncement = lastPacingAnnouncementRef.current;
    if (lastAnnouncement) {
      const sinceLast = now - lastAnnouncement.timestamp;
      if (sinceLast < POCKET_MIN_GAP_MS) {
        return;
      }
      if (lastAnnouncement.status === status && sinceLast < POCKET_CUE_REPEAT_MS) {
        return;
      }
    }

    lastPacingAnnouncementRef.current = { status, timestamp: now };
    cueFeedback(status as PocketCue);
    const spoken = status === 'HOLD IT' ? 'Hold it' : status === 'FASTER' ? 'Faster' : 'Slower';
    void Speech.stop()
      .then(() => Speech.speak(spoken, { language: 'en-US', rate: 1.05 }))
      .catch((error: unknown) => {
        console.error('Could not play pacing speech:', error);
      });
  }, []);

  const startPacing = async () => {
    if (!result || isPacingActive || pacingRequestedRef.current) {
      return;
    }

    pacingRequestedRef.current = true;
    setIsStartingPocket(true);
    setPacingStatus('');
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!pacingRequestedRef.current) {
        return;
      }
      if (permission.status !== 'granted') {
        pacingRequestedRef.current = false;
        setIsStartingPocket(false);
        setPacingStatus('Location permission is required for Pocket Mode.');
        Alert.alert(
          'Location permission needed',
          'Allow location access while using the app to hear live speed guidance.'
        );
        return;
      }

      const subscription = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.BestForNavigation,
          timeInterval: 1000,
          distanceInterval: 1,
        },
        handlePacingLocation
      );
      if (!pacingRequestedRef.current) {
        subscription.remove();
        return;
      }

      pacingSubscriptionRef.current = subscription;
      setIsPacingActive(true);
      // Riding now: keep the shared location fresh so this rider can get nearby alerts.
      void refreshSharedLocationIfEnabled({ force: true });
      setIsStartingPocket(false);
      activateKeepAwakeAsync(POCKET_KEEP_AWAKE_TAG).catch(() => {});
      const config = pacingConfigRef.current;
      if (config) {
        const unitWords = config.isMetric ? 'kilometers per hour' : 'miles per hour';
        lastPacingAnnouncementRef.current = { status: 'intro', timestamp: Date.now() };
        void Speech.stop()
          .then(() =>
            Speech.speak(
              `Pocket mode on. Target ${Math.round(config.requiredSpeed)} to ${Math.max(
                Math.round(config.requiredSpeed),
                Math.round(config.recommendedSpeed)
              )} ${unitWords}. Start slow.`,
              { language: 'en-US', rate: 1 }
            )
          )
          .catch(() => {});
      }
    } catch (error) {
      if (!pacingRequestedRef.current) {
        return;
      }
      pacingRequestedRef.current = false;
      setIsStartingPocket(false);
      console.error('Could not start live speed guidance:', error);
      setPacingStatus('Could not start speed guidance. Check location settings and try again.');
      Alert.alert('Could not start speed guidance', 'Check location settings and try again.');
    }
  };

  const loadCurrentLocation = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setCurrentLocation(null);
        return null;
      }

      const location = await Location.getCurrentPositionAsync({});
      const address = await Location.reverseGeocodeAsync({
        latitude: location.coords.latitude,
        longitude: location.coords.longitude,
      });
      const nextLocation = {
        latitude: location.coords.latitude,
        longitude: location.coords.longitude,
        address: address[0]
          ? `${address[0].city || ''}${address[0].city && address[0].region ? ', ' : ''}${address[0].region || ''}`
          : undefined,
      };
      setCurrentLocation(nextLocation);
      return nextLocation;
    } catch (error) {
      console.log('Error getting location:', error);
      setCurrentLocation(null);
      return null;
    }
  };

  // Animation effect
  useEffect(() => {
    if (isAnimating && result) {
      const duration = result.flight_time_seconds * 1000;
      const startTime = Date.now();

      const animate = () => {
        const elapsed = Date.now() - startTime;
        const progress = Math.min(elapsed / duration, 1);
        setAnimationProgress(progress);

        if (progress < 1) {
          requestAnimationFrame(animate);
        } else {
          setIsAnimating(false);
        }
      };

      requestAnimationFrame(animate);
    }
  }, [isAnimating, result]);

  const validateInputs = (values = {
    rampAngle,
    gapDistance,
    bikeWeight,
    riderWeight,
    rampHeight,
    landingHeight,
  }): boolean => {
    if (!values.rampAngle || !values.gapDistance || !values.bikeWeight || !values.riderWeight) {
      Alert.alert('Missing Information', 'Please fill in all required fields (ramp angle, gap distance, bike weight, and rider weight).');
      return false;
    }

    const angle = parseFloat(values.rampAngle);
    if (!Number.isFinite(angle) || angle <= 0 || angle >= 90) {
      Alert.alert('Invalid Angle', 'Ramp angle must be between 0 and 90 degrees.');
      return false;
    }

    const gap = parseFloat(values.gapDistance);
    if (!Number.isFinite(gap) || gap <= 0 || gap > 100) {
      Alert.alert(
        'Invalid Distance',
        `Gap distance must be greater than 0 and no more than 100 ${useMetric ? 'meters' : 'feet'}.`
      );
      return false;
    }

    const parsedRampHeight = values.rampHeight.trim() ? parseFloat(values.rampHeight) : 0;
    if (!Number.isFinite(parsedRampHeight) || parsedRampHeight < 0) {
      Alert.alert('Invalid Ramp Height', 'Ramp height must be a finite, non-negative number.');
      return false;
    }

    const parsedLandingHeight = values.landingHeight.trim()
      ? parseFloat(values.landingHeight)
      : 0;
    if (!Number.isFinite(parsedLandingHeight)) {
      Alert.alert('Invalid Landing Height', 'Landing height must be a finite number.');
      return false;
    }

    const bikeWeightValue = parseFloat(values.bikeWeight);
    const riderWeightValue = parseFloat(values.riderWeight);
    if (
      !Number.isFinite(bikeWeightValue) ||
      bikeWeightValue <= 0 ||
      !Number.isFinite(riderWeightValue) ||
      riderWeightValue <= 0
    ) {
      Alert.alert('Invalid Weight', 'Bike weight and rider weight must be greater than 0.');
      return false;
    }

    return true;
  };

  const calculateSpeed = async (measurements?: Measurements) => {
    const convertDistance = (feet: number) => (useMetric ? feet * 0.3048 : feet);
    const values = {
      rampHeight: measurements?.rampHeight !== null && measurements?.rampHeight !== undefined
        ? convertDistance(measurements.rampHeight).toFixed(2)
        : rampHeight,
      rampAngle: measurements?.rampAngle !== null && measurements?.rampAngle !== undefined
        ? String(measurements.rampAngle)
        : rampAngle,
      gapDistance: measurements?.gapDistance !== null && measurements?.gapDistance !== undefined
        ? convertDistance(measurements.gapDistance).toFixed(2)
        : gapDistance,
      bikeWeight,
      riderWeight,
      landingHeight: measurements?.landingHeight !== null && measurements?.landingHeight !== undefined
        ? convertDistance(measurements.landingHeight).toFixed(2)
        : landingHeight,
    };
    if (!validateInputs(values)) return;

    setIsLoading(true);
    stopPacing();
    setResult(null);

    try {
      const inputData: JumpCalculationInput = {
        ramp_height: parseFloat(values.rampHeight) || 0,
        ramp_angle: parseFloat(values.rampAngle),
        gap_distance: parseFloat(values.gapDistance),
        bike_weight: parseFloat(values.bikeWeight),
        rider_weight: parseFloat(values.riderWeight),
        landing_height: parseFloat(values.landingHeight) || 0,
        unit_system: useMetric ? 'metric' : 'imperial',
      };

      const data = await computeResult(inputData);
      // Older wizard / photo tool: a photo-measured or sensor value counts as captured.
      const sources: ScanSources = {
        takeoff: measurements?.rampAngle != null ? 'sensor' : 'manual',
        lip: values.rampHeight.trim() ? 'manual' : 'missing',
        landing: 'manual',
      };
      await showScanResult(data, sources, null);
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to calculate. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  /** Backend when reachable, otherwise the on-device math; then bike adjustments. */
  const computeResult = async (inputData: JumpCalculationInput): Promise<CalculationResult> => {
      let data: CalculationResult;

      if (isBackendConfigured) {
        try {
          data = await fetchJsonWithBackend<CalculationResult>('/api/calculate-jump', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(inputData),
          });
        } catch (error) {
          const canCalculateOffline =
            error instanceof BackendConnectionError ||
            (error instanceof BackendHttpError &&
              (error.status === 408 || error.status >= 500));
          if (!canCalculateOffline) {
            throw error;
          }
          data = calculateJumpLocally(inputData);
        }
      } else {
        data = calculateJumpLocally(inputData);
      }

      const calculationMotorcycle = await getSelectedMotorcycle();
      return applyMotorcycleAdjustmentsToResult(data, calculationMotorcycle);
  };

  /** Scores the scan, stores it in Recent, and opens the result screen. */
  const showScanResult = async (data: CalculationResult, sources: ScanSources, gpsAccuracyM: number | null) => {
    const confidence = assessScan(data.input_data, sources, gpsAccuracyM);
    const scan = await addRecentScan({ name: nameForJump(data), result: data, sources, confidence, gpsAccuracyM });
    setCurrentScan(scan);
    setResult(data);
    setScreen('result');
    setAnimationProgress(0);
    setIsAnimating(true);
  };

  /** New 3-step scan finished. */
  const runScan = async (scan: ScanComplete) => {
    setIsLoading(true);
    stopPacing();
    try {
      const data = await computeResult(scan.input);
      // Remember a body weight typed during the scan.
      const enteredRider = scan.input.rider_weight;
      if (!(Number.parseFloat(riderWeight) > 0) && enteredRider > 0) {
        setRiderWeight(String(enteredRider));
        void saveRiderWeight(useMetric ? enteredRider * 2.20462 : enteredRider).catch(() => {});
      }
      if (!(Number.parseFloat(bikeWeight) > 0)) {
        setBikeWeight(String(scan.input.bike_weight));
      }
      await showScanResult(data, scan.sources, scan.gpsAccuracyM);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to calculate. Please try again.';
      setPacingStatus(message);
      Alert.alert('Error', message);
    } finally {
      setIsLoading(false);
    }
  };

  /** Rider/bike edit on the result screen: recalculates the same jump. */
  const openRiderEdit = () => {
    if (!result) return;
    setRiderEditBike(String(Math.round(result.input_data.bike_weight)));
    setRiderEditRider(String(Math.round(result.input_data.rider_weight)));
    setShowRiderEdit(true);
  };

  const saveRiderEdit = async () => {
    if (!result) return;
    const bike = Number.parseFloat(riderEditBike);
    const rider = Number.parseFloat(riderEditRider);
    if (!(bike > 0) || !(rider > 0)) return;
    setShowRiderEdit(false);
    stopPacing();
    try {
      const data = await computeResult({ ...result.input_data, bike_weight: bike, rider_weight: rider });
      setResult(data);
      if (currentScan) {
        const confidence = assessScan(data.input_data, currentScan.sources, currentScan.gpsAccuracyM);
        const next = { ...currentScan, result: data, confidence };
        setCurrentScan(next);
        void updateRecentScan(currentScan.id, { result: data, confidence });
      }
      const metricResult = data.input_data.unit_system === 'metric';
      setRiderWeight(String(rider));
      setBikeWeight(String(bike));
      void saveRiderWeight(metricResult ? rider * 2.20462 : rider).catch(() => {});
    } catch (error: unknown) {
      setPacingStatus(error instanceof Error ? error.message : 'Could not recalculate.');
    }
  };

  const openRecentScan = useCallback((scan: RecentScan) => {
    setCurrentScan(scan);
    setResult(scan.result);
    setUseMetric(scan.result.input_data.unit_system === 'metric');
    setScreen('result');
  }, []);

  // Jumps tab asks the Ride screen to open one of its scans.
  const openScanById = useCallback(
    (id: string) => {
      void getRecentScan(id).then((scan) => {
        if (scan) openRecentScan(scan);
      });
    },
    [openRecentScan]
  );
  useOpenScanRequests(openScanById);

  const gps = useGpsStatus(isFocused && screen === 'ride');

  // Crash detection only while Pocket Mode runs (phone app; untested thresholds).
  const handleImpact = useCallback(
    (peakG: number) => {
      stopPacing();
      openSOS({ reason: 'impact', detail: `${Math.round(peakG)} g hit · then no movement` });
    },
    [stopPacing, openSOS]
  );
  useImpactDetector(isPacingActive, handleImpact);

  useHideTabBar(isPacingActive && screen === 'result');

  // Tapping Ride again goes back to the Ride home (never while Pocket Mode runs).
  const goHomeOnReselect = useCallback(() => {
    if (pacingRequestedRef.current) return;
    measureScreenRef.current?.stopAngleMeasurement();
    setScreen('ride');
  }, []);
  useRideReselect(goHomeOnReselect);

  const clearForm = () => {
    stopPacing();
    setRampHeight('23');
    setRampAngle('30');
    setGapDistance('23');
    setBikeWeight('');
    setRiderWeight('');
    setLandingHeight('0');
    setResult(null);
    setShowResultsPage(false);
    setAnimationProgress(0);
    setInputStep(0);
  };

  const applyMeasurements = (measurements: Measurements) => {
    measureScreenRef.current?.stopAngleMeasurement();
    const convertDistance = (feet: number) => (useMetric ? feet * 0.3048 : feet);
    if (measurements.rampHeight !== null) {
      setRampHeight(convertDistance(measurements.rampHeight).toFixed(2));
    }
    if (measurements.rampAngle !== null) {
      setRampAngle(String(measurements.rampAngle));
    }
    if (measurements.gapDistance !== null) {
      setGapDistance(convertDistance(measurements.gapDistance).toFixed(2));
    }
    if (measurements.landingHeight !== null) {
      setLandingHeight(convertDistance(measurements.landingHeight).toFixed(2));
    }
    setResult(null);
    setIsAnimating(false);
    setInputMethod('manual');
  };

  const completeMeasurements = (measurements: Measurements) => {
    applyMeasurements(measurements);
    void calculateSpeed(measurements);
  };

  const handleSave = async () => {
    if (!result) {
      Alert.alert('Error', 'Run a calculation before saving.');
      return;
    }

    if (!saveName.trim()) {
      Alert.alert('Error', 'Please enter a name for this calculation.');
      return;
    }

    setIsSaving(true);
    try {
      if (shareCalculation && !isBackendConfigured) {
        throw new Error('Share codes require the backend so other riders can look them up.');
      }

      const deviceId = await getDeviceId();
      const locationToSave =
        includeLocation && !currentLocation
          ? await loadCurrentLocation()
          : currentLocation;
      const payload = {
        device_id: deviceId,
        name: saveName,
        description: saveDescription,
        calculation: result,
        location: includeLocation ? locationToSave : null,
        share: shareCalculation,
      };

      let savedData: SavedCalculation;
      let savedLocallyWithoutShare = false;

      if (isBackendConfigured) {
        try {
          savedData = await fetchJsonWithBackend<SavedCalculation>(
            '/api/save-calculation',
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
              },
              body: JSON.stringify(payload),
            }
          );
        } catch {
          savedData = await saveCalculationLocally({
            ...payload,
            share: shareCalculation ? false : payload.share,
          });
          savedLocallyWithoutShare = shareCalculation;
        }
      } else {
        savedData = await saveCalculationLocally(payload);
      }

      setShowSaveModal(false);
      setSaveName('');
      setSaveDescription('');

      const shareCode = savedData.share_code;

      if (shareCalculation && shareCode) {
        Alert.alert(
          'Saved & Shared!',
          `Your calculation has been saved.\n\nShare Code: ${shareCode}`,
          [
            { text: 'Copy Code', onPress: () => handleShareCode(shareCode) },
            { text: 'OK' },
          ]
        );
      } else if (savedLocallyWithoutShare) {
        Alert.alert(
          'Saved Locally',
          'The calculation was saved on this device, but a share code could not be created because the backend was unavailable.'
        );
      } else {
        Alert.alert('Saved!', 'Your calculation has been saved successfully.');
      }
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to save calculation.');
    } finally {
      setIsSaving(false);
    }
  };

  const logSimulatedJump = async () => {
    if (!result) {
      Alert.alert('No simulation to log', 'Calculate a jump before adding it to your jump log.');
      return;
    }

    setIsLoggingSimulatedJump(true);
    try {
      const riderData = await getRiderProfileData();
      if (!riderData.activeProfileId) {
        Alert.alert('No active bike', 'Select or add a bike in your profile before logging a jump.');
        return;
      }

      const gapFeet =
        result.input_data.unit_system === 'metric'
          ? result.input_data.gap_distance * 3.28084
          : result.input_data.gap_distance;

      await recordRiderJump({
        profileId: riderData.activeProfileId,
        speedMph: result.required_speed_mph,
        gapFeet,
        jumpHeightFeet: result.max_height_feet,
        outcome: 'completed',
      });

      Alert.alert('Jump logged', 'Simulator values were added to the active bike as a completed jump.');
    } catch (error) {
      console.error('Error logging simulated jump:', error);
      Alert.alert(
        'Could not log jump',
        error instanceof Error ? error.message : 'Please try again.'
      );
    } finally {
      setIsLoggingSimulatedJump(false);
    }
  };

  const handleShareCode = async (code: string) => {
    try {
      await Share.share({
        message: `Check out my dirt bike jump calculation!\n\nShare Code: ${code}\n\nRequired Speed: ${useMetric ? result?.required_speed_kph : result?.required_speed_mph} ${useMetric ? 'km/h' : 'mph'}`,
      });
    } catch (error) {
      console.log('Error sharing:', error);
    }
  };

  const handleQuickShare = async () => {
    if (!result) return;

    try {
      await Share.share({
        message: `Dirt Bike Jump Calculator Results:\n\nRequired Speed: ${useMetric ? result.required_speed_kph : result.required_speed_mph} ${useMetric ? 'km/h' : 'mph'}\nSafe Speed (+15%): ${useMetric ? result.safety_speed_kph : result.safety_speed_mph} ${useMetric ? 'km/h' : 'mph'}`,
      });
    } catch (error) {
      console.log('Error sharing:', error);
    }
  };

  const replayAnimation = () => {
    setAnimationProgress(0);
    setIsAnimating(true);
  };

  const openSaveModal = async () => {
    setShowSaveModal(true);

    if (includeLocation && !currentLocation) {
      await loadCurrentLocation();
    }
  };

  const toggleIncludeLocation = async () => {
    const nextValue = !includeLocation;
    setIncludeLocation(nextValue);

    if (nextValue && !currentLocation) {
      await loadCurrentLocation();
    }
  };

  const toggleShareCalculation = () => {
    if (!isBackendConfigured) {
      Alert.alert(
        'Backend Required',
        'Share codes are only available when the backend is configured, because other riders need a shared lookup service.'
      );
      return;
    }

    setShareCalculation(!shareCalculation);
  };

  const openCallHelpModal = () => {
    setShowCallHelpModal(true);
  };

  const confirmCallForHelp = async () => {
    setShowCallHelpModal(false);
    await dial911();
  };

  /** Logs (best effort, never awaited) and opens the dialer with 911. */
  const dial911 = async () => {
    // Logging is strictly best-effort and silent: console.log only, never an Alert,
    // and never awaited before opening the dialer so emergency calling is never delayed.
    void (async () => {
      try {
        const emergencyDeviceId = await getEmergencyDeviceId();
        const location = currentLocation ?? (await loadCurrentLocation());
        await logCallForHelp(emergencyDeviceId, location);
      } catch (error) {
        console.log('Error logging call-for-help attempt:', error);
      }
    })();

    try {
      // This only opens the phone dialer pre-filled with 911 — the user must
      // still manually press "Call". The app never auto-dials.
      await Linking.openURL('tel:911');
    } catch {
      Alert.alert('Unable to Open Dialer', 'Please dial 911 manually from your phone.');
    }
  };

  const openAlertRidersModal = async () => {
    try {
      const emergencyDeviceId = await getEmergencyDeviceId();
      const settings = await getEmergencySettings(emergencyDeviceId);

      if (!settings.location_sharing_enabled) {
        Alert.alert(
          'Location Sharing Required',
          'Enable location sharing in Emergency Settings before alerting nearby riders. Your exact location is never broadcast — it is only used to privately check who is within 5 miles.'
        );
        return;
      }

      setShowAlertRidersModal(true);
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Unable to check emergency settings.');
    }
  };

  const confirmAlertNearbyRiders = async () => {
    setShowAlertRidersModal(false);

    const lastSentAt = await getLastNearbyAlertSentAt();
    const remainingCooldownMs = getRemainingAlertCooldownMs(lastSentAt);
    if (remainingCooldownMs > 0) {
      Alert.alert(
        'Please Wait',
        `To prevent spam, you can send another rider alert in ${Math.ceil(remainingCooldownMs / 1000)} seconds.`
      );
      return;
    }

    setIsSendingAlert(true);
    try {
      const emergencyDeviceId = await getEmergencyDeviceId();
      const location = currentLocation ?? (await loadCurrentLocation());

      if (!location) {
        throw new Error('Location is required to alert nearby riders. Please enable location access.');
      }

      if (isBackendConfigured) {
        await updateEmergencySettings(emergencyDeviceId, { location });
        const response = await sendNearbyRidersAlert(emergencyDeviceId, location);
        await setLastNearbyAlertSentAt(Date.now());
        const outcome = describeNearbyAlertResult(response);
        Alert.alert(outcome.title, outcome.message);
      } else {
        await setLastNearbyAlertSentAt(Date.now());
        Alert.alert(
          'Backend Unavailable',
          'Nearby riders could not be notified because the backend is not configured. Always call 911 directly for real emergencies.'
        );
      }
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to send alert. Please try again or call 911 directly.');
    } finally {
      setIsSendingAlert(false);
    }
  };

  const goToRide = () => {
    measureScreenRef.current?.stopAngleMeasurement();
    setScreen('ride');
  };

  const startScan = () => {
    stopPacing();
    setScreen('scan');
  };

  const distanceUnit = useMetric ? 'm' : 'ft';
  const weightUnit = useMetric ? 'kg' : 'lbs';
  const speedUnit = useMetric ? 'km/h' : 'mph';
  const resultDistanceUnit = result?.input_data.unit_system === 'metric' ? 'm' : 'ft';
  const resultWeightUnit = result?.input_data.unit_system === 'metric' ? 'kg' : 'lbs';
  const inputSteps = [
    {
      key: 'rampHeight',
      title: 'Ramp Height',
      label: `Ramp Height (${distanceUnit})`,
      value: rampHeight,
      onChangeText: setRampHeight,
      placeholder: useMetric ? 'e.g., 1.5' : 'e.g., 5',
      keyboardType: 'decimal-pad' as const,
      required: false,
      helperText: 'Optional. Leave blank if you do not know the ramp height.',
      icon: 'construct' as const,
    },
    {
      key: 'landingHeight',
      title: 'Landing Height',
      label: `Landing Height Difference (${distanceUnit})`,
      value: landingHeight,
      onChangeText: setLandingHeight,
      placeholder: 'e.g., -3',
      keyboardType: 'numbers-and-punctuation' as const,
      required: false,
      helperText: 'Optional. Slide left for a lower landing and right for a higher one.',
      icon: 'arrow-down' as const,
    },
    {
      key: 'gapDistance',
      title: 'Gap Distance',
      label: `Gap Distance (${distanceUnit})`,
      value: gapDistance,
      onChangeText: setGapDistance,
      placeholder: useMetric ? '0 - 30 m' : '0 - 100 ft',
      keyboardType: 'decimal-pad' as const,
      required: true,
      helperText: useMetric
        ? 'Converted to meters for this calculation.'
        : 'A value above 0 is required to calculate.',
      icon: 'resize' as const,
    },
    {
      key: 'rampAngle',
      title: 'Ramp Angle',
      label: 'Ramp Angle (degrees)',
      value: rampAngle,
      onChangeText: setRampAngle,
      placeholder: 'e.g., 30',
      keyboardType: 'decimal-pad' as const,
      required: true,
      helperText: 'Enter an angle greater than 0° and less than 90°.',
      icon: 'trending-up' as const,
    },
    {
      key: 'bikeWeight',
      title: 'Bike Weight',
      label: `Bike Weight (${weightUnit})`,
      value: bikeWeight,
      onChangeText: setBikeWeight,
      placeholder: useMetric ? 'e.g., 100' : 'e.g., 220',
      keyboardType: 'decimal-pad' as const,
      required: true,
      helperText: selectedMotorcycle
        ? `${selectedMotorcycle.year} ${selectedMotorcycle.brand} ${selectedMotorcycle.model} profile default. Editable for this calculation.`
        : 'Enter the weight of your dirt bike.',
      icon: 'bicycle' as const,
    },
    {
      key: 'riderWeight',
      title: 'Body Weight',
      label: `Body Weight (${weightUnit})`,
      value: riderWeight,
      onChangeText: setRiderWeight,
      placeholder: useMetric ? 'e.g., 75' : 'e.g., 165',
      keyboardType: 'decimal-pad' as const,
      required: true,
      helperText: 'Synced from Rider Profile. Editable for this calculation.',
      icon: 'person' as const,
    },
  ];
  const currentInputStep = inputSteps[inputStep];
  const isFinalInputStep = inputStep === inputSteps.length - 1;
  const currentSlider = (() => {
    switch (currentInputStep.key) {
      case 'rampHeight':
        return {
          accessibilityLabel: 'Ramp height',
          min: 0,
          max: useMetric ? 10 : 30,
          step: 0.1,
          value: Math.min(
            useMetric ? 10 : 30,
            Math.max(0, Number.parseFloat(rampHeight) || 0)
          ),
          formatValue: (value: number) => `${value.toFixed(1)} ${distanceUnit}`,
          onValueChange: (value: number) => setRampHeight(value.toFixed(1)),
        };
      case 'rampAngle':
        return {
          accessibilityLabel: 'Ramp angle',
          min: 1,
          max: 89,
          step: 1,
          value: Math.min(89, Math.max(1, Number.parseFloat(rampAngle) || 1)),
          formatValue: (value: number) => `${Math.round(value)}°`,
          onValueChange: (value: number) => setRampAngle(String(Math.round(value))),
        };
      case 'gapDistance':
        return {
          accessibilityLabel: `Gap distance in ${distanceUnit}`,
          min: 0,
          max: useMetric ? 30 : 100,
          step: 1,
          value: Math.min(
            useMetric ? 30 : 100,
            Math.max(0, Number.parseFloat(gapDistance) || 0)
          ),
          formatValue: (value: number) => `${Math.round(value)} ${distanceUnit}`,
          onValueChange: (value: number) => setGapDistance(String(Math.round(value))),
        };
      case 'landingHeight':
        return {
          accessibilityLabel: 'Landing height difference',
          min: useMetric ? -10 : -30,
          max: useMetric ? 10 : 30,
          step: 0.1,
          value: Math.min(
            useMetric ? 10 : 30,
            Math.max(useMetric ? -10 : -30, Number.parseFloat(landingHeight) || 0)
          ),
          formatValue: (value: number) =>
            `${value > 0 ? '+' : ''}${value.toFixed(1)} ${distanceUnit}`,
          onValueChange: (value: number) => setLandingHeight(value.toFixed(1)),
        };
      case 'bikeWeight':
        return {
          accessibilityLabel: 'Dirt bike weight',
          min: 0,
          max: useMetric ? 227 : 500,
          step: 1,
          value: Math.min(
            useMetric ? 227 : 500,
            Math.max(0, Number.parseFloat(bikeWeight) || 0)
          ),
          formatValue: (value: number) => `${Math.round(value)} ${weightUnit}`,
          onValueChange: (value: number) => setBikeWeight(String(Math.round(value))),
        };
      case 'riderWeight':
        return {
          accessibilityLabel: 'Rider weight',
          min: 0,
          max: useMetric ? 227 : 500,
          step: 1,
          value: Math.min(
            useMetric ? 227 : 500,
            Math.max(0, Number.parseFloat(riderWeight) || 0)
          ),
          formatValue: (value: number) => `${Math.round(value)} ${weightUnit}`,
          onValueChange: (value: number) => setRiderWeight(String(Math.round(value))),
        };
      default:
        return null;
    }
  })();
  const isSliderStep = currentSlider !== null;
  const advanceInputStep = () => {
    if (!currentInputStep) {
      return;
    }
    // Web preview: let Next always move forward so every page can be seen.
    if (PREVIEW_NEXT) {
      setFocusedField(null);
      setInputStep((step) => Math.min(step + 1, inputSteps.length - 1));
      return;
    }

    const value = currentSlider
      ? currentInputStep.value.trim() || String(currentSlider.value)
      : currentInputStep.value.trim();
    const number = Number(value);
    if (currentInputStep.required && !value) {
      Alert.alert('Missing Information', `${currentInputStep.label} is required.`);
      return;
    }
    if (value && !Number.isFinite(number)) {
      Alert.alert('Invalid Number', `Enter a valid number for ${currentInputStep.label}.`);
      return;
    }
    if (currentInputStep.key === 'rampAngle' && (number <= 0 || number >= 90)) {
      Alert.alert('Invalid Angle', 'Ramp angle must be between 0 and 90 degrees.');
      return;
    }
    if (currentInputStep.key === 'gapDistance' && number <= 0) {
      Alert.alert('Invalid Distance', 'Gap distance must be greater than 0.');
      return;
    }
    if (
      (currentInputStep.key === 'bikeWeight' || currentInputStep.key === 'riderWeight') &&
      number <= 0
    ) {
      Alert.alert('Invalid Weight', 'Bike weight and rider weight must be greater than 0.');
      return;
    }

    if (currentSlider && !currentInputStep.value.trim()) {
      currentInputStep.onChangeText(String(currentSlider.value));
    }
    setFocusedField(null);
    setInputStep((step) => Math.min(step + 1, inputSteps.length - 1));
  };

  // Trajectory visualization component
  const renderTrajectory = () => {
    if (!result || !result.trajectory_points || result.trajectory_points.length === 0) return null;

    const svgWidth = isWideLayout
      ? Math.max((windowWidth - 140) / 2, 220)
      : Math.max(windowWidth - 102, 220);
    const svgHeight = 228;
    const plotLeft = 46;
    const plotRight = 12;
    const plotTop = 14;
    const plotBottom = 50;

    const points = result.trajectory_points;
    const gapFeet =
      result.input_data.unit_system === 'metric'
        ? result.input_data.gap_distance * 3.28084
        : result.input_data.gap_distance;
    const landingHeightFeet =
      result.input_data.unit_system === 'metric'
        ? (result.input_data.landing_height || 0) * 3.28084
        : result.input_data.landing_height || 0;
    const rampHeightFeet =
      result.input_data.unit_system === 'metric'
        ? (result.input_data.ramp_height || 0) * 3.28084
        : result.input_data.ramp_height || 0;
    const rampAngleRad = (result.input_data.ramp_angle * Math.PI) / 180;
    const rampLength =
      rampHeightFeet > 0 && Math.tan(rampAngleRad) > 0
        ? rampHeightFeet / Math.tan(rampAngleRad)
        : gapFeet * 0.12;
    const visibleRampHeight = rampHeightFeet || rampLength * Math.tan(rampAngleRad);
    const landingX = rampLength + gapFeet;
    const landingRun = gapFeet * 0.12;
    const landingRampEndX = landingX + landingRun;
    const landingWorldY = visibleRampHeight + landingHeightFeet;
    const landingRampEndY = landingWorldY - landingRun * Math.tan(rampAngleRad);
    const sceneEndX = landingRampEndX + gapFeet * 0.04;
    const flightPoints = points.map((point) => ({
      x: rampLength + point.x,
      y: visibleRampHeight + point.y,
    }));
    const apexPoint = flightPoints.reduce((highest, point) => point.y > highest.y ? point : highest);
    const flightMaxY = apexPoint.y;
    const maxY = Math.max(flightMaxY, visibleRampHeight, landingWorldY);
    const minY = Math.min(...flightPoints.map((point) => point.y), 0, landingRampEndY);

    const scaleX = (svgWidth - plotLeft - plotRight) / sceneEndX;
    const scaleY = (svgHeight - plotTop - plotBottom) / Math.max(maxY - minY, 1);

    const transformX = (x: number) => plotLeft + x * scaleX;
    const transformY = (y: number) => svgHeight - plotBottom - (y - minY) * scaleY;
    const displayDistance = (feet: number) => feet * (useMetric ? 0.3048 : 1);
    const formatDistance = (feet: number) => {
      const value = displayDistance(feet);
      return value.toFixed(Math.abs(value) < 10 ? 1 : 0);
    };
    const createTrajectoryPath = (pathPoints: typeof flightPoints) => {
      return pathPoints
        .map((point, index) => `${index === 0 ? 'M' : 'L'} ${transformX(point.x)} ${transformY(point.y)}`)
        .join(' ');
    };
    const pathData = createTrajectoryPath(flightPoints);

    // Current bike position based on animation
    const progressIndex = animationProgress * (points.length - 1);
    const currentIndex = Math.floor(progressIndex);
    const nextIndex = Math.min(currentIndex + 1, points.length - 1);
    const segmentProgress = progressIndex - currentIndex;
    const segmentStart = flightPoints[currentIndex] || flightPoints[0];
    const segmentEnd = flightPoints[nextIndex] || segmentStart;
    const currentPoint = {
      x: segmentStart.x + (segmentEnd.x - segmentStart.x) * segmentProgress,
      y: segmentStart.y + (segmentEnd.y - segmentStart.y) * segmentProgress,
    };
    const orientationStart = flightPoints[Math.max(0, currentIndex - 1)] || segmentStart;
    const orientationEnd = flightPoints[Math.min(flightPoints.length - 1, currentIndex + 1)] || segmentEnd;
    const animatedPath = createTrajectoryPath(flightPoints
      .slice(0, currentIndex + 1)
      .concat(currentPoint));
    const simulatedTime = result.flight_time_seconds * animationProgress;
    const angleRadians = (result.input_data.ramp_angle * Math.PI) / 180;
    const horizontalVelocityFps = result.required_speed_fps * Math.cos(angleRadians);
    const verticalVelocityFps = result.required_speed_fps * Math.sin(angleRadians) - 32.174 * simulatedTime;
    const simulatedSpeedFps = Math.hypot(horizontalVelocityFps, verticalVelocityFps);
    const simulatedSpeed = useMetric ? simulatedSpeedFps * 1.09728 : simulatedSpeedFps * 0.681818;
    const tangentX = orientationEnd.x - orientationStart.x;
    const tangentY = orientationEnd.y - orientationStart.y;
    const tangentLength = Math.hypot(tangentX, tangentY) || 1;
    const vectorScale = (sceneEndX * 0.08) / tangentLength;
    const bikeAngleDegrees = Math.atan2(-tangentY * scaleY, tangentX * scaleX) * (180 / Math.PI);
    const velocityVectorEnd = {
      x: currentPoint.x + tangentX * vectorScale,
      y: currentPoint.y + tangentY * vectorScale,
    };

    return (
      <View style={styles.trajectoryContainer}>
        <View style={styles.trajectoryHeader}>
          <Text style={styles.trajectoryTitle}>
            <Ionicons name="analytics" size={18} color={RACING_THEME.accent} /> Flight Trajectory Simulator
          </Text>
          <TouchableOpacity onPress={replayAnimation} style={styles.replayButton}>
            <Ionicons name="refresh-circle" size={24} color={RACING_THEME.accent} />
            <Text style={styles.replayText}>Run again</Text>
          </TouchableOpacity>
        </View>

        <Svg width={svgWidth} height={svgHeight} style={styles.svg}>
          <SvgRect x="0" y="0" width={svgWidth} height={svgHeight} rx="10" fill="#15171B" />
          <Path
            d={`M ${transformX(0)} ${transformY(0)} L ${transformX(rampLength)} ${transformY(0)} L ${transformX(rampLength)} ${svgHeight - plotBottom} L ${transformX(0)} ${svgHeight - plotBottom} Z`}
            fill="#35171C"
            opacity={0.65}
          />
          <Path
            d={`M ${transformX(landingX)} ${transformY(landingWorldY)} L ${transformX(landingRampEndX)} ${transformY(landingRampEndY)} L ${transformX(landingRampEndX)} ${svgHeight - plotBottom} L ${transformX(landingX)} ${svgHeight - plotBottom} Z`}
            fill={RACING_THEME.surface}
            opacity={0.65}
          />
          {[0, 1, 2, 3, 4].map((tick) => {
            const fraction = tick / 4;
            const x = plotLeft + (svgWidth - plotLeft - plotRight) * fraction;
            const y = plotTop + (svgHeight - plotTop - plotBottom) * fraction;
            const elevation = minY + (maxY - minY) * (1 - fraction);
            const distance = sceneEndX * fraction;
            return (
              <G key={`axis-${tick}`}>
                <Line
                  x1={x}
                  y1={plotTop}
                  x2={x}
                  y2={svgHeight - plotBottom}
                  stroke={RACING_THEME.border}
                  strokeWidth="1"
                  opacity={tick === 0 ? 0.3 : 0.16}
                />
                <Line
                  x1={plotLeft}
                  y1={y}
                  x2={svgWidth - plotRight}
                  y2={y}
                  stroke={RACING_THEME.border}
                  strokeWidth="1"
                  opacity={tick === 0 ? 0.3 : 0.16}
                />
                <SvgText
                  x={x}
                  y={svgHeight - plotBottom + 12}
                  fill={RACING_THEME.textMuted}
                  fontSize="8"
                  textAnchor="middle"
                >
                  {formatDistance(distance)}
                </SvgText>
                <SvgText
                  x={plotLeft - 6}
                  y={y + 3}
                  fill={RACING_THEME.textMuted}
                  fontSize="8"
                  textAnchor="end"
                >
                  {formatDistance(elevation)}
                </SvgText>
              </G>
            );
          })}
          <SvgText
            x="12"
            y={(plotTop + svgHeight - plotBottom) / 2}
            fill={RACING_THEME.textMuted}
            fontSize="8"
            textAnchor="middle"
            transform={`rotate(-90 12 ${(plotTop + svgHeight - plotBottom) / 2})`}
          >
            ELEVATION ({distanceUnit})
          </SvgText>
          <SvgText
            x={(plotLeft + svgWidth - plotRight) / 2}
            y={svgHeight - 3}
            fill={RACING_THEME.textMuted}
            fontSize="8"
            textAnchor="middle"
          >
            DISTANCE ({distanceUnit})
          </SvgText>

          {/* Takeoff ramp */}
          <Polygon
            points={`${transformX(0)},${transformY(0)} ${transformX(rampLength)},${transformY(visibleRampHeight)} ${transformX(rampLength)},${transformY(0)}`}
            fill="#7B1723"
            opacity={0.28}
          />
          <Line
            x1={transformX(0)}
            y1={transformY(0)}
            x2={transformX(rampLength)}
            y2={transformY(visibleRampHeight)}
            stroke={RACING_THEME.accent}
            strokeWidth="4"
          />
          <Line
            x1={transformX(0) + 4}
            y1={transformY(0) - 7}
            x2={transformX(rampLength) - 3}
            y2={transformY(visibleRampHeight) + 2}
            stroke={RACING_THEME.accent}
            strokeWidth="1"
            opacity={0.7}
          />

          <Line
            x1={transformX(landingX)}
            y1={transformY(landingWorldY)}
            x2={transformX(landingRampEndX)}
            y2={transformY(landingRampEndY)}
            stroke="#BFC4CB"
            strokeWidth="4"
          />
          <SvgText
            x={transformX(rampLength)}
            y={Math.max(plotTop + 10, transformY(visibleRampHeight) - 7)}
            fill={RACING_THEME.accent}
            fontSize="8"
            fontWeight="700"
            textAnchor="middle"
          >
            TAKEOFF
          </SvgText>
          <SvgText
            x={transformX(landingX) + 2}
            y={Math.max(plotTop + 10, transformY(landingWorldY) - 7)}
            fill={RACING_THEME.textSecondary}
            fontSize="8"
            fontWeight="700"
            textAnchor="middle"
          >
            LANDING
          </SvgText>

          {/* Gap indicator */}
          <Line
            x1={transformX(rampLength)}
            y1={svgHeight - plotBottom + 17}
            x2={transformX(landingX)}
            y2={svgHeight - plotBottom + 17}
            stroke={RACING_THEME.textMuted}
            strokeWidth="1"
          />
          <Line
            x1={transformX(rampLength)}
            y1={svgHeight - plotBottom + 14}
            x2={transformX(rampLength)}
            y2={svgHeight - plotBottom + 20}
            stroke={RACING_THEME.textMuted}
            strokeWidth="1"
          />
          <Line
            x1={transformX(landingX)}
            y1={svgHeight - plotBottom + 14}
            x2={transformX(landingX)}
            y2={svgHeight - plotBottom + 20}
            stroke={RACING_THEME.textMuted}
            strokeWidth="1"
          />
          <SvgText
            x={(transformX(rampLength) + transformX(landingX)) / 2}
            y={svgHeight - plotBottom + 30}
            fill={RACING_THEME.text}
            fontSize="8"
            fontWeight="700"
            textAnchor="middle"
          >
            GAP {result.input_data.gap_distance} {distanceUnit}
          </SvgText>

          <Path
            d={pathData}
            stroke={RACING_THEME.textSecondary}
            strokeWidth="2.5"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          <Path
            d={animatedPath}
            stroke={RACING_THEME.accent}
            strokeWidth="3"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Line
            x1={transformX(apexPoint.x)}
            y1={transformY(apexPoint.y)}
            x2={transformX(apexPoint.x)}
            y2={transformY(visibleRampHeight)}
            stroke={RACING_THEME.accent}
            strokeWidth="1"
            strokeDasharray="3,4"
            opacity={0.8}
          />
          <Circle
            cx={transformX(apexPoint.x)}
            cy={transformY(apexPoint.y)}
            r="3.5"
            fill={RACING_THEME.accent}
          />
          <SvgText
            x={transformX(apexPoint.x) + 7}
            y={Math.max(plotTop + 9, transformY(apexPoint.y) - 6)}
            fill={RACING_THEME.text}
            fontSize="8"
            fontWeight="700"
          >
            APEX +{useMetric ? result.max_height_meters : result.max_height_feet} {distanceUnit}
          </SvgText>

          <Line
            x1={transformX(currentPoint.x)}
            y1={transformY(currentPoint.y)}
            x2={transformX(currentPoint.x)}
            y2={svgHeight - plotBottom}
            stroke={RACING_THEME.textMuted}
            strokeWidth="1"
            strokeDasharray="3,4"
            opacity={0.55}
          />
          {animationProgress < 1 && (
            <Line
              x1={transformX(currentPoint.x)}
              y1={transformY(currentPoint.y)}
              x2={transformX(velocityVectorEnd.x)}
              y2={transformY(velocityVectorEnd.y)}
              stroke={RACING_THEME.text}
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          )}
          <G
            transform={`translate(${transformX(currentPoint.x)} ${transformY(currentPoint.y)}) rotate(${bikeAngleDegrees})`}
          >
            <Circle cx="-11" cy="2" r="4.3" fill="#111316" stroke={RACING_THEME.accent} strokeWidth="1.7" />
            <Circle cx="11" cy="2" r="4.3" fill="#111316" stroke={RACING_THEME.accent} strokeWidth="1.7" />
            <Circle cx="-11" cy="2" r="1" fill={RACING_THEME.textMuted} />
            <Circle cx="11" cy="2" r="1" fill={RACING_THEME.textMuted} />
            <Path
              d="M -11 2 L -4 -4 L 4 2 L -11 2 M -4 -4 L 1 -5 L 11 2 M 4 2 L 7 -5 L 10 -7 M -5 -5 L -8 -7"
              fill="none"
              stroke={RACING_THEME.accent}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <Path
              d="M -2 -5 L 2 -6 L 5 -4 L 1 -2 Z"
              fill={RACING_THEME.primary}
              stroke={RACING_THEME.textSecondary}
              strokeWidth="0.7"
            />
            <Path
              d="M -4 -12 L -1 -7 L 4 -5 M -1 -7 L -7 -5 L -9 -7 M -1 -7 L 3 -2 L 7 1"
              fill="none"
              stroke={RACING_THEME.text}
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <Circle cx="-5" cy="-14" r="3.1" fill={RACING_THEME.primary} stroke={RACING_THEME.text} strokeWidth="0.8" />
            <Path d="M -8 -14 Q -6 -19 -1 -16 L -2 -13 Z" fill={RACING_THEME.primary} stroke={RACING_THEME.text} strokeWidth="0.7" />
          </G>
        </Svg>

        <View style={styles.simulationReadout}>
          <View style={styles.simulationIndicator} />
          <Text style={styles.simulationReadoutText}>
            {isAnimating ? 'IN FLIGHT' : animationProgress >= 1 ? 'LANDED' : 'READY'}
          </Text>
          <Text style={styles.simulationReadoutValue}>
            t {simulatedTime.toFixed(1)} s {' · '}v {simulatedSpeed.toFixed(1)} {speedUnit}
            {' · '}{Math.round(animationProgress * 100)}%
          </Text>
        </View>

        <View style={styles.legendContainer}>
          <View style={styles.legendItem}>
            <View style={[styles.legendColor, { backgroundColor: RACING_THEME.primary }]} />
            <Text style={styles.legendText}>Ramp</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendColor, { backgroundColor: '#BFC4CB' }]} />
            <Text style={styles.legendText}>Landing</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendColor, { backgroundColor: RACING_THEME.accent }]} />
            <Text style={styles.legendText}>Path</Text>
          </View>
        </View>
        <Text style={styles.simulationDisclaimer}>
          {result.input_data.ramp_height > 0
            ? 'Idealized 2D ballistic model; landing-ramp shape is illustrative because its angle is not an input. Wind, terrain, suspension, and rider control are not modeled; this is not a safety guarantee.'
            : 'Takeoff and landing profiles are illustrative because ramp height and landing-ramp angle were not provided. Wind, terrain, suspension, and rider control are not modeled; this is not a safety guarantee.'}
        </Text>
        <TouchableOpacity
          style={[styles.logSimulatedJumpButton, isLoggingSimulatedJump && styles.logSimulatedJumpDisabled]}
          onPress={() => void logSimulatedJump()}
          disabled={isLoggingSimulatedJump}
          accessibilityRole="button"
          accessibilityLabel="Save jump"
        >
          {isLoggingSimulatedJump ? (
            <ActivityIndicator color={RACING_THEME.text} />
          ) : (
            <>
              <Ionicons name="add-circle" size={20} color={RACING_THEME.text} />
              <Text style={styles.logSimulatedJumpButtonText}>Save jump</Text>
            </>
          )}
        </TouchableOpacity>
        <Text style={styles.logSimulatedJumpHint}>Saved as completed using predicted values.</Text>
      </View>
    );
  };

  // Full calculation details (trajectory, parameters, metrics) behind the ballpark result.
  const detailsModal = (
    <Modal
      visible={showResultsPage && result !== null}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={() => {
      setShowResultsPage(false);
    }}
    >
      <SafeAreaView style={styles.resultsPage}>
        <View
          style={[
            styles.resultsPageHeader,
            isCompactPhone && styles.compactResultsPageHeader,
          ]}
        >
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Back to ballpark speed"
            onPress={() => {
      setShowResultsPage(false);
    }}
            style={styles.resultsBackButton}
          >
            <Ionicons name="arrow-back" size={22} color={RACING_THEME.text} />
          </TouchableOpacity>
          <Image
            source={require('../../assets/images/wreckless-racing-logo.jpeg')}
            style={[
              styles.resultsPageLogo,
              isCompactPhone && styles.compactResultsPageLogo,
            ]}
            resizeMode="contain"
            accessible
            accessibilityLabel="Wreck-Less Results logo"
          />
          <View style={styles.resultsBackButtonPlaceholder} />
        </View>
        <ScrollView
          style={styles.resultsPageScroll}
          contentContainerStyle={styles.resultsPageContent}
          showsVerticalScrollIndicator={false}
        >
          {result && (
      <View style={styles.resultsContainer}>
        <View style={styles.resultsHeader}>
          <Text style={styles.resultsTitle}>
            <Ionicons name="checkmark-circle" size={22} color={RACING_THEME.accent} /> Results
          </Text>
          <View style={styles.resultActions}>
            <TouchableOpacity onPress={handleQuickShare} style={styles.actionButton}>
              <Ionicons name="share-social" size={20} color={RACING_THEME.text} />
            </TouchableOpacity>
            <TouchableOpacity onPress={openSaveModal} style={styles.actionButton}>
              <Ionicons name="bookmark" size={20} color={RACING_THEME.accent} />
            </TouchableOpacity>
          </View>
        </View>

        <View style={[styles.resultsDashboard, isWideLayout && styles.resultsDashboardWide]}>
          <View style={styles.resultsSpeedColumn}>
            <View style={[styles.resultsSpeedRow, isWideLayout && styles.resultsSpeedRowWide]}>
              <View style={styles.resultsSpeedCard}>
                <Text style={styles.resultsSpeedLabel}>Required Speed</Text>
                <Text style={styles.resultsSpeedValue}>
                  {useMetric ? result.required_speed_kph : result.required_speed_mph} {speedUnit}
                </Text>
              </View>
              <View style={[styles.resultsSpeedCard, styles.resultsRecommendedCard]}>
                <Text style={styles.resultsSpeedLabel}>Recommended Speed</Text>
                <Text style={styles.resultsSpeedValue}>
                  {useMetric ? result.safety_speed_kph : result.safety_speed_mph} {speedUnit}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.resultsDetailsColumn}>
            {/* Trajectory Visualization */}
            {renderTrajectory()}
            <View style={styles.parametersPanel}>
              <Text style={styles.parametersHeading}>Parameters Breakdown</Text>
              <View style={styles.parametersGrid}>
                <View style={styles.parameterItem}>
                  <Text style={styles.parameterLabel}>Gap</Text>
                  <Text style={styles.parameterValue}>
                    {Number(result.input_data.gap_distance).toFixed(1)} {resultDistanceUnit}
                  </Text>
                </View>
                <View style={styles.parameterItem}>
                  <Text style={styles.parameterLabel}>Landing Height</Text>
                  <Text style={styles.parameterValue}>
                    {Number(result.input_data.landing_height || 0).toFixed(1)} {resultDistanceUnit}
                  </Text>
                </View>
                <View style={styles.parameterItem}>
                  <Text style={styles.parameterLabel}>Ramp Height</Text>
                  <Text style={styles.parameterValue}>
                    {Number(result.input_data.ramp_height || 0).toFixed(1)} {resultDistanceUnit}
                  </Text>
                </View>
                <View style={styles.parameterItem}>
                  <Text style={styles.parameterLabel}>Body Weight</Text>
                  <Text style={styles.parameterValue}>
                    {Number(result.input_data.rider_weight).toFixed(0)} {resultWeightUnit}
                  </Text>
                </View>
                <View style={styles.parameterItem}>
                  <Text style={styles.parameterLabel}>Ramp Angle</Text>
                  <Text style={styles.parameterValue}>{result.input_data.ramp_angle}°</Text>
                </View>
                <View style={styles.parameterItem}>
                  <Text style={styles.parameterLabel}>Bike Weight</Text>
                  <Text style={styles.parameterValue}>
                    {Number(result.input_data.bike_weight).toFixed(0)} {resultWeightUnit}
                  </Text>
                </View>
              </View>
            </View>
          </View>
        </View>

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityState={{ expanded: showBreakdown }}
          onPress={() => setShowBreakdown((visible) => !visible)}
          style={styles.breakdownButton}
        >
          <Ionicons name={showBreakdown ? 'chevron-up' : 'analytics'} size={20} color={RACING_THEME.text} />
          <Text style={styles.breakdownButtonText}>
            {showBreakdown ? 'Hide Flight Metrics' : 'Additional Flight Metrics'}
          </Text>
        </TouchableOpacity>

        {showBreakdown && (
          <View style={styles.statsGrid}>
            <View style={styles.statCard}>
              <Ionicons name="arrow-up" size={20} color={RACING_THEME.accent} />
              <Text style={styles.statValue}>
                {useMetric ? result.max_height_meters : result.max_height_feet}
                {useMetric ? 'm' : 'ft'}
              </Text>
              <Text style={styles.statLabel}>Max Height</Text>
            </View>
            <View style={styles.statCard}>
              <Ionicons name="arrow-down" size={20} color={RACING_THEME.text} />
              <Text style={styles.statValue}>
                {useMetric ? result.landing_velocity_kph : result.landing_velocity_mph}
                {speedUnit}
              </Text>
              <Text style={styles.statLabel}>Landing Speed</Text>
            </View>
            <View style={styles.statCard}>
              <Ionicons name="fitness" size={20} color={RACING_THEME.accent} />
              <Text style={styles.statValue}>
                {useMetric ? result.total_weight_kg : result.total_weight_lbs}
                {weightUnit}
              </Text>
              <Text style={styles.statLabel}>Total Weight</Text>
            </View>
            <View style={styles.statCard}>
              <Ionicons name="time" size={20} color={RACING_THEME.text} />
              <Text style={styles.statValue}>{result.flight_time_seconds}s</Text>
              <Text style={styles.statLabel}>Flight Time</Text>
            </View>
          </View>
        )}

        {result.warnings && result.warnings.length > 0 && (
          <View style={styles.safetyNotice} accessibilityRole="alert">
            <Ionicons name="warning" size={16} color={RACING_THEME.accent} />
            <View style={styles.safetyNoticeCopy}>
              <Text style={styles.safetyNoticeTitle}>Safety notes</Text>
              <Text style={styles.safetyNoticeText}>
                {result.warnings.join(' • ')}
              </Text>
            </View>
          </View>
        )}

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Back to ballpark speed"
          onPress={() => {
      setShowResultsPage(false);
    }}
          style={styles.resultsBackCta}
        >
          <Text style={styles.resultsBackCtaText}>Back to Ballpark</Text>
        </TouchableOpacity>

      </View>
          )}
        </ScrollView>
        <View style={styles.emergencyFooter}>
          <View style={styles.emergencyActionsRow}>
            <TouchableOpacity
              style={styles.callHelpButton}
              onPress={openCallHelpModal}
              accessibilityRole="button"
              accessibilityLabel="Call for Help. Opens your phone dialer pre-filled with 911."
            >
              <Ionicons name="alert-circle" size={24} color={RACING_THEME.text} />
              <Text style={styles.callHelpButtonText}>Call for Help</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.alertRidersButton}
              onPress={openAlertRidersModal}
              disabled={isSendingAlert}
              accessibilityRole="button"
              accessibilityLabel="Alert Nearby Riders. Notifies opted-in riders within 5 miles that help may be needed."
            >
              {isSendingAlert ? (
                <ActivityIndicator color={RACING_THEME.text} />
              ) : (
                <>
                  <Ionicons name="heart" size={24} color={RACING_THEME.text} />
                  <Text style={styles.alertRidersButtonText}>Alert Nearby Riders</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );

  return (
    <SafeAreaView style={[styles.container, screen !== 'legacy' && { backgroundColor: isPacingActive && screen === 'result' ? V2.black : V2.bg }]}>
      <StatusBar style="light" />
      <View pointerEvents="none" style={[styles.logoWatermarkContainer, screen !== 'legacy' && { display: 'none' }]}>
        <Image
          source={require('../../assets/images/wreckless-racing-logo.jpeg')}
          style={[
            styles.logoWatermark,
            inputMethod === 'manual' && styles.logoWatermarkProminent,
          ]}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
        />
      </View>
      {screen === 'ride' || (screen === 'result' && !result) ? (
        <RideHome
          onScan={startScan}
          onOpenScan={openRecentScan}
          onHelp={startBeginnerGuide}
          onEnterManually={() => {
            stopPacing();
            setInputMethod('manual');
            setInputStep(0);
            setScreen('legacy');
          }}
          gpsState={gps.state}
          gpsAccuracyM={gps.accuracyM}
          onEnableGps={() => void gps.enable()}
          metric={useMetric}
        />
      ) : null}
      {screen === 'scan' && (
        <ScanFlow
          metric={useMetric}
          bikeWeight={bikeWeight}
          riderWeight={riderWeight}
          previewNext={PREVIEW_NEXT}
          isCalculating={isLoading}
          onCancel={goToRide}
          onComplete={(scan) => void runScan(scan)}
          onUsePhotoMeasure={() => {
            setInputMethod('measure');
            setInputStep(0);
            setScreen('legacy');
          }}
        />
      )}
      {screen === 'result' && result ? (
        isPacingActive ? (
          <PocketMode
            cue={pacingStatus}
            currentSpeed={pacingSpeed}
            requiredSpeed={useMetric ? result.required_speed_kph : result.required_speed_mph}
            recommendedSpeed={useMetric ? result.safety_speed_kph : result.safety_speed_mph}
            unit={speedUnit}
            onStop={stopPacing}
          />
        ) : (
          <RideResult
            name={currentScan?.name ?? nameForJump(result)}
            scannedAt={currentScan?.createdAt ?? (Date.parse(result.timestamp) || 0)}
            result={result}
            confidence={
              currentScan?.confidence ??
              assessScan(result.input_data, { takeoff: 'manual', lip: 'manual', landing: 'manual' }, null)
            }
            riderLine={selectedMotorcycle ? `${selectedMotorcycle.brand} ${selectedMotorcycle.model}` : 'Your bike'}
            riderSub={`${Math.round(result.input_data.rider_weight)} ${resultWeightUnit} rider · ${Math.round(result.input_data.bike_weight)} ${resultWeightUnit} bike`}
            isStartingPocket={isStartingPocket}
            pocketStatus={pacingStatus}
            onStartPocket={() => void startPacing()}
            onEditRider={openRiderEdit}
            onDetails={() => {
              setAnimationProgress(0);
              setIsAnimating(true);
              setShowResultsPage(true);
            }}
            onSave={() => void openSaveModal()}
            onRescan={startScan}
            onBack={() => {
              stopPacing();
              setScreen('ride');
            }}
          />
        )
      ) : null}
      {screen === 'legacy' && (
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.keyboardView}
      >
        <View
          accessibilityRole="header"
          accessibilityLabel="WreckLess Jump Calculator"
          style={[
            styles.sloganHeader,
            isCompactPhone && styles.compactSloganHeader,
          ]}
        >
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Back to Ride"
            onPress={goToRide}
            style={styles.instructionsButton}
          >
            <Ionicons name="arrow-back" size={24} color={RACING_THEME.text} />
          </TouchableOpacity>
          {/* No logo/title here so Back, Need help? and SOS all fit; the tabs below name the mode. */}
          <View style={styles.sloganCopy} />
          <View style={styles.headerActions}>
            <AccessibilityModeButton />
            <NeedHelpButton onPress={startBeginnerGuide} />
            <SOSButton />
          </View>
        </View>
        <View
          style={[
            styles.controlsRow,
            isWideLayout && styles.wideControlsRow,
            isCompactPhone && styles.compactControlsRow,
          ]}
        >
          <View style={styles.inputMethodTabs}>
            <TouchableOpacity
              accessibilityRole="tab"
              accessibilityState={{ selected: inputMethod === 'manual' }}
              onPress={() => {
                measureScreenRef.current?.stopAngleMeasurement();
                setInputMethod('manual');
                setInputStep(0);
              }}
              style={[styles.inputMethodTab, inputMethod === 'manual' && styles.inputMethodTabActive]}
            >
              <Text
                style={[
                  styles.inputMethodTitle,
                  isCompactPhone && styles.compactInputMethodTitle,
                  inputMethod === 'manual' && styles.inputMethodTextActive,
                ]}
              >
                Enter Manually
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="tab"
              accessibilityState={{ selected: inputMethod === 'measure' }}
              onPress={() => setInputMethod('measure')}
              style={[styles.inputMethodTab, inputMethod === 'measure' && styles.inputMethodTabActive]}
            >
              <Text
                style={[
                  styles.inputMethodTitle,
                  isCompactPhone && styles.compactInputMethodTitle,
                  inputMethod === 'measure' && styles.inputMethodTextActive,
                ]}
              >
                Measure
              </Text>
            </TouchableOpacity>
          </View>
          <View style={styles.toggleContainer}>
              <Text style={[styles.unitLabel, isCompactPhone && styles.compactUnitLabel]}>Units</Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Use feet"
              accessibilityState={{ selected: !useMetric }}
              style={[styles.toggleButton, !useMetric && styles.toggleActive]}
              onPress={() => void updateUnitPreference(false)}
            >
              <Text
                style={[
                  styles.toggleText,
                  isCompactPhone && styles.compactToggleText,
                  !useMetric && styles.toggleTextActive,
                ]}
              >
                Feet
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Use meters"
              accessibilityState={{ selected: useMetric }}
              style={[styles.toggleButton, useMetric && styles.toggleActive]}
              onPress={() => void updateUnitPreference(true)}
            >
              <Text
                style={[
                  styles.toggleText,
                  isCompactPhone && styles.compactToggleText,
                  useMetric && styles.toggleTextActive,
                ]}
              >
                Meters
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        <View
          style={[
            styles.inputMethodContent,
            isWideLayout && styles.wideInputMethodContent,
            { display: inputMethod === 'manual' ? 'flex' : 'none' },
          ]}
        >
        <ScrollView
          style={[styles.scrollView, isWideLayout && styles.wideScrollView]}
          contentContainerStyle={[
            styles.scrollContent,
            isWideLayout && styles.wideScrollContent,
            isCompactPhone && styles.compactScrollContent,
            styles.manualWizardScrollContent,
            styles.manualWizardScrollTransparent,
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.inputWizard, isCompactPhone && styles.compactInputWizard]}>
              <View style={styles.manualWizardHeading}>
                <View style={styles.manualWizardProgressTrack}>
                  <View
                    accessibilityRole="progressbar"
                    accessibilityValue={{ min: 1, max: inputSteps.length, now: inputStep + 1 }}
                    style={[
                      styles.manualWizardProgressFill,
                      { width: `${((inputStep + 1) / inputSteps.length) * 100}%` },
                    ]}
                  />
                </View>
              </View>

              <View style={styles.inputWizardProgress}>
                {inputSteps.map((step, index) => (
                  <View
                    key={step.key}
                    style={[
                      styles.manualWizardStepMark,
                      index <= inputStep && styles.manualWizardStepMarkActive,
                    ]}
                  />
                ))}
              </View>

              <View
                style={[
                  styles.inputWizardCard,
                  isSliderStep && styles.inputSliderCard,
                  styles.inputWizardCardTransparent,
                  isCompactPhone && styles.compactInputWizardCard,
                  isCompactPhone && isSliderStep && styles.compactInputSliderCard,
                ]}
              >
                <View style={[styles.manualWizardIcon, isCompactPhone && styles.compactManualWizardIcon]}>
                  <Ionicons name={currentInputStep.icon} size={26} color={RACING_THEME.text} />
                </View>
                <Text style={[styles.inputWizardTitle, isCompactPhone && styles.compactInputWizardTitle]}>
                  {currentInputStep.title}
                </Text>
                <Text
                  style={[
                    styles.inputWizardDescription,
                    isCompactPhone && styles.compactInputWizardDescription,
                  ]}
                >
                  {currentInputStep.required ? 'Required for your calculation' : 'Optional measurement'}
                </Text>
                <Text style={[styles.inputWizardLabel, isCompactPhone && styles.compactInputWizardLabel]}>
                  {currentInputStep.label}
                  {currentInputStep.required && <Text style={styles.required}> *</Text>}
                </Text>
                {currentSlider ? (
                  <View style={styles.inputSliderContainer}>
                    <Text style={[styles.inputSliderValue, isCompactPhone && styles.compactInputSliderValue]}>
                      {currentSlider.formatValue(currentSlider.value)}
                    </Text>
                    <View style={styles.inputSliderControlRow}>
                      <View style={styles.inputSliderTrackContainer}>
                        <Slider
                          accessibilityLabel={currentSlider.accessibilityLabel}
                          accessibilityValue={{
                            min: currentSlider.min,
                            max: currentSlider.max,
                            now: currentSlider.value,
                          }}
                          maximumTrackTintColor={RACING_THEME.border}
                          maximumValue={currentSlider.max}
                          minimumTrackTintColor={RACING_THEME.primary}
                          minimumValue={currentSlider.min}
                          onValueChange={currentSlider.onValueChange}
                          step={currentSlider.step}
                          style={[styles.inputSlider, isCompactPhone && styles.compactInputSlider]}
                          testID={`${currentInputStep.key}-slider`}
                          thumbSize={28}
                          thumbTintColor={RACING_THEME.primary}
                          value={currentSlider.value}
                        />
                        <View style={styles.inputSliderRange}>
                          <Text style={styles.inputSliderRangeText}>
                            {currentSlider.formatValue(currentSlider.min)}
                          </Text>
                          <Text style={styles.inputSliderRangeText}>
                            {currentSlider.formatValue(currentSlider.max)}
                          </Text>
                        </View>
                      </View>
                    </View>
                  </View>
                ) : (
                  <TextInput
                    key={currentInputStep.key}
                    accessibilityLabel={currentInputStep.label}
                    style={[
                      styles.inputWizardInput,
                      focusedField === currentInputStep.key && styles.inputFocused,
                      isCompactPhone && styles.compactInputWizardInput,
                    ]}
                    value={currentInputStep.value}
                    onChangeText={currentInputStep.onChangeText}
                    onFocus={() => setFocusedField(currentInputStep.key)}
                    onBlur={() => setFocusedField(null)}
                    placeholder={currentInputStep.placeholder}
                    placeholderTextColor={RACING_THEME.textMuted}
                    keyboardType={currentInputStep.keyboardType}
                    returnKeyType="done"
                    autoFocus
                  />
                )}
                {!!currentInputStep.helperText && (
                  <Text style={[styles.inputWizardHelper, isCompactPhone && styles.compactInputWizardHelper]}>
                    {currentInputStep.helperText}
                  </Text>
                )}
              </View>

          </View>
        </ScrollView>

        <View
          pointerEvents={isCompactPhone ? 'box-none' : 'auto'}
          style={[styles.inputWizardFooter, isCompactPhone && styles.compactInputWizardFooter]}
        >
          <View style={styles.inputWizardSecondaryActions}>
            {inputStep > 0 ? (
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => {
                  setFocusedField(null);
                  setInputStep((step) => Math.max(step - 1, 0));
                }}
                style={styles.inputWizardBackButton}
              >
                <Ionicons name="arrow-back" size={18} color={RACING_THEME.textSecondary} />
                <Text style={styles.inputWizardBackText}>Back</Text>
              </TouchableOpacity>
            ) : (
              <View />
            )}
            <TouchableOpacity
              accessibilityRole="button"
              onPress={clearForm}
              style={styles.inputWizardResetButton}
            >
              <Ionicons name="refresh" size={16} color={RACING_THEME.accent} />
              <Text style={styles.inputWizardResetText}>Reset Fields</Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={
              isFinalInputStep ? 'Calculate jump and show results' : 'Next input'
            }
            onPress={isFinalInputStep ? () => void calculateSpeed() : advanceInputStep}
            disabled={isLoading}
            style={[styles.inputWizardNextButton, isCompactPhone && styles.compactInputWizardNextButton]}
          >
            {isLoading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <>
                <Text
                  style={[
                    styles.inputWizardNextText,
                    styles.compactInputWizardNextText,
                  ]}
                >
                  {isFinalInputStep ? 'Calculate' : 'Next'}
                </Text>
                <Ionicons
                  name={isFinalInputStep ? 'calculator' : 'arrow-forward'}
                  size={20}
                  color="#FFFFFF"
                />
              </>
            )}
          </TouchableOpacity>
        </View>

        </View>

        {inputMethod === 'measure' && (
          <View style={styles.measureContent}>
            <Suspense fallback={<ActivityIndicator color={RACING_THEME.primary} />}>
              <MeasureScreen
                ref={measureScreenRef}
                onUseMeasurements={applyMeasurements}
                onCompleteMeasurements={completeMeasurements}
                showAccessibilityToggle={false}
              />
            </Suspense>
          </View>
        )}
        {inputMethod === 'manual' && (
          <View style={styles.disclaimerFooter}>
            <Ionicons name="information-circle" size={16} color={RACING_THEME.accent} />
            <Text style={styles.disclaimerText}>
              Physics estimates assume ideal conditions. Wind, terrain, setup, and rider technique affect real jumps. Always ride within your limits.
            </Text>
          </View>
        )}
      </KeyboardAvoidingView>
      )}

      {detailsModal}

      <Modal
        visible={showRiderEdit}
        animationType="fade"
        transparent
        onRequestClose={() => setShowRiderEdit(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={v2Styles.sheet}>
            <Text style={v2Styles.sheetTitle}>Rider & bike</Text>
            <Text style={v2Styles.sheetLabel}>Bike weight ({resultWeightUnit})</Text>
            <TextInput
              accessibilityLabel="Bike weight"
              value={riderEditBike}
              onChangeText={setRiderEditBike}
              keyboardType="decimal-pad"
              style={v2Styles.sheetInput}
            />
            <Text style={v2Styles.sheetLabel}>You with gear ({resultWeightUnit})</Text>
            <TextInput
              accessibilityLabel="Body weight with gear"
              value={riderEditRider}
              onChangeText={setRiderEditRider}
              keyboardType="decimal-pad"
              style={v2Styles.sheetInput}
            />
            <TouchableOpacity accessibilityRole="button" onPress={() => void saveRiderEdit()} style={[v2Styles.sheetPrimary, { backgroundColor: accentTheme.accent }]}>
              <Text style={[v2Styles.sheetPrimaryText, { color: accentTheme.onAccent }]}>RECALCULATE</Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => {
                setShowRiderEdit(false);
                router.navigate('/profile');
              }}
              style={v2Styles.sheetLink}
            >
              <Text style={v2Styles.sheetLinkText}>Change bike in Rider & bike</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" onPress={() => setShowRiderEdit(false)} style={v2Styles.sheetLink}>
              <Text style={v2Styles.sheetLinkText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Save Modal */}
      <Modal
        visible={showSaveModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowSaveModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Save Calculation</Text>
              <TouchableOpacity onPress={() => setShowSaveModal(false)}>
                <Ionicons name="close" size={24} color={RACING_THEME.text} />
              </TouchableOpacity>
            </View>

            <View style={styles.modalBody}>
              <View style={styles.inputGroup}>
                <Text style={styles.label}>Name <Text style={styles.required}>*</Text></Text>
                <TextInput
                  style={styles.input}
                  value={saveName}
                  onChangeText={setSaveName}
                  placeholder="e.g., Backyard Gap Jump"
                  placeholderTextColor={RACING_THEME.textMuted}
                />
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.label}>Description <Text style={styles.optional}>(optional)</Text></Text>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  value={saveDescription}
                  onChangeText={setSaveDescription}
                  placeholder="Add notes about this jump..."
                  placeholderTextColor={RACING_THEME.textMuted}
                  multiline
                  numberOfLines={3}
                />
              </View>

              <TouchableOpacity
                style={styles.optionRow}
                onPress={toggleIncludeLocation}
              >
                <Ionicons
                  name={includeLocation ? 'checkbox' : 'square-outline'}
                  size={24}
                  color={RACING_THEME.primary}
                />
                <View style={styles.optionContent}>
                  <Text style={styles.optionTitle}>Include Location</Text>
                  <Text style={styles.optionSubtitle}>
                    {currentLocation ? currentLocation.address || 'Location available' : 'Location not available'}
                  </Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.optionRow}
                onPress={toggleShareCalculation}
              >
                <Ionicons
                  name={shareCalculation ? 'checkbox' : 'square-outline'}
                  size={24}
                  color={RACING_THEME.primary}
                />
                <View style={styles.optionContent}>
                  <Text style={styles.optionTitle}>Share with Others</Text>
                  <Text style={styles.optionSubtitle}>
                    {isBackendConfigured ? 'Generate a share code' : 'Requires backend connection'}
                  </Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.saveButton, isSaving && styles.saveButtonDisabled]}
                onPress={handleSave}
                disabled={isSaving}
              >
                {isSaving ? (
                  <ActivityIndicator color={RACING_THEME.text} />
                ) : (
                  <>
                    <Ionicons name="bookmark" size={20} color={RACING_THEME.text} />
                    <Text style={styles.saveButtonText}>Save Calculation</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Call for Help Confirmation Modal */}
      <Modal
        visible={showCallHelpModal}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setShowCallHelpModal(false)}
      >
        <View style={styles.confirmModalOverlay}>
          <View style={styles.confirmModalContent}>
            <Ionicons name="alert-circle" size={40} color={RACING_THEME.danger} style={styles.confirmModalIcon} />
            <Text style={styles.confirmModalTitle}>Are you injured?</Text>
            <Text style={styles.confirmModalBody}>
              You will be calling emergency services directly. This opens your phone&apos;s dialer
              pre-filled with 911 — you must press Call to connect.
            </Text>

            <View style={styles.confirmModalActions}>
              <TouchableOpacity
                style={styles.confirmModalCancelButton}
                onPress={() => setShowCallHelpModal(false)}
              >
                <Text style={styles.confirmModalCancelText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.confirmModalCallButton}
                onPress={confirmCallForHelp}
              >
                <Ionicons name="call" size={18} color={RACING_THEME.text} />
                <Text style={styles.confirmModalCallText}>Call 911</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Alert Nearby Riders Confirmation Modal */}
      <Modal
        visible={showAlertRidersModal}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setShowAlertRidersModal(false)}
      >
        <View style={styles.confirmModalOverlay}>
          <View style={styles.confirmModalContent}>
            <Ionicons name="heart" size={40} color={RACING_THEME.positive} style={styles.confirmModalIcon} />
            <Text style={styles.confirmModalTitle}>Alert nearby riders?</Text>
            <Text style={styles.confirmModalBody}>
              Other riders within 5 miles will be notified that help may be needed.
            </Text>
            <Text style={styles.confirmModalDisclaimer}>
              This is an unverified report. Always call 911 for emergencies.
            </Text>

            <View style={styles.confirmModalActions}>
              <TouchableOpacity
                style={styles.confirmModalCancelButton}
                onPress={() => setShowAlertRidersModal(false)}
              >
                <Text style={styles.confirmModalCancelText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.confirmModalAlertButton}
                onPress={confirmAlertNearbyRiders}
              >
                <Ionicons name="send" size={18} color={RACING_THEME.text} />
                <Text style={styles.confirmModalAlertText}>Send Alert</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: RACING_THEME.background,
  },
  keyboardView: {
    flex: 1,
  },
  sloganHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 96,
    paddingVertical: 4,
    paddingHorizontal: 10,
    backgroundColor: 'transparent',
  },
  compactSloganHeader: {
    minHeight: 62,
    paddingVertical: 0,
    paddingHorizontal: 8,
  },
  compactTextHeader: {
    minHeight: 34,
    paddingVertical: 0,
    paddingHorizontal: 8,
  },
  sloganCopy: {
    flex: 1,
    alignItems: 'center',
  },
  pageTitle: {
    flex: 1,
    color: RACING_THEME.text,
    fontFamily: 'TekoBold',
    fontSize: 17,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  headerLogo: {
    width: 190,
    height: 108,
  },
  compactHeaderLogo: {
    width: 126,
    height: 72,
  },
  instructionsButton: {
    width: 36,
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
    shadowColor: RACING_THEME.primary,
    shadowOpacity: 0.55,
    shadowRadius: 8,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  sloganFirstLine: {
    color: RACING_THEME.text,
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'left',
  },
  brandName: {
    color: RACING_THEME.accent,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginHorizontal: 10,
    marginTop: 6,
    marginBottom: 8,
  },
  compactControlsRow: {
    marginHorizontal: 8,
    marginTop: 2,
    marginBottom: 4,
  },
  wideControlsRow: {
    marginTop: 6,
    marginBottom: 4,
  },
  inputMethodTabs: {
    flex: 1,
    flexDirection: 'row',
    gap: 10,
    minHeight: 46,
    alignItems: 'center',
    backgroundColor: 'transparent',
  },
  inputMethodTab: {
    flex: 1,
    minHeight: 38,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
    backgroundColor: 'transparent',
  },
  inputMethodTabActive: {
    backgroundColor: 'transparent',
  },
  inputMethodTitle: {
    color: RACING_THEME.textSecondary,
    fontFamily: 'TekoBold',
    fontSize: 18,
    fontStyle: 'italic',
    letterSpacing: 0.7,
    textAlign: 'center',
  },
  compactInputMethodTitle: {
    fontSize: 16,
  },
  inputMethodTextActive: {
    color: RACING_THEME.accent,
  },
  inputMethodContent: {
    flex: 1,
  },
  wideInputMethodContent: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 10,
  },
  measureContent: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 24,
  },
  compactScrollContent: {
    paddingHorizontal: 12,
    paddingTop: 2,
    paddingBottom: 112,
  },
  manualWizardScrollContent: {
    flexGrow: 1,
    backgroundColor: '#111316',
  },
  manualWizardScrollTransparent: {
    backgroundColor: 'transparent',
  },
  wideScrollView: {
    flex: 1,
  },
  wideScrollContent: {
    paddingHorizontal: 0,
    paddingTop: 2,
    paddingBottom: 8,
  },
  logoWatermarkContainer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  logoWatermark: {
    width: '100%',
    height: '100%',
    opacity: 0.06,
  },
  logoWatermarkProminent: {
    opacity: 0.18,
  },
  title: {
    fontSize: 26,
    fontWeight: 'bold',
    color: RACING_THEME.text,
    marginTop: 12,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    color: RACING_THEME.textSecondary,
    marginTop: 6,
    textAlign: 'center',
  },
  toggleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'transparent',
    padding: 2,
    marginBottom: 0,
    gap: 6,
  },
  unitLabel: {
    color: RACING_THEME.textSecondary,
    fontFamily: 'TekoBold',
    fontSize: 16,
    fontStyle: 'italic',
    letterSpacing: 0.5,
    paddingHorizontal: 5,
  },
  compactUnitLabel: {
    fontSize: 14,
    paddingHorizontal: 2,
  },
  toggleButton: {
    flex: 0,
    minWidth: 42,
    minHeight: 28,
    paddingVertical: 4,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 6,
  },
  toggleActive: {
    backgroundColor: 'transparent',
  },
  toggleText: {
    color: RACING_THEME.textSecondary,
    fontFamily: 'TekoBold',
    fontSize: 17,
    fontStyle: 'italic',
  },
  compactToggleText: {
    fontSize: 15,
  },
  toggleTextActive: {
    color: RACING_THEME.accent,
  },
  formContainer: {
    gap: 10,
    marginBottom: 6,
  },
  inputWizard: {
    flex: 1,
    gap: 14,
    paddingTop: 12,
    paddingBottom: 20,
  },
  compactInputWizard: {
    gap: 8,
    paddingTop: 4,
    paddingBottom: 6,
  },
  manualWizardHeading: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 16,
  },
  manualWizardProgressTrack: {
    width: 120,
    height: 7,
    marginBottom: 5,
    overflow: 'hidden',
    borderRadius: 4,
    backgroundColor: RACING_THEME.borderSubtle,
  },
  manualWizardProgressFill: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: RACING_THEME.primary,
  },
  manualWizardStepMark: {
    flex: 1,
    height: 4,
    borderRadius: 3,
    backgroundColor: '#383B41',
  },
  manualWizardStepMarkActive: {
    backgroundColor: RACING_THEME.primary,
  },
  inputWizardProgress: {
    flexDirection: 'row',
    gap: 6,
  },
  inputWizardCard: {
    flex: 1,
    minHeight: 330,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#191B20',
    borderWidth: 1,
    borderColor: RACING_THEME.border,
    borderTopColor: RACING_THEME.accent,
    borderTopWidth: 3,
    borderRadius: 18,
    shadowColor: '#000000',
    shadowOpacity: 0.38,
    shadowRadius: 10,
    elevation: 3,
    paddingHorizontal: 18,
    paddingVertical: 20,
  },
  inputWizardCardTransparent: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    borderTopWidth: 0,
    shadowOpacity: 0,
    elevation: 0,
  },
  compactInputWizardCard: {
    minHeight: 0,
    paddingHorizontal: 12,
    paddingTop: 2,
    paddingBottom: 10,
    justifyContent: 'flex-start',
  },
  inputSliderCard: {
    minHeight: 330,
  },
  compactInputSliderCard: {
    minHeight: 0,
  },
  manualWizardIcon: {
    width: 52,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 17,
    backgroundColor: RACING_THEME.primary,
    borderWidth: 1,
    borderColor: RACING_THEME.accent,
  },
  compactManualWizardIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
  },
  inputWizardTitle: {
    marginTop: 12,
    color: RACING_THEME.text,
    fontFamily: 'TekoBold',
    fontSize: 28,
    fontWeight: '900',
    fontStyle: 'italic',
    textAlign: 'center',
  },
  compactInputWizardTitle: {
    marginTop: 5,
    fontSize: 24,
    lineHeight: 30,
  },
  inputWizardDescription: {
    marginTop: 5,
    marginBottom: 22,
    color: '#BCC7CB',
    fontSize: 14,
  },
  compactInputWizardDescription: {
    marginTop: 2,
    marginBottom: 8,
    fontSize: 12,
  },
  inputWizardLabel: {
    alignSelf: 'stretch',
    marginBottom: 8,
    color: RACING_THEME.text,
    fontFamily: 'TekoBold',
    fontSize: 15,
    fontWeight: '800',
  },
  compactInputWizardLabel: {
    marginBottom: 4,
    fontSize: 14,
  },
  inputWizardInput: {
    alignSelf: 'stretch',
    minHeight: 68,
    backgroundColor: RACING_THEME.background,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontFamily: 'TekoBold',
    fontSize: 28,
    fontWeight: '800',
    color: RACING_THEME.text,
    textAlign: 'center',
    borderWidth: 1,
    borderColor: RACING_THEME.primary,
  },
  compactInputWizardInput: {
    minHeight: 52,
    paddingVertical: 8,
    fontSize: 24,
  },
  inputSliderContainer: {
    alignSelf: 'stretch',
    marginTop: 4,
  },
  inputSliderControlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  inputSliderTrackContainer: {
    flex: 1,
  },
  inputSliderValue: {
    color: RACING_THEME.accent,
    fontFamily: 'TekoBold',
    fontSize: 42,
    fontWeight: '900',
    fontStyle: 'italic',
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  compactInputSliderValue: {
    fontSize: 34,
  },
  inputSlider: {
    width: '100%',
    height: 40,
  },
  compactInputSlider: {
    height: 32,
  },
  inputSliderRange: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: -4,
    paddingHorizontal: 2,
  },
  inputSliderRangeText: {
    color: '#AAB7BE',
    fontSize: 12,
    fontWeight: '700',
  },
  inputWizardHelper: {
    alignSelf: 'stretch',
    marginTop: 10,
    color: '#BCC7CB',
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
  compactInputWizardHelper: {
    marginTop: 5,
    fontSize: 11,
    lineHeight: 15,
  },
  inputWizardSecondaryActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 42,
  },
  inputWizardFooter: {
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  compactInputWizardFooter: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 2,
    paddingHorizontal: 12,
    paddingBottom: 4,
    backgroundColor: 'transparent',
  },
  inputWizardBackButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingRight: 12,
  },
  inputWizardBackText: {
    color: RACING_THEME.textSecondary,
    fontSize: 16,
    fontWeight: '700',
  },
  inputWizardResetButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingLeft: 12,
  },
  inputWizardResetText: {
    color: RACING_THEME.accent,
    fontSize: 14,
    fontWeight: '800',
  },
  inputWizardNextButton: {
    alignSelf: 'flex-end',
    minWidth: 92,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    backgroundColor: RACING_THEME.primary,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    borderTopColor: '#FFFFFF',
    borderBottomColor: '#FFFFFF',
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingVertical: 12,
    marginBottom: 4,
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  compactInputWizardNextButton: {
    alignSelf: 'flex-end',
    minWidth: 92,
    minHeight: 48,
    backgroundColor: RACING_THEME.primary,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    borderTopColor: '#FFFFFF',
    borderBottomColor: '#FFFFFF',
    borderRadius: 14,
    paddingVertical: 8,
    marginBottom: 0,
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  gapSliderSubmitButton: {
    flexShrink: 0,
    width: 116,
    minHeight: 50,
    marginTop: 0,
    marginBottom: 0,
    paddingHorizontal: 10,
  },
  inputWizardNextText: {
    color: '#FFFFFF',
    fontFamily: 'TekoBold',
    fontSize: 17,
    fontWeight: '900',
    fontStyle: 'italic',
  },
  compactInputWizardNextText: {
    color: '#FFFFFF',
  },
  wideFormContainer: {
    gap: 6,
  },
  detailsCard: {
    backgroundColor: RACING_THEME.background,
    borderColor: RACING_THEME.surfaceRaised,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    paddingTop: 12,
    shadowColor: '#000000',
    shadowOpacity: 0.14,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  wideDetailsCard: {
    padding: 8,
    paddingTop: 7,
    borderRadius: 10,
  },
  wideInputRow: {
    flexDirection: 'row',
    gap: 6,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '900',
    color: RACING_THEME.textSecondary,
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 12,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: RACING_THEME.surface,
  },
  wideSectionTitle: {
    fontSize: 10,
    letterSpacing: 0.4,
    marginBottom: 6,
    paddingBottom: 4,
  },
  inputGroup: {
    marginBottom: 13,
  },
  wideInputGroup: {
    flex: 1,
    marginBottom: 4,
  },
  label: {
    fontSize: 14,
    color: RACING_THEME.textSecondary,
    fontWeight: '600',
    marginBottom: 7,
  },
  wideLabel: {
    fontSize: 9,
    marginBottom: 3,
  },
  required: {
    color: RACING_THEME.accent,
  },
  optional: {
    color: RACING_THEME.textMuted,
    fontSize: 12,
  },
  input: {
    backgroundColor: RACING_THEME.background,
    borderRadius: 10,
    paddingHorizontal: 13,
    paddingVertical: 12,
    fontSize: 16,
    color: RACING_THEME.text,
    borderWidth: 1,
    borderColor: RACING_THEME.border,
  },
  wideInput: {
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 6,
    fontSize: 12,
  },
  inputFocused: {
    borderColor: RACING_THEME.primary,
    shadowColor: RACING_THEME.primary,
    shadowOpacity: 0.42,
    shadowRadius: 7,
    elevation: 3,
  },
  requiredInput: {
    borderColor: RACING_THEME.primary,
    shadowColor: RACING_THEME.primary,
    shadowOpacity: 0.22,
    shadowRadius: 5,
    elevation: 2,
  },
  helperText: {
    color: RACING_THEME.textMuted,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 6,
  },
  wideHelperText: {
    fontSize: 8,
    lineHeight: 10,
    marginBottom: 3,
  },
  textArea: {
    height: 80,
    textAlignVertical: 'top',
  },
  buttonContainer: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
    marginBottom: 16,
  },
  wideButtonContainer: {
    gap: 6,
    marginTop: 4,
    marginBottom: 8,
  },
  wideCalculateButton: {
    minHeight: 36,
    padding: 6,
    borderRadius: 16,
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 3,
  },
  wideClearButton: {
    minHeight: 36,
    padding: 6,
    borderRadius: 16,
    gap: 4,
  },
  wideButtonText: {
    fontSize: 14,
    letterSpacing: 0,
  },
  calculateButton: {
    flex: 1.65,
    minHeight: 54,
    backgroundColor: RACING_THEME.primary,
    borderRadius: 7,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: RACING_THEME.primary,
    shadowOpacity: 0.48,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
  },
  calculateButtonText: {
    color: RACING_THEME.text,
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 0.4,
    flexShrink: 1,
    textAlign: 'center',
  },
  clearButton: {
    flex: 1,
    backgroundColor: RACING_THEME.surface,
    borderRadius: 7,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: RACING_THEME.border,
  },
  clearButtonText: {
    color: RACING_THEME.textSecondary,
    fontSize: 17,
    fontWeight: '700',
    flexShrink: 1,
    textAlign: 'center',
  },
  resultsContainer: {
    backgroundColor: RACING_THEME.background,
    borderWidth: 3,
    borderColor: RACING_THEME.textMuted,
    borderTopColor: RACING_THEME.primary,
    borderRadius: 12,
    padding: 20,
    marginBottom: 20,
  },
  resultsPage: {
    flex: 1,
    backgroundColor: RACING_THEME.background,
  },
  resultsPageHeader: {
    minHeight: 132,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    backgroundColor: RACING_THEME.background,
    borderBottomWidth: 2,
    borderBottomColor: RACING_THEME.primary,
  },
  compactResultsPageHeader: {
    minHeight: 112,
  },
  resultsPageLogo: {
    width: 220,
    height: 124,
  },
  compactResultsPageLogo: {
    width: 180,
    height: 102,
  },
  resultsBackButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
  },
  resultsBackButtonPlaceholder: {
    width: 40,
  },
  resultsPageScroll: {
    flex: 1,
  },
  resultsPageContent: {
    padding: 16,
    paddingBottom: 32,
  },
  resultsDashboard: {
    gap: 12,
  },
  resultsDashboardWide: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  resultsSpeedColumn: {
    flex: 0.9,
  },
  resultsDetailsColumn: {
    flex: 1.1,
    minWidth: 0,
  },
  resultsSpeedRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  resultsSpeedRowWide: {
    flexDirection: 'column',
  },
  resultsSpeedCard: {
    flex: 1,
    minHeight: 112,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 12,
    backgroundColor: RACING_THEME.surface,
    borderWidth: 2,
    borderColor: RACING_THEME.border,
    borderTopColor: RACING_THEME.primary,
    borderRadius: 10,
    shadowColor: '#000000',
    shadowOpacity: 0.42,
    shadowRadius: 8,
    elevation: 3,
  },
  resultsRecommendedCard: {
    borderTopColor: RACING_THEME.accent,
  },
  resultsSpeedLabel: {
    color: RACING_THEME.text,
    fontFamily: 'TekoBold',
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 0.6,
    textAlign: 'center',
    textTransform: 'uppercase',
  },
  resultsSpeedValue: {
    marginTop: 6,
    color: RACING_THEME.accent,
    fontFamily: 'TekoBold',
    fontSize: 34,
    fontWeight: '900',
    fontStyle: 'italic',
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  parametersPanel: {
    backgroundColor: '#141519',
    borderWidth: 1,
    borderColor: RACING_THEME.border,
    borderTopColor: RACING_THEME.primary,
    borderTopWidth: 2,
    padding: 12,
    marginBottom: 14,
  },
  parametersHeading: {
    color: RACING_THEME.text,
    fontFamily: 'TekoBold',
    fontSize: 18,
    fontWeight: '900',
    fontStyle: 'italic',
    letterSpacing: 0.8,
    textAlign: 'center',
    textTransform: 'uppercase',
    paddingBottom: 8,
    marginBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: RACING_THEME.primary,
  },
  parametersGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  parameterItem: {
    width: '48%',
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 5,
    borderBottomWidth: 1,
    borderBottomColor: '#34373E',
    paddingVertical: 6,
  },
  parameterLabel: {
    flex: 1,
    color: RACING_THEME.textSecondary,
    fontFamily: 'TekoBold',
    fontSize: 13,
    fontWeight: '700',
  },
  parameterValue: {
    color: RACING_THEME.accent,
    fontFamily: 'TekoBold',
    fontSize: 14,
    fontWeight: '900',
    textAlign: 'right',
  },
  resultsBackCta: {
    minHeight: 64,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    backgroundColor: RACING_THEME.primary,
    borderWidth: 4,
    borderColor: RACING_THEME.text,
    borderRadius: 36,
    shadowColor: '#000000',
    shadowOpacity: 0.5,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
  resultsBackCtaText: {
    color: RACING_THEME.text,
    fontFamily: 'TekoBold',
    fontSize: 32,
    fontWeight: '900',
    fontStyle: 'italic',
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  resultsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: RACING_THEME.primary,
  },
  resultsTitle: {
    fontFamily: 'TekoBold',
    fontSize: 18,
    fontWeight: '600',
    fontStyle: 'italic',
    color: RACING_THEME.text,
  },
  resultActions: {
    flexDirection: 'row',
    gap: 12,
  },
  actionButton: {
    padding: 8,
    backgroundColor: '#25272D',
    borderRadius: 8,
  },
  trajectoryContainer: {
    backgroundColor: '#111316',
    borderWidth: 1,
    borderColor: RACING_THEME.textMuted,
    borderTopColor: RACING_THEME.primary,
    borderTopWidth: 2,
    borderRadius: 10,
    padding: 14,
    marginBottom: 16,
    overflow: 'hidden',
  },
  trajectoryHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  trajectoryTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: RACING_THEME.text,
  },
  replayButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  replayText: {
    color: RACING_THEME.accent,
    fontSize: 12,
    fontWeight: '700',
  },
  svg: {
    alignSelf: 'center',
    borderRadius: 12,
  },
  simulationReadout: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 11,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#25272D',
  },
  simulationIndicator: {
    width: 7,
    height: 7,
    marginRight: 7,
    borderRadius: 4,
    backgroundColor: RACING_THEME.primary,
  },
  simulationReadoutText: {
    color: RACING_THEME.accent,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  simulationReadoutValue: {
    flex: 1,
    color: RACING_THEME.textSecondary,
    fontSize: 11,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  simulationDisclaimer: {
    color: RACING_THEME.textMuted,
    fontSize: 10,
    lineHeight: 15,
    marginTop: 10,
    textAlign: 'center',
  },
  logSimulatedJumpButton: {
    minHeight: 46,
    marginTop: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: RACING_THEME.primary,
    borderWidth: 2,
    borderColor: RACING_THEME.text,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  logSimulatedJumpDisabled: {
    opacity: 0.6,
  },
  logSimulatedJumpButtonText: {
    color: RACING_THEME.text,
    fontSize: 16,
    fontWeight: '800',
    flexShrink: 1,
    textAlign: 'center',
  },
  resultsControlsRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    marginBottom: 4,
  },
  logSimulatedJumpHint: {
    color: RACING_THEME.textMuted,
    fontSize: 10,
    marginTop: 6,
    textAlign: 'center',
  },
  legendContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 20,
    marginTop: 12,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendColor: {
    width: 12,
    height: 4,
    borderRadius: 2,
  },
  legendText: {
    color: RACING_THEME.textSecondary,
    fontSize: 11,
  },
  pacingSection: {
    marginBottom: 16,
  },
  pacingButton: {
    flex: 1,
    minHeight: 56,
    minWidth: 0,
    paddingHorizontal: 8,
    borderRadius: 10,
    backgroundColor: RACING_THEME.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    shadowColor: RACING_THEME.primary,
    shadowOpacity: 0.9,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
  },
  pacingButtonText: {
    flexShrink: 1,
    color: RACING_THEME.text,
    fontSize: 17,
    fontWeight: '900',
    textAlign: 'center',
  },
  pacingStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    marginTop: 12,
    borderTopWidth: 1,
    borderTopColor: RACING_THEME.border,
  },
  pacingStatusCopy: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  pacingStatusText: {
    color: RACING_THEME.accent,
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
  },
  pacingSpeedText: {
    color: RACING_THEME.text,
    fontSize: 15,
    fontWeight: '700',
  },
  pacingDisclaimer: {
    color: RACING_THEME.accent,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 12,
  },
  breakdownButton: {
    minHeight: 48,
    marginBottom: 12,
    paddingHorizontal: 14,
    backgroundColor: RACING_THEME.primary,
    borderWidth: 3,
    borderColor: RACING_THEME.text,
    borderTopColor: RACING_THEME.danger,
    borderBottomColor: '#690B17',
    borderRadius: 28,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  breakdownButtonText: {
    color: RACING_THEME.text,
    fontFamily: 'TekoBold',
    fontSize: 18,
    fontWeight: '900',
    fontStyle: 'italic',
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 12,
  },
  statCard: {
    backgroundColor: RACING_THEME.surface,
    borderWidth: 1,
    borderColor: RACING_THEME.border,
    borderRadius: 12,
    padding: 12,
    width: '47%',
    alignItems: 'center',
  },
  statValue: {
    fontSize: 20,
    fontWeight: 'bold',
    color: RACING_THEME.text,
    marginTop: 8,
  },
  statLabel: {
    fontSize: 12,
    color: RACING_THEME.textSecondary,
    marginTop: 4,
  },
  safetyNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: 10,
    paddingLeft: 9,
    borderLeftWidth: 2,
    borderLeftColor: RACING_THEME.accent,
  },
  safetyNoticeCopy: {
    flex: 1,
  },
  safetyNoticeTitle: {
    marginBottom: 2,
    color: RACING_THEME.accent,
    fontSize: 12,
    fontWeight: '800',
  },
  safetyNoticeText: {
    color: RACING_THEME.textSecondary,
    fontSize: 11,
    lineHeight: 15,
  },
  disclaimer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: 'rgba(16, 32, 39, 0.82)',
    borderRadius: 12,
    padding: 16,
    gap: 10,
  },
  disclaimerFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: RACING_THEME.background,
    borderTopWidth: 2,
    borderTopColor: RACING_THEME.border,
    paddingHorizontal: 16,
    paddingVertical: 9,
    gap: 8,
  },
  disclaimerText: {
    flex: 1,
    fontSize: 10,
    color: RACING_THEME.textMuted,
    lineHeight: 14,
  },
  // Emergency alert styles
  emergencyContainer: {
    marginTop: 16,
  },
  emergencyFooter: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
    backgroundColor: '#000000',
    borderTopWidth: 1,
    borderTopColor: RACING_THEME.border,
  },
  emergencyActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  callHelpButton: {
    backgroundColor: RACING_THEME.accent,
    borderWidth: 3,
    borderColor: '#FFD6DF',
    shadowColor: RACING_THEME.accent,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 1,
    shadowRadius: 20,
    elevation: 16,
    flex: 1,
    borderRadius: 10,
    padding: 10,
    minHeight: 96,
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  callHelpButtonText: {
    color: RACING_THEME.text,
    textShadowColor: '#8B001B',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 8,
    fontSize: 18,
    fontWeight: 'bold',
    textAlign: 'center',
    flexShrink: 1,
  },
  alertRidersButton: {
    backgroundColor: RACING_THEME.primary,
    borderWidth: 2,
    borderColor: RACING_THEME.accent,
    shadowColor: RACING_THEME.primary,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 12,
    elevation: 10,
    flex: 1,
    borderRadius: 10,
    padding: 10,
    minHeight: 96,
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  alertRidersButtonText: {
    color: RACING_THEME.text,
    fontSize: 18,
    fontWeight: 'bold',
    textAlign: 'center',
    flexShrink: 1,
  },
  confirmModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(3, 12, 16, 0.84)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  confirmModalContent: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: RACING_THEME.surface,
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
  },
  confirmModalIcon: {
    marginBottom: 12,
  },
  confirmModalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: RACING_THEME.text,
    marginBottom: 12,
    textAlign: 'center',
  },
  confirmModalBody: {
    fontSize: 14,
    color: RACING_THEME.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 8,
  },
  confirmModalDisclaimer: {
    fontSize: 12,
    color: RACING_THEME.accent,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 8,
    fontWeight: '600',
  },
  confirmModalActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 16,
    width: '100%',
  },
  confirmModalCancelButton: {
    flex: 1,
    backgroundColor: RACING_THEME.surfaceRaised,
    borderRadius: 12,
    padding: 16,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmModalCancelText: {
    color: RACING_THEME.text,
    fontSize: 18,
    fontWeight: '600',
    textAlign: 'center',
  },
  confirmModalCallButton: {
    flex: 1,
    backgroundColor: RACING_THEME.danger,
    borderRadius: 12,
    padding: 16,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  confirmModalCallText: {
    color: RACING_THEME.text,
    fontSize: 18,
    fontWeight: 'bold',
    flexShrink: 1,
    textAlign: 'center',
  },
  confirmModalAlertButton: {
    flex: 1,
    backgroundColor: RACING_THEME.primary,
    borderRadius: 12,
    padding: 16,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  confirmModalAlertText: {
    color: RACING_THEME.text,
    fontSize: 18,
    fontWeight: 'bold',
    flexShrink: 1,
    textAlign: 'center',
  },
  // Modal styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(3, 12, 16, 0.84)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: RACING_THEME.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '80%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: RACING_THEME.border,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: RACING_THEME.text,
  },
  modalBody: {
    padding: 20,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    backgroundColor: RACING_THEME.surfaceRaised,
    borderRadius: 12,
    marginBottom: 12,
    gap: 12,
  },
  optionContent: {
    flex: 1,
  },
  optionTitle: {
    fontSize: 16,
    color: RACING_THEME.text,
    fontWeight: '600',
  },
  optionSubtitle: {
    fontSize: 12,
    color: RACING_THEME.textSecondary,
    marginTop: 2,
  },
  saveButton: {
    backgroundColor: RACING_THEME.primary,
    borderRadius: 12,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 8,
  },
  saveButtonDisabled: {
    opacity: 0.6,
  },
  saveButtonText: {
    color: RACING_THEME.text,
    fontSize: 20,
    fontWeight: '600',
    flexShrink: 1,
    textAlign: 'center',
  },
});

const v2Styles = StyleSheet.create({
  sheet: {
    width: '92%',
    marginBottom: 24,
    maxWidth: 440,
    alignSelf: 'center',
    backgroundColor: V2.surface,
    borderRadius: 24,
    padding: 20,
    gap: 10,
  },
  sheetTitle: { color: V2.white, fontSize: 26, fontWeight: '900', marginBottom: 4 },
  sheetLabel: { color: V2.muted, fontSize: 15, fontWeight: '800' },
  sheetInput: {
    minHeight: MIN_TAP,
    borderRadius: 16,
    backgroundColor: V2.surface2,
    color: V2.white,
    fontSize: 22,
    fontWeight: '800',
    paddingHorizontal: 16,
  },
  sheetPrimary: {
    minHeight: 72,
    borderRadius: 24,
    backgroundColor: V2.red,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  sheetPrimaryText: { color: V2.white, fontSize: 22, fontWeight: '900', letterSpacing: 1 },
  sheetLink: { minHeight: MIN_TAP, alignItems: 'center', justifyContent: 'center' },
  sheetLinkText: { color: V2.muted, fontSize: 16, fontWeight: '800' },
});
