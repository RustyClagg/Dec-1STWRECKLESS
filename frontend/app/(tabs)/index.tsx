import React, { Suspense, lazy, useState, useEffect, useRef, useCallback } from 'react';
import {
  Text,
  View,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
  Modal,
  Share,
  Image,
  ImageBackground,
  Linking,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import { useFocusEffect } from 'expo-router';
import * as Speech from 'expo-speech';
import { getPreferredUnitSystem, savePreferredUnitSystem } from '@/lib/preferences';
import type { MeasureScreenHandle, Measurements } from './measure';
import { useBeginnerGuide } from '@/lib/BeginnerGuideContext';
import type { MotorcycleModel } from '@/lib/motorcycleData';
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
  setLastNearbyAlertSentAt,
} from '@/lib/appSupport';

const MeasureScreen = lazy(() =>
  import('./measure').then((module) => ({ default: module.default }))
);

interface VerticalSliderProps {
  accessibilityLabel: string;
  minimumValue: number;
  maximumValue: number;
  step: number;
  value: number;
  onValueChange: (value: number) => void;
  testID: string;
}

function VerticalSlider({
  accessibilityLabel,
  minimumValue,
  maximumValue,
  step,
  value,
  onValueChange,
  testID,
}: VerticalSliderProps) {
  const trackRef = useRef<View>(null);
  const bounds = useRef({ top: 0, height: 0 });
  const latestProps = useRef({ minimumValue, maximumValue, step, onValueChange });

  useEffect(() => {
    latestProps.current = { minimumValue, maximumValue, step, onValueChange };
  }, [minimumValue, maximumValue, step, onValueChange]);

  const updateValueAt = useCallback((pageY: number) => {
    const { top, height } = bounds.current;
    const usableHeight = height - 40;
    if (usableHeight <= 0) {
      return;
    }

    const { minimumValue, maximumValue, step, onValueChange } = latestProps.current;
    const progress = Math.max(0, Math.min(1, (top + height - 20 - pageY) / usableHeight));
    const rawValue = minimumValue + progress * (maximumValue - minimumValue);
    const steppedValue = minimumValue + Math.round((rawValue - minimumValue) / step) * step;
    onValueChange(Number(steppedValue.toFixed(4)));
  }, []);

  const progress =
    maximumValue === minimumValue
      ? 0
      : Math.max(0, Math.min(1, (value - minimumValue) / (maximumValue - minimumValue)));

  const handleAccessibilityAction = (event: { nativeEvent: { actionName: string } }) => {
    const direction = event.nativeEvent.actionName === 'increment' ? 1 : -1;
    const nextValue = Math.max(
      minimumValue,
      Math.min(maximumValue, value + direction * step)
    );
    onValueChange(Number(nextValue.toFixed(4)));
  };

  return (
    <View
      ref={trackRef}
      onLayout={() => {
        trackRef.current?.measureInWindow((_x, top, _width, height) => {
          bounds.current = { top, height };
        });
      }}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={(event) => {
        trackRef.current?.measureInWindow((_x, top, _width, height) => {
          bounds.current = { top, height };
          updateValueAt(event.nativeEvent.pageY);
        });
      }}
      onResponderMove={(event) => updateValueAt(event.nativeEvent.pageY)}
      onResponderTerminationRequest={() => false}
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: minimumValue, max: maximumValue, now: value }}
      accessibilityActions={[
        { name: 'increment', label: 'Increase value' },
        { name: 'decrement', label: 'Decrease value' },
      ]}
      onAccessibilityAction={handleAccessibilityAction}
      style={styles.verticalSliderTrackArea}
      testID={testID}
    >
      <View pointerEvents="none" style={styles.verticalSliderTrack}>
        <View style={[styles.verticalSliderFill, { height: `${progress * 100}%` }]} />
        <View style={[styles.verticalSliderThumb, { bottom: `${progress * 100}%` }]} />
      </View>
    </View>
  );
}

export default function Index() {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const isCompactPhone = windowWidth < 430;
  const isWideLayout = windowWidth >= 400 && windowWidth > windowHeight;
  const { startBeginnerGuide } = useBeginnerGuide();
  // Input states
  const [rampHeight, setRampHeight] = useState('23');
  const [rampAngle, setRampAngle] = useState('');
  const [gapDistance, setGapDistance] = useState('23');
  const [bikeWeight, setBikeWeight] = useState('');
  const [selectedMotorcycle, setSelectedMotorcycle] = useState<MotorcycleModel | null>(null);
  const [riderWeight, setRiderWeight] = useState('');
  const [landingHeight, setLandingHeight] = useState('23');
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
    const previousStatus = lastPacingStatusRef.current;
    const status =
      previousStatus === 'Below calculated speed' &&
      currentSpeed < config.requiredSpeed + 1.5
        ? previousStatus
        : previousStatus === 'Above recommended estimate' &&
            currentSpeed > config.recommendedSpeed - 1.5
          ? previousStatus
          : currentSpeed < config.requiredSpeed
        ? 'Below calculated speed'
        : currentSpeed <= config.recommendedSpeed
          ? 'Within estimated range'
          : 'Above recommended estimate';
    lastPacingStatusRef.current = status;
    setPacingSpeed(currentSpeed);
    setPacingStatus(status);

    const now = Date.now();
    const lastAnnouncement = lastPacingAnnouncementRef.current;
    if (lastAnnouncement?.status === status && now - lastAnnouncement.timestamp < 8000) {
      return;
    }

    lastPacingAnnouncementRef.current = { status, timestamp: now };
    void Speech.stop()
      .then(() => Speech.speak(status, { language: 'en-US', rate: 0.9 }))
      .catch((error: unknown) => {
        console.error('Could not play pacing speech:', error);
      });
  }, []);

  const startPacing = async () => {
    if (!result || isPacingActive || pacingRequestedRef.current) {
      return;
    }

    pacingRequestedRef.current = true;
    setPacingStatus('Waiting for GPS speed…');
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!pacingRequestedRef.current) {
        return;
      }
      if (permission.status !== 'granted') {
        pacingRequestedRef.current = false;
        setPacingStatus('Location permission is required for speed guidance.');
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
    } catch (error) {
      if (!pacingRequestedRef.current) {
        return;
      }
      pacingRequestedRef.current = false;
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

  const validateInputs = (values = { rampAngle, gapDistance, bikeWeight, riderWeight }): boolean => {
    if (!values.rampAngle || !values.gapDistance || !values.bikeWeight || !values.riderWeight) {
      Alert.alert('Missing Information', 'Please fill in all required fields (ramp angle, gap distance, bike weight, and rider weight).');
      return false;
    }

    const angle = parseFloat(values.rampAngle);
    if (angle <= 0 || angle >= 90) {
      Alert.alert('Invalid Angle', 'Ramp angle must be between 0 and 90 degrees.');
      return false;
    }

    const gap = parseFloat(values.gapDistance);
    if (!Number.isFinite(gap) || gap <= 0 || gap > 100) {
      Alert.alert('Invalid Distance', 'Gap distance must be between 1 and 100 feet.');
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
        gap_distance: useMetric ? parseFloat(values.gapDistance) / 3.28084 : parseFloat(values.gapDistance),
        bike_weight: parseFloat(values.bikeWeight),
        rider_weight: parseFloat(values.riderWeight),
        landing_height: parseFloat(values.landingHeight) || 0,
        unit_system: useMetric ? 'metric' : 'imperial',
      };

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
        } catch {
          data = calculateJumpLocally(inputData);
        }
      } else {
        data = calculateJumpLocally(inputData);
      }

      const calculationMotorcycle = await getSelectedMotorcycle();
      data = applyMotorcycleAdjustmentsToResult(data, calculationMotorcycle);

      setResult(data);
      setShowResultsPage(true);
      // Start animation
      setAnimationProgress(0);
      setIsAnimating(true);
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to calculate. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const clearForm = () => {
    stopPacing();
    setRampHeight('23');
    setRampAngle('');
    setGapDistance('23');
    setBikeWeight('');
    setRiderWeight('');
    setLandingHeight('23');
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
        const response = await sendNearbyRidersAlert(emergencyDeviceId, location);
        await setLastNearbyAlertSentAt(Date.now());
        Alert.alert('Alert Sent', response.message);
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

  const distanceUnit = useMetric ? 'm' : 'ft';
  const weightUnit = useMetric ? 'kg' : 'lbs';
  const speedUnit = useMetric ? 'km/h' : 'mph';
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
      title: 'Dirt Bike Weight',
      label: `Dirt Bike Weight (${weightUnit})`,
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
      title: 'Rider Weight',
      label: `Rider Weight (${weightUnit})`,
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
  const isGapDistanceStep = currentInputStep.key === 'gapDistance';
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
  const showManualOverview = inputStep < 3;

  const advanceInputStep = () => {
    if (!currentInputStep) {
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

    const svgWidth = Math.max(windowWidth - 102, 220);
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
            <Ionicons name="analytics" size={18} color="#82B6FF" /> Flight Simulator
          </Text>
          <TouchableOpacity onPress={replayAnimation} style={styles.replayButton}>
            <Ionicons name="refresh-circle" size={24} color="#A6D608" />
            <Text style={styles.replayText}>Run again</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.simulationSpeedPanel}>
          <View style={styles.simulationSpeedCard}>
            <Text style={styles.simulationSpeedLabel}>REQUIRED SPEED</Text>
            <Text style={styles.simulationSpeedValue}>
              {useMetric ? result.required_speed_kph : result.required_speed_mph}
              <Text style={styles.simulationSpeedUnit}> {speedUnit}</Text>
            </Text>
          </View>
          <View style={styles.simulationSpeedCard}>
            <Text style={styles.simulationSpeedLabel}>RECOMMENDED SPEED</Text>
            <Text style={styles.simulationSpeedValue}>
              {useMetric ? result.safety_speed_kph : result.safety_speed_mph}
              <Text style={styles.simulationSpeedUnit}> {speedUnit}</Text>
            </Text>
          </View>
        </View>

        <Svg width={svgWidth} height={svgHeight} style={styles.svg}>
          <SvgRect x="0" y="0" width={svgWidth} height={svgHeight} rx="10" fill="#091720" />
          <Path
            d={`M ${transformX(0)} ${transformY(0)} L ${transformX(rampLength)} ${transformY(0)} L ${transformX(rampLength)} ${svgHeight - plotBottom} L ${transformX(0)} ${svgHeight - plotBottom} Z`}
            fill="#18332C"
            opacity={0.65}
          />
          <Path
            d={`M ${transformX(landingX)} ${transformY(landingWorldY)} L ${transformX(landingRampEndX)} ${transformY(landingRampEndY)} L ${transformX(landingRampEndX)} ${svgHeight - plotBottom} L ${transformX(landingX)} ${svgHeight - plotBottom} Z`}
            fill="#173329"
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
                  stroke="#79919C"
                  strokeWidth="1"
                  opacity={tick === 0 ? 0.3 : 0.16}
                />
                <Line
                  x1={plotLeft}
                  y1={y}
                  x2={svgWidth - plotRight}
                  y2={y}
                  stroke="#79919C"
                  strokeWidth="1"
                  opacity={tick === 0 ? 0.3 : 0.16}
                />
                <SvgText
                  x={x}
                  y={svgHeight - plotBottom + 12}
                  fill="#91A7B0"
                  fontSize="8"
                  textAnchor="middle"
                >
                  {formatDistance(distance)}
                </SvgText>
                <SvgText
                  x={plotLeft - 6}
                  y={y + 3}
                  fill="#91A7B0"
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
            fill="#91A7B0"
            fontSize="8"
            textAnchor="middle"
            transform={`rotate(-90 12 ${(plotTop + svgHeight - plotBottom) / 2})`}
          >
            ELEVATION ({distanceUnit})
          </SvgText>
          <SvgText
            x={(plotLeft + svgWidth - plotRight) / 2}
            y={svgHeight - 3}
            fill="#91A7B0"
            fontSize="8"
            textAnchor="middle"
          >
            DISTANCE ({distanceUnit})
          </SvgText>

          {/* Takeoff ramp */}
          <Polygon
            points={`${transformX(0)},${transformY(0)} ${transformX(rampLength)},${transformY(visibleRampHeight)} ${transformX(rampLength)},${transformY(0)}`}
            fill="#A6D608"
            opacity={0.28}
          />
          <Line
            x1={transformX(0)}
            y1={transformY(0)}
            x2={transformX(rampLength)}
            y2={transformY(visibleRampHeight)}
            stroke="#D4F66E"
            strokeWidth="4"
          />
          <Line
            x1={transformX(0) + 4}
            y1={transformY(0) - 7}
            x2={transformX(rampLength) - 3}
            y2={transformY(visibleRampHeight) + 2}
            stroke="#D4F66E"
            strokeWidth="1"
            opacity={0.7}
          />

          <Line
            x1={transformX(landingX)}
            y1={transformY(landingWorldY)}
            x2={transformX(landingRampEndX)}
            y2={transformY(landingRampEndY)}
            stroke="#8BD6A7"
            strokeWidth="4"
          />
          <SvgText
            x={transformX(rampLength)}
            y={Math.max(plotTop + 10, transformY(visibleRampHeight) - 7)}
            fill="#D4F66E"
            fontSize="8"
            fontWeight="700"
            textAnchor="middle"
          >
            TAKEOFF
          </SvgText>
          <SvgText
            x={transformX(landingX) + 2}
            y={Math.max(plotTop + 10, transformY(landingWorldY) - 7)}
            fill="#8BD6A7"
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
            stroke="#91A7B0"
            strokeWidth="1"
          />
          <Line
            x1={transformX(rampLength)}
            y1={svgHeight - plotBottom + 14}
            x2={transformX(rampLength)}
            y2={svgHeight - plotBottom + 20}
            stroke="#91A7B0"
            strokeWidth="1"
          />
          <Line
            x1={transformX(landingX)}
            y1={svgHeight - plotBottom + 14}
            x2={transformX(landingX)}
            y2={svgHeight - plotBottom + 20}
            stroke="#91A7B0"
            strokeWidth="1"
          />
          <SvgText
            x={(transformX(rampLength) + transformX(landingX)) / 2}
            y={svgHeight - plotBottom + 30}
            fill="#F5FAF8"
            fontSize="8"
            fontWeight="700"
            textAnchor="middle"
          >
            GAP {result.input_data.gap_distance} {distanceUnit}
          </SvgText>

          <Path
            d={pathData}
            stroke="#4AAEFF"
            strokeWidth="2.5"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          <Path
            d={animatedPath}
            stroke="#D4F66E"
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
            stroke="#C5A7FF"
            strokeWidth="1"
            strokeDasharray="3,4"
            opacity={0.8}
          />
          <Circle
            cx={transformX(apexPoint.x)}
            cy={transformY(apexPoint.y)}
            r="3.5"
            fill="#C5A7FF"
          />
          <SvgText
            x={transformX(apexPoint.x) + 7}
            y={Math.max(plotTop + 9, transformY(apexPoint.y) - 6)}
            fill="#D9C7FF"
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
            stroke="#91A7B0"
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
              stroke="#F5FAF8"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          )}
          <G
            transform={`translate(${transformX(currentPoint.x)} ${transformY(currentPoint.y)}) rotate(${bikeAngleDegrees})`}
          >
            <Circle cx="-11" cy="2" r="4.3" fill="#091720" stroke="#D4F66E" strokeWidth="1.7" />
            <Circle cx="11" cy="2" r="4.3" fill="#091720" stroke="#D4F66E" strokeWidth="1.7" />
            <Circle cx="-11" cy="2" r="1" fill="#91A7B0" />
            <Circle cx="11" cy="2" r="1" fill="#91A7B0" />
            <Path
              d="M -11 2 L -4 -4 L 4 2 L -11 2 M -4 -4 L 1 -5 L 11 2 M 4 2 L 7 -5 L 10 -7 M -5 -5 L -8 -7"
              fill="none"
              stroke="#F18A24"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <Path
              d="M -2 -5 L 2 -6 L 5 -4 L 1 -2 Z"
              fill="#82B6FF"
              stroke="#DCE8EF"
              strokeWidth="0.7"
            />
            <Path
              d="M -4 -12 L -1 -7 L 4 -5 M -1 -7 L -7 -5 L -9 -7 M -1 -7 L 3 -2 L 7 1"
              fill="none"
              stroke="#F5FAF8"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <Circle cx="-5" cy="-14" r="3.1" fill="#F18A24" stroke="#F5FAF8" strokeWidth="0.8" />
            <Path d="M -8 -14 Q -6 -19 -1 -16 L -2 -13 Z" fill="#F18A24" stroke="#F5FAF8" strokeWidth="0.7" />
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
            <View style={[styles.legendColor, { backgroundColor: '#A6D608' }]} />
            <Text style={styles.legendText}>Ramp</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendColor, { backgroundColor: '#267A58' }]} />
            <Text style={styles.legendText}>Landing</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendColor, { backgroundColor: '#82B6FF' }]} />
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
            <ActivityIndicator color="#07111E" />
          ) : (
            <>
              <Ionicons name="add-circle" size={20} color="#07111E" />
              <Text style={styles.logSimulatedJumpButtonText}>Save jump</Text>
            </>
          )}
        </TouchableOpacity>
        <Text style={styles.logSimulatedJumpHint}>Saved as completed using predicted values.</Text>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />
      <View pointerEvents="none" style={styles.logoWatermarkContainer}>
        <Image
          source={require('../../assets/images/wreckless-jump-calculator.jpeg')}
          style={styles.logoWatermark}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
        />
      </View>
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
            showManualOverview &&
              inputMethod === 'manual' &&
              styles.manualOverviewHeaderHidden,
          ]}
        >
          <View style={styles.sloganCopy}>
            <Image
              source={require('../../assets/images/wreckless-jump-calculator.jpeg')}
              style={[styles.headerLogo, isCompactPhone && styles.compactHeaderLogo]}
              resizeMode="contain"
              accessible
              accessibilityLabel="Wreck-Less Jump Calculator"
            />
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Instructions"
            accessibilityHint="Replay the beginner walkthrough"
            onPress={startBeginnerGuide}
            style={styles.instructionsButton}
          >
            <Ionicons name="help-circle-outline" size={16} color="#A6D608" />
          </TouchableOpacity>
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
          ]}
          showsVerticalScrollIndicator={false}
        >
          {showManualOverview ? (
            <View style={styles.manualOverview}>
              <ImageBackground
                source={require('../../assets/images/manual-jump-background.webp')}
                resizeMode="cover"
                style={styles.manualRampPhoto}
                imageStyle={styles.manualRampPhotoImage}
              >
                <View style={styles.manualRampShade} />

                <View style={styles.manualRampHeightPanel}>
                  <Text style={styles.manualSliderTitle}>Ramp Height</Text>
                  <Text style={styles.manualSliderValue}>
                    {rampHeight ? Number(rampHeight).toFixed(useMetric ? 1 : 0) : '23'} {distanceUnit}
                  </Text>
                  <View style={styles.verticalSliderContainer}>
                    <VerticalSlider
                      accessibilityLabel="Ramp height"
                      minimumValue={0}
                      maximumValue={useMetric ? 10 : 30}
                      step={useMetric ? 0.1 : 1}
                      value={Math.min(
                        useMetric ? 10 : 30,
                        Math.max(0, Number.parseFloat(rampHeight) || 0)
                      )}
                      onValueChange={(value) =>
                        setRampHeight(value.toFixed(useMetric ? 1 : 0))
                      }
                      testID="rampHeight-overview-slider"
                    />
                  </View>
                </View>

                <View style={styles.manualGapPanel}>
                  <Text style={styles.manualSliderTitle}>Gap Distance</Text>
                  <Text style={styles.manualGapValue}>
                    {gapDistance ? Number(gapDistance).toFixed(useMetric ? 1 : 0) : '23'} {distanceUnit}
                  </Text>
                  <Slider
                    accessibilityLabel="Gap distance"
                    minimumValue={0}
                    maximumValue={useMetric ? 30 : 100}
                    step={useMetric ? 0.1 : 1}
                    value={Math.min(
                      useMetric ? 30 : 100,
                      Math.max(0, Number.parseFloat(gapDistance) || 0)
                    )}
                    onValueChange={(value) =>
                      setGapDistance(value.toFixed(useMetric ? 1 : 0))
                    }
                    minimumTrackTintColor="#D4F66E"
                    maximumTrackTintColor="#35515A"
                    thumbTintColor="#D4F66E"
                    thumbSize={28}
                    style={styles.manualHorizontalSlider}
                    testID="gapDistance-overview-slider"
                  />
                </View>

                <View style={styles.manualLandingPanel}>
                  <Text style={styles.manualSliderTitle}>Landing</Text>
                  <Text style={styles.manualSliderValue}>
                    {landingHeight
                      ? `${Number(landingHeight) > 0 ? '+' : ''}${Number(landingHeight).toFixed(useMetric ? 1 : 0)}`
                      : '23'} {distanceUnit}
                  </Text>
                  <View style={styles.verticalSliderContainer}>
                    <VerticalSlider
                      accessibilityLabel="Landing height difference"
                      minimumValue={useMetric ? -10 : -30}
                      maximumValue={useMetric ? 10 : 30}
                      step={useMetric ? 0.1 : 1}
                      value={Math.min(
                        useMetric ? 10 : 30,
                        Math.max(
                          useMetric ? -10 : -30,
                            Number.parseFloat(landingHeight) || 0
                        )
                      )}
                      onValueChange={(value) =>
                        setLandingHeight(value.toFixed(useMetric ? 1 : 0))
                      }
                      testID="landingHeight-overview-slider"
                    />
                  </View>
                </View>
              </ImageBackground>

              <View style={styles.manualOverviewActions}>
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={clearForm}
                  style={styles.inputWizardResetButton}
                >
                  <Ionicons name="refresh" size={16} color="#A8B5C4" />
                  <Text style={styles.inputWizardResetText}>Reset Fields</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Next, enter ramp angle"
                  onPress={() => setInputStep(3)}
                  disabled={isLoading}
                  style={styles.manualNextButton}
                >
                  <Text style={styles.inputWizardNextText}>Next</Text>
                  <Ionicons name="arrow-forward" size={20} color="#D4F66E" />
                </TouchableOpacity>
              </View>
            </View>
          ) : (
          <View style={styles.inputWizard}>
              <View style={styles.inputWizardProgress}>
                <Text style={styles.inputWizardStepText}>
                  Step {inputStep + 1} of {inputSteps.length}
                </Text>
                <View
                  accessibilityRole="progressbar"
                  accessibilityValue={{ min: 1, max: inputSteps.length, now: inputStep + 1 }}
                  style={styles.inputWizardProgressTrack}
                >
                  <View
                    style={[
                      styles.inputWizardProgressFill,
                      { width: `${((inputStep + 1) / inputSteps.length) * 100}%` },
                    ]}
                  />
                </View>
              </View>

              <View
                style={[
                  styles.inputWizardCard,
                  isSliderStep && styles.inputSliderCard,
                ]}
              >
                <Ionicons name={currentInputStep.icon} size={30} color="#A6D608" />
                <Text style={styles.inputWizardTitle}>{currentInputStep.title}</Text>
                {!isSliderStep && (
                  <Text style={styles.inputWizardDescription}>
                    {currentInputStep.required ? 'Required for your calculation' : 'Optional'}
                  </Text>
                )}
                <Text style={styles.inputWizardLabel}>
                  {currentInputStep.label}
                  {currentInputStep.required && <Text style={styles.required}> *</Text>}
                </Text>
                {currentSlider ? (
                  <View style={styles.inputSliderContainer}>
                    <Text style={styles.inputSliderValue}>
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
                          maximumTrackTintColor="#35515A"
                          maximumValue={currentSlider.max}
                          minimumTrackTintColor="#A6D608"
                          minimumValue={currentSlider.min}
                          onValueChange={currentSlider.onValueChange}
                          step={currentSlider.step}
                          style={styles.inputSlider}
                          testID={`${currentInputStep.key}-slider`}
                          thumbSize={28}
                          thumbTintColor="#D4F66E"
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
                      {isGapDistanceStep && (
                        <TouchableOpacity
                          accessibilityRole="button"
                          accessibilityLabel="Submit jump calculation"
                          onPress={() => void calculateSpeed()}
                          disabled={isLoading}
                          style={[styles.inputWizardNextButton, styles.gapSliderSubmitButton]}
                        >
                          {isLoading ? (
                            <ActivityIndicator color="#07111E" />
                          ) : (
                            <>
                              <Text style={styles.inputWizardNextText}>Calculate</Text>
                              <Ionicons name="calculator" size={20} color="#D4F66E" />
                            </>
                          )}
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                ) : (
                  <TextInput
                    key={currentInputStep.key}
                    accessibilityLabel={currentInputStep.label}
                    style={[
                      styles.inputWizardInput,
                      focusedField === currentInputStep.key && styles.inputFocused,
                    ]}
                    value={currentInputStep.value}
                    onChangeText={currentInputStep.onChangeText}
                    onFocus={() => setFocusedField(currentInputStep.key)}
                    onBlur={() => setFocusedField(null)}
                    placeholder={currentInputStep.placeholder}
                    placeholderTextColor="#9AADB0"
                    keyboardType={currentInputStep.keyboardType}
                    returnKeyType="done"
                    autoFocus
                  />
                )}
                {!!currentInputStep.helperText && (
                  <Text style={styles.inputWizardHelper}>{currentInputStep.helperText}</Text>
                )}
              </View>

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
                    <Ionicons name="arrow-back" size={18} color="#C2D0CE" />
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
                  <Ionicons name="refresh" size={16} color="#A8B5C4" />
                  <Text style={styles.inputWizardResetText}>Reset Fields</Text>
                </TouchableOpacity>
              </View>

              {!isGapDistanceStep && (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={
                    isFinalInputStep ? 'Calculate jump and show results' : 'Next input'
                  }
                  onPress={isFinalInputStep ? () => void calculateSpeed() : advanceInputStep}
                  disabled={isLoading}
                  style={styles.inputWizardNextButton}
                >
                  {isLoading ? (
                    <ActivityIndicator color="#07111E" />
                  ) : (
                    <>
                      <Text style={styles.inputWizardNextText}>
                        {isFinalInputStep ? 'Calculate' : 'Next'}
                      </Text>
                      <Ionicons
                        name={isFinalInputStep ? 'calculator' : 'arrow-forward'}
                        size={20}
                        color="#D4F66E"
                      />
                    </>
                  )}
                </TouchableOpacity>
              )}
          </View>
          )}

          {/* Results page */}
          <Modal
            visible={showResultsPage && result !== null}
            animationType="slide"
            presentationStyle="fullScreen"
            onRequestClose={() => {
              stopPacing();
              setShowResultsPage(false);
              setResult(null);
            }}
          >
            <SafeAreaView style={styles.resultsPage}>
              <View style={styles.resultsPageHeader}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Back to jump calculator"
                  onPress={() => {
                    stopPacing();
                    setShowResultsPage(false);
                    setResult(null);
                  }}
                  style={styles.resultsBackButton}
                >
                  <Ionicons name="arrow-back" size={22} color="#F5FAF8" />
                </TouchableOpacity>
                <Image
                  source={require('../../assets/images/wreckless-results-logo.jpeg')}
                  style={styles.resultsPageLogo}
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
                  <Ionicons name="checkmark-circle" size={22} color="#8BD6A7" /> Results
                </Text>
                <View style={styles.resultActions}>
                  <TouchableOpacity onPress={handleQuickShare} style={styles.actionButton}>
                    <Ionicons name="share-social" size={20} color="#82B6FF" />
                  </TouchableOpacity>
                  <TouchableOpacity onPress={openSaveModal} style={styles.actionButton}>
                    <Ionicons name="bookmark" size={20} color="#A6D608" />
                  </TouchableOpacity>
                </View>
              </View>

              {/* Trajectory Visualization */}
              {renderTrajectory()}
              <View style={styles.resultsControlsRow}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={isPacingActive ? 'Stop speed guidance' : 'Start speed guidance'}
                  accessibilityHint="Compares your live GPS speed with this calculation."
                  onPress={() => {
                    if (isPacingActive) {
                      stopPacing();
                    } else {
                      void startPacing();
                    }
                  }}
                  style={styles.pacingButton}
                >
                  <Ionicons
                    name={isPacingActive ? 'volume-mute' : 'volume-high'}
                    size={22}
                    color="#07111E"
                  />
                  <Text style={styles.pacingButtonText}>Speed Guidance</Text>
                </TouchableOpacity>
              </View>
              <View style={styles.pacingSection}>
                {!!pacingStatus && (
                  <View style={styles.pacingStatusRow}>
                    <View style={styles.pacingStatusCopy}>
                      <Text style={styles.pacingStatusText}>
                        {pacingStatus || 'Waiting for GPS speed…'}
                      </Text>
                      <Text style={styles.pacingSpeedText}>
                        {pacingSpeed === null ? '—' : pacingSpeed.toFixed(1)} {speedUnit}
                      </Text>
                    </View>
                  </View>
                )}
                <Text style={styles.pacingDisclaimer}>
                  Keep the app open for live GPS updates. GPS can lag; this is only an estimate, not a safety or go/no-go signal. Ride only on a closed course with qualified supervision, and never use audio that blocks awareness of hazards.
                </Text>
              </View>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ expanded: showBreakdown }}
                onPress={() => setShowBreakdown((visible) => !visible)}
                style={styles.breakdownButton}
              >
                <Ionicons name={showBreakdown ? 'chevron-up' : 'analytics'} size={20} color="#07111E" />
                <Text style={styles.breakdownButtonText}>
                  {showBreakdown ? 'Hide Breakdown' : 'Break Down'}
                </Text>
              </TouchableOpacity>

              {showBreakdown && (
                <View style={styles.statsGrid}>
                  <View style={styles.statCard}>
                    <Ionicons name="speedometer" size={20} color="#D4F66E" />
                    <Text style={styles.statValue}>
                      {useMetric ? result.required_speed_kph : result.required_speed_mph} {speedUnit}
                    </Text>
                    <Text style={styles.statLabel}>Required Speed</Text>
                  </View>
                  <View style={styles.statCard}>
                    <Ionicons name="shield-checkmark" size={20} color="#D4F66E" />
                    <Text style={styles.statValue}>
                      {useMetric ? result.safety_speed_kph : result.safety_speed_mph} {speedUnit}
                    </Text>
                    <Text style={styles.statLabel}>Recommended Speed</Text>
                  </View>
                  <View style={styles.statCard}>
                    <Ionicons name="arrow-up" size={20} color="#B79CFF" />
                    <Text style={styles.statValue}>
                      {useMetric ? result.max_height_meters : result.max_height_feet}
                      {useMetric ? 'm' : 'ft'}
                    </Text>
                    <Text style={styles.statLabel}>Max Height</Text>
                  </View>
                  <View style={styles.statCard}>
                    <Ionicons name="arrow-down" size={20} color="#FF7A86" />
                    <Text style={styles.statValue}>
                      {useMetric ? result.landing_velocity_kph : result.landing_velocity_mph}
                      {speedUnit}
                    </Text>
                    <Text style={styles.statLabel}>Landing Speed</Text>
                  </View>
                  <View style={styles.statCard}>
                    <Ionicons name="fitness" size={20} color="#8BD6A7" />
                    <Text style={styles.statValue}>
                      {useMetric ? result.total_weight_kg : result.total_weight_lbs}
                      {weightUnit}
                    </Text>
                    <Text style={styles.statLabel}>Total Weight</Text>
                  </View>
                  <View style={styles.statCard}>
                    <Ionicons name="time" size={20} color="#82B6FF" />
                    <Text style={styles.statValue}>{result.flight_time_seconds}s</Text>
                    <Text style={styles.statLabel}>Flight Time</Text>
                  </View>
                </View>
              )}

              {/* Warnings */}
              {result.warnings && result.warnings.length > 0 && (
                <View style={styles.warningsContainer}>
                  <Text style={styles.warningsTitle}>
                    <Ionicons name="warning" size={18} color="#E8B86D" /> Safety Warnings
                  </Text>
                  {result.warnings.map((warning, index) => (
                    <Text key={index} style={styles.warningText}>
                      {warning}
                    </Text>
                  ))}
                </View>
              )}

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
                    <Ionicons name="alert-circle" size={24} color="#F5FAF8" />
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
                      <ActivityIndicator color="#000000" />
                    ) : (
                      <>
                        <Ionicons name="heart" size={24} color="#07111E" />
                        <Text style={styles.alertRidersButtonText}>Alert Nearby Riders</Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            </SafeAreaView>
          </Modal>
        </ScrollView>
        </View>

        {inputMethod === 'measure' && (
          <View style={styles.measureContent}>
            <Suspense fallback={<ActivityIndicator color="#A6D608" />}>
              <MeasureScreen
                ref={measureScreenRef}
                onUseMeasurements={applyMeasurements}
                onCompleteMeasurements={completeMeasurements}
              />
            </Suspense>
          </View>
        )}
        <View style={styles.disclaimerFooter}>
          <Ionicons name="information-circle" size={16} color="#A6D608" />
          <Text style={styles.disclaimerText}>
            Physics estimates assume ideal conditions. Wind, terrain, setup, and rider technique affect real jumps. Always ride within your limits.
          </Text>
        </View>
      </KeyboardAvoidingView>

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
                <Ionicons name="close" size={24} color="#F5FAF8" />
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
                  placeholderTextColor="#9AADB0"
                />
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.label}>Description <Text style={styles.optional}>(optional)</Text></Text>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  value={saveDescription}
                  onChangeText={setSaveDescription}
                  placeholder="Add notes about this jump..."
                  placeholderTextColor="#9AADB0"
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
                  color="#A6D608"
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
                  color="#A6D608"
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
                  <ActivityIndicator color="#000000" />
                ) : (
                  <>
                    <Ionicons name="bookmark" size={20} color="#000000" />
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
            <Ionicons name="alert-circle" size={40} color="#FF7A86" style={styles.confirmModalIcon} />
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
                <Ionicons name="call" size={18} color="#F5FAF8" />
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
            <Ionicons name="heart" size={40} color="#8BD6A7" style={styles.confirmModalIcon} />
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
                <Ionicons name="send" size={18} color="#F5FAF8" />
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
    backgroundColor: 'transparent',
  },
  keyboardView: {
    flex: 1,
  },
  sloganHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 68,
    paddingVertical: 4,
    paddingHorizontal: 10,
    backgroundColor: 'transparent',
  },
  compactSloganHeader: {
    minHeight: 58,
    paddingHorizontal: 8,
  },
  sloganCopy: {
    flex: 1,
    alignItems: 'flex-start',
  },
  headerLogo: {
    width: 210,
    height: 60,
  },
  compactHeaderLogo: {
    width: 180,
    height: 52,
  },
  instructionsButton: {
    width: 36,
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
    shadowColor: '#A6D608',
    shadowOpacity: 0.55,
    shadowRadius: 8,
  },
  sloganFirstLine: {
    color: '#F5FAF8',
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'left',
  },
  brandName: {
    color: '#A6D608',
  },
  manualOverviewHeaderHidden: {
    display: 'none',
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
    color: '#aebbc4',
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
    color: '#D4F66E',
    textShadowColor: '#A6D608',
    textShadowRadius: 10,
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
    paddingBottom: 16,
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
    opacity: 0.34,
  },
  title: {
    fontSize: 26,
    fontWeight: 'bold',
    color: '#F5FAF8',
    marginTop: 12,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    color: '#C2D0CE',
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
    color: '#aebbc4',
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
    color: '#aebbc4',
    fontFamily: 'TekoBold',
    fontSize: 17,
    fontStyle: 'italic',
  },
  compactToggleText: {
    fontSize: 15,
  },
  toggleTextActive: {
    color: '#D4F66E',
    textShadowColor: '#A6D608',
    textShadowRadius: 8,
  },
  formContainer: {
    gap: 10,
    marginBottom: 6,
  },
  manualOverview: {
    flex: 1,
    gap: 12,
    paddingVertical: 8,
    overflow: 'hidden',
    borderRadius: 12,
  },
  manualRampPhoto: {
    flex: 1,
    minHeight: 430,
    borderRadius: 12,
    overflow: 'hidden',
  },
  manualRampPhotoImage: {
    borderRadius: 12,
  },
  manualRampShade: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(5, 12, 16, 0.18)',
  },
  manualRampHeightPanel: {
    position: 'absolute',
    left: 10,
    top: 18,
    width: 112,
    minHeight: 300,
    alignItems: 'center',
    paddingTop: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(8, 17, 22, 0.82)',
  },
  verticalSliderContainer: {
    width: 112,
    height: 220,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verticalSliderTrackArea: {
    width: '100%',
    height: 220,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verticalSliderTrack: {
    position: 'relative',
    width: 8,
    height: 180,
    borderRadius: 4,
    backgroundColor: '#35515A',
  },
  verticalSliderFill: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 4,
    backgroundColor: '#D4F66E',
  },
  verticalSliderThumb: {
    position: 'absolute',
    left: -10,
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#F3FFB0',
    backgroundColor: '#D4F66E',
    transform: [{ translateY: 14 }],
  },
  manualGapPanel: {
    position: 'absolute',
    left: 126,
    right: 126,
    top: 18,
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 4,
    borderRadius: 12,
    backgroundColor: 'rgba(8, 17, 22, 0.88)',
  },
  manualHorizontalSlider: {
    width: '100%',
    minHeight: 44,
  },
  manualLandingPanel: {
    position: 'absolute',
    right: 10,
    top: 18,
    width: 112,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(8, 17, 22, 0.82)',
  },
  manualSliderTitle: {
    color: '#0B1118',
    fontFamily: 'TekoBold',
    fontSize: 26,
    fontStyle: 'italic',
    textShadowColor: '#FFFFFF',
    textShadowRadius: 3,
  },
  manualSliderValue: {
    color: '#0B1118',
    fontFamily: 'TekoBold',
    fontSize: 28,
    fontStyle: 'italic',
    textAlign: 'center',
    textShadowColor: '#FFFFFF',
    textShadowRadius: 4,
  },
  manualGapValue: {
    color: '#0B1118',
    fontFamily: 'TekoBold',
    fontSize: 30,
    fontStyle: 'italic',
    textAlign: 'center',
    textShadowColor: '#FFFFFF',
    textShadowRadius: 4,
  },
  manualSlider: {
    width: '100%',
    minHeight: 44,
  },
  manualOverviewActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    zIndex: 3,
    backgroundColor: '#081116',
    marginHorizontal: -8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderTopWidth: 2,
    borderTopColor: '#A6D608',
  },
  manualNextButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minWidth: 150,
    minHeight: 56,
    borderRadius: 12,
    backgroundColor: '#A6D608',
    borderWidth: 2,
    borderTopColor: '#DFFF64',
    borderBottomColor: '#607900',
    borderLeftColor: '#8FB200',
    borderRightColor: '#8FB200',
  },
  inputWizard: {
    flex: 1,
    gap: 10,
    paddingTop: 6,
    paddingBottom: 16,
  },
  inputWizardProgress: {
    gap: 8,
  },
  inputWizardStepText: {
    color: '#c2d1d8',
    fontFamily: 'TekoBold',
    fontSize: 17,
    fontStyle: 'italic',
    letterSpacing: 0.8,
    textAlign: 'center',
  },
  inputWizardProgressTrack: {
    height: 4,
    overflow: 'hidden',
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  inputWizardProgressFill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: '#b7d82b',
    shadowColor: '#b7d82b',
    shadowOpacity: 0.8,
    shadowRadius: 6,
  },
  inputWizardCard: {
    flex: 1,
    minHeight: 250,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'transparent',
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  inputSliderCard: {
    minHeight: 0,
    paddingVertical: 10,
    paddingHorizontal: 18,
  },
  inputWizardTitle: {
    marginTop: 4,
    color: '#F5FAF8',
    fontFamily: 'TekoBold',
    fontSize: 34,
    fontStyle: 'italic',
    letterSpacing: 1,
    textAlign: 'center',
  },
  inputWizardDescription: {
    marginTop: 5,
    marginBottom: 26,
    color: '#98acb4',
    fontFamily: 'TekoBold',
    fontSize: 16,
    fontStyle: 'italic',
  },
  inputWizardLabel: {
    alignSelf: 'stretch',
    marginBottom: 8,
    color: '#d5e2e7',
    fontFamily: 'TekoBold',
    fontSize: 19,
    fontStyle: 'italic',
    letterSpacing: 0.5,
  },
  inputWizardInput: {
    alignSelf: 'stretch',
    minHeight: 60,
    backgroundColor: '#071019',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontFamily: 'TekoBold',
    fontSize: 34,
    fontStyle: 'italic',
    color: '#dff8ff',
    textAlign: 'center',
    borderWidth: 2,
    borderTopColor: '#73dfff',
    borderBottomColor: '#b7d82b',
    borderLeftColor: '#3b89a4',
    borderRightColor: '#3b89a4',
    shadowColor: '#00d8ff',
    shadowOpacity: 0.18,
    shadowRadius: 8,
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
    color: '#dff56b',
    fontFamily: 'TekoBold',
    fontSize: 44,
    fontStyle: 'italic',
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  inputSlider: {
    width: '100%',
    height: 40,
  },
  inputSliderRange: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: -4,
    paddingHorizontal: 2,
  },
  inputSliderRangeText: {
    color: '#9AADB0',
    fontSize: 12,
    fontWeight: '700',
  },
  inputWizardHelper: {
    alignSelf: 'stretch',
    marginTop: 10,
    color: '#9AADB0',
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
  inputWizardSecondaryActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 42,
  },
  inputWizardBackButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingRight: 12,
  },
  inputWizardBackText: {
    color: '#C2D0CE',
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
    color: '#c3d0d5',
    fontFamily: 'TekoBold',
    fontSize: 18,
    fontStyle: 'italic',
  },
  inputWizardNextButton: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: 'transparent',
    paddingHorizontal: 18,
    paddingVertical: 10,
    marginBottom: 8,
    shadowColor: '#A6D608',
    shadowOpacity: 0.45,
    shadowRadius: 10,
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
    color: '#D4F66E',
    fontFamily: 'TekoBold',
    fontSize: 28,
    fontStyle: 'italic',
    letterSpacing: 1,
    textShadowColor: '#A6D608',
    textShadowRadius: 8,
  },
  wideFormContainer: {
    gap: 6,
  },
  detailsCard: {
    backgroundColor: '#0F1D2D',
    borderColor: '#26384B',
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
    color: '#E8EDF2',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 12,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#293849',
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
    color: '#D5DDE6',
    fontWeight: '600',
    marginBottom: 7,
  },
  wideLabel: {
    fontSize: 9,
    marginBottom: 3,
  },
  required: {
    color: '#A6D608',
  },
  optional: {
    color: '#9AADB0',
    fontSize: 12,
  },
  input: {
    backgroundColor: '#0A1522',
    borderRadius: 10,
    paddingHorizontal: 13,
    paddingVertical: 12,
    fontSize: 16,
    color: '#F3F6F9',
    borderWidth: 1,
    borderColor: '#344357',
  },
  wideInput: {
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 6,
    fontSize: 12,
  },
  inputFocused: {
    borderColor: '#A6D608',
    shadowColor: '#A6D608',
    shadowOpacity: 0.42,
    shadowRadius: 7,
    elevation: 3,
  },
  requiredInput: {
    borderColor: '#A6D608',
    shadowColor: '#A6D608',
    shadowOpacity: 0.22,
    shadowRadius: 5,
    elevation: 2,
  },
  helperText: {
    color: '#8D9BAD',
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
    backgroundColor: '#A6D608',
    borderRadius: 7,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: '#A6D608',
    shadowOpacity: 0.48,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
  },
  calculateButtonText: {
    color: '#07111E',
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 0.4,
    flexShrink: 1,
    textAlign: 'center',
  },
  clearButton: {
    flex: 1,
    backgroundColor: '#182331',
    borderRadius: 7,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: '#354254',
  },
  clearButtonText: {
    color: '#A8B5C4',
    fontSize: 17,
    fontWeight: '700',
    flexShrink: 1,
    textAlign: 'center',
  },
  resultsContainer: {
    backgroundColor: '#000000',
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
  },
  resultsPage: {
    flex: 1,
    backgroundColor: '#000000',
  },
  resultsPageHeader: {
    minHeight: 108,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    backgroundColor: '#000000',
    borderBottomWidth: 1,
    borderBottomColor: '#35515A',
  },
  resultsPageLogo: {
    width: 170,
    height: 95,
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
  resultsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  resultsTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#F5FAF8',
  },
  resultActions: {
    flexDirection: 'row',
    gap: 12,
  },
  actionButton: {
    padding: 8,
    backgroundColor: 'rgba(29, 51, 58, 0.84)',
    borderRadius: 8,
  },
  trajectoryContainer: {
    backgroundColor: '#000000',
    borderWidth: 1,
    borderColor: '#35515A',
    borderRadius: 16,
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
    color: '#F5FAF8',
  },
  simulationSpeedPanel: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginBottom: 10,
  },
  simulationSpeedCard: {
    flex: 1,
    minHeight: 74,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#A6D608',
  },
  simulationSpeedLabel: {
    color: '#07111E',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.4,
    textAlign: 'center',
  },
  simulationSpeedValue: {
    marginTop: 3,
    color: '#07111E',
    fontSize: 24,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  simulationSpeedUnit: {
    color: '#07111E',
    fontSize: 13,
    fontWeight: '700',
  },
  replayButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  replayText: {
    color: '#A6D608',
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
    backgroundColor: '#193138',
  },
  simulationIndicator: {
    width: 7,
    height: 7,
    marginRight: 7,
    borderRadius: 4,
    backgroundColor: '#A6D608',
  },
  simulationReadoutText: {
    color: '#D4F66E',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  simulationReadoutValue: {
    flex: 1,
    color: '#C2D0CE',
    fontSize: 11,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  simulationDisclaimer: {
    color: '#9AADB0',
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
    backgroundColor: '#A6D608',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  logSimulatedJumpDisabled: {
    opacity: 0.6,
  },
  logSimulatedJumpButtonText: {
    color: '#07111E',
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
    color: '#9AADB0',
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
    color: '#C2D0CE',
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
    backgroundColor: '#FF5A00',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    shadowColor: '#FF5A00',
    shadowOpacity: 0.9,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
  },
  pacingButtonText: {
    flexShrink: 1,
    color: '#07111E',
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
    borderTopColor: '#405C65',
  },
  pacingStatusCopy: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  pacingStatusText: {
    color: '#A6D608',
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
  },
  pacingSpeedText: {
    color: '#F5FAF8',
    fontSize: 15,
    fontWeight: '700',
  },
  pacingDisclaimer: {
    color: '#E8B86D',
    fontSize: 11,
    lineHeight: 16,
    marginTop: 12,
  },
  breakdownButton: {
    minHeight: 48,
    marginBottom: 12,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: '#A6D608',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  breakdownButtonText: {
    color: '#07111E',
    fontSize: 18,
    fontWeight: '900',
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 12,
  },
  statCard: {
    backgroundColor: 'rgba(29, 51, 58, 0.78)',
    borderRadius: 12,
    padding: 12,
    width: '47%',
    alignItems: 'center',
  },
  statValue: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#F5FAF8',
    marginTop: 8,
  },
  statLabel: {
    fontSize: 12,
    color: '#C2D0CE',
    marginTop: 4,
  },
  warningsContainer: {
    backgroundColor: 'rgba(232, 184, 109, 0.1)',
    borderRadius: 12,
    padding: 16,
    marginTop: 16,
    borderWidth: 1,
    borderColor: 'rgba(232, 184, 109, 0.3)',
  },
  warningsTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#E8B86D',
    marginBottom: 12,
  },
  warningText: {
    fontSize: 13,
    color: '#F2D39A',
    marginBottom: 8,
    lineHeight: 18,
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
    backgroundColor: '#0A1522',
    borderTopWidth: 2,
    borderTopColor: '#31566A',
    paddingHorizontal: 16,
    paddingVertical: 9,
    gap: 8,
  },
  disclaimerText: {
    flex: 1,
    fontSize: 10,
    color: '#9AA8B8',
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
    borderTopColor: '#35515A',
  },
  emergencyActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  callHelpButton: {
    backgroundColor: '#FF1744',
    borderWidth: 3,
    borderColor: '#FFD6DF',
    shadowColor: '#FF1744',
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
    color: '#FFFFFF',
    textShadowColor: '#8B001B',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 8,
    fontSize: 18,
    fontWeight: 'bold',
    textAlign: 'center',
    flexShrink: 1,
  },
  alertRidersButton: {
    backgroundColor: '#B7FF00',
    borderWidth: 2,
    borderColor: '#E1FF8A',
    shadowColor: '#A6D608',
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
    color: '#07111E',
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
    backgroundColor: '#1B3038',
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
    color: '#F5FAF8',
    marginBottom: 12,
    textAlign: 'center',
  },
  confirmModalBody: {
    fontSize: 14,
    color: '#CED9D6',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 8,
  },
  confirmModalDisclaimer: {
    fontSize: 12,
    color: '#E8B86D',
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
    backgroundColor: '#28434B',
    borderRadius: 12,
    padding: 16,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmModalCancelText: {
    color: '#F5FAF8',
    fontSize: 18,
    fontWeight: '600',
    textAlign: 'center',
  },
  confirmModalCallButton: {
    flex: 1,
    backgroundColor: '#FF7A86',
    borderRadius: 12,
    padding: 16,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  confirmModalCallText: {
    color: '#F5FAF8',
    fontSize: 18,
    fontWeight: 'bold',
    flexShrink: 1,
    textAlign: 'center',
  },
  confirmModalAlertButton: {
    flex: 1,
    backgroundColor: '#267A58',
    borderRadius: 12,
    padding: 16,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  confirmModalAlertText: {
    color: '#F5FAF8',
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
    backgroundColor: '#1B3038',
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
    borderBottomColor: '#405C65',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#F5FAF8',
  },
  modalBody: {
    padding: 20,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    backgroundColor: '#28434B',
    borderRadius: 12,
    marginBottom: 12,
    gap: 12,
  },
  optionContent: {
    flex: 1,
  },
  optionTitle: {
    fontSize: 16,
    color: '#F5FAF8',
    fontWeight: '600',
  },
  optionSubtitle: {
    fontSize: 12,
    color: '#C2D0CE',
    marginTop: 2,
  },
  saveButton: {
    backgroundColor: '#A6D608',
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
    color: '#000000',
    fontSize: 20,
    fontWeight: '600',
    flexShrink: 1,
    textAlign: 'center',
  },
});
