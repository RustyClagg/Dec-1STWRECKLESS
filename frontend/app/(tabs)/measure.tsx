import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  Alert,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { Accelerometer } from 'expo-sensors';
import * as ImagePicker from 'expo-image-picker';
import Svg, { Circle, Line } from 'react-native-svg';
import { useAppCanvasDimensions } from '@/lib/appCanvas';
import { RACING_THEME, RACING_FONT } from '@/lib/appTheme';

// Temporary: on the web preview, Next works without a measurement so every step can be viewed.
const PREVIEW_NEXT = Platform.OS === 'web';
import {
  AccessibilityModeButton,
  AccessibilityText as Text,
} from '@/lib/accessibilityMode';

const CREDIT_CARD_WIDTH_INCHES = 3.37;

interface MeasurementPoint {
  x: number;
  y: number;
}

export interface Measurements {
  rampAngle: number | null;
  rampHeight: number | null;
  gapDistance: number | null;
  landingHeight: number | null;
}

type MeasurementMode = 'card' | 'rampHeight' | 'gap' | 'landing' | null;

export interface MeasureScreenHandle {
  stopAngleMeasurement: () => void;
}

interface MeasureScreenProps {
  onUseMeasurements?: (measurements: Measurements) => void;
  onCompleteMeasurements?: (measurements: Measurements) => void;
  showAccessibilityToggle?: boolean;
}

const MeasureScreen = forwardRef<MeasureScreenHandle, MeasureScreenProps>(
  function MeasureScreen(
    { onUseMeasurements, onCompleteMeasurements, showAccessibilityToggle = true },
    ref
  ) {
  const { width, height } = useAppCanvasDimensions();
    const isCompactPhone = Math.min(width, height) <= 430;
    const photoContentWidth = Math.max(0, width - (isCompactPhone ? 36 : 64));

    const [step, setStep] = useState(0);
    const [isCalibrating, setIsCalibrating] = useState(false);
    const [currentAngle, setCurrentAngle] = useState<number | null>(null);
    const [subscription, setSubscription] = useState<any>(null);
    const [angleStable, setAngleStable] = useState(false);
    const angleHistory = useRef<number[]>([]);

    const [image, setImage] = useState<string | null>(null);
    const [imageSize, setImageSize] = useState<{ width: number; height: number } | null>(null);
    const [measurementMode, setMeasurementMode] = useState<MeasurementMode>(null);
    const [cardPoints, setCardPoints] = useState<MeasurementPoint[]>([]);
    const [measurePoints, setMeasurePoints] = useState<MeasurementPoint[]>([]);
    const [pixelsPerInch, setPixelsPerInch] = useState<number | null>(null);

    const [measurements, setMeasurements] = useState<Measurements>({
      rampAngle: null,
      rampHeight: null,
      gapDistance: null,
      landingHeight: null,
    });

    const stepDetails = [
      {
        title: 'Ramp Angle',
        shortTitle: 'Angle',
        icon: 'analytics' as const,
        instruction: 'Place your phone flat on the ramp surface.',
      },
      {
        title: 'Ramp Height',
        shortTitle: 'Height',
        icon: 'arrow-up' as const,
        instruction: 'Tap the bottom, then the top of the ramp.',
      },
      {
        title: 'Gap Distance',
        shortTitle: 'Gap',
        icon: 'resize' as const,
        instruction: 'Tap the takeoff edge, then the landing edge.',
      },
      {
        title: 'Landing Height',
        shortTitle: 'Landing',
        icon: 'arrow-down' as const,
        instruction: 'Tap the landing top and bottom reference points.',
      },
    ];

    const startAngleMeasurement = () => {
      setIsCalibrating(true);
      setAngleStable(false);
      angleHistory.current = [];
      Accelerometer.setUpdateInterval(100);

      const sub = Accelerometer.addListener((data) => {
        const pitch = Math.atan2(data.y, Math.sqrt(data.x * data.x + data.z * data.z)) * (180 / Math.PI);
        const angle = Math.abs(pitch);
        angleHistory.current.push(angle);
        if (angleHistory.current.length > 20) angleHistory.current.shift();

        if (angleHistory.current.length >= 10) {
          const avg = angleHistory.current.reduce((sum, value) => sum + value, 0) / angleHistory.current.length;
          const variance =
            angleHistory.current.reduce((sum, value) => sum + Math.pow(value - avg, 2), 0) /
            angleHistory.current.length;
          setCurrentAngle(Math.round(avg * 10) / 10);
          setAngleStable(variance < 1);
        }
      });
      setSubscription(sub);
    };

    const stopAngleMeasurement = useCallback(() => {
      if (subscription) {
        subscription.remove();
        setSubscription(null);
      }
      setIsCalibrating(false);
    }, [subscription]);

    useImperativeHandle(ref, () => ({ stopAngleMeasurement }), [stopAngleMeasurement]);

    useEffect(() => {
      return () => {
        if (subscription) subscription.remove();
      };
    }, [subscription]);

    const pickImage = async () => {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission required', 'Camera access is needed to measure the jump.');
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 0.8,
        allowsEditing: false,
      });

      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        setImage(asset.uri);
        setImageSize({ width: asset.width, height: asset.height });
        setCardPoints([]);
        setMeasurePoints([]);
        setPixelsPerInch(null);
        setMeasurementMode('card');
      }
    };

    const distanceModeForStep = (): Exclude<MeasurementMode, 'card' | null> => {
      if (step === 1) return 'rampHeight';
      if (step === 2) return 'gap';
      return 'landing';
    };

    const handleImagePress = (event: any) => {
      if (!measurementMode || !imageSize) return;
      const point = { x: event.nativeEvent.locationX, y: event.nativeEvent.locationY };

      if (measurementMode === 'card') {
        if (cardPoints.length >= 2) return;
        const nextCardPoints = [...cardPoints, point];
        setCardPoints(nextCardPoints);

        if (nextCardPoints.length === 2) {
          const dx = nextCardPoints[1].x - nextCardPoints[0].x;
          const dy = nextCardPoints[1].y - nextCardPoints[0].y;
          const pixelDistance = Math.sqrt(dx * dx + dy * dy);
          setPixelsPerInch(pixelDistance / CREDIT_CARD_WIDTH_INCHES);
          setMeasurementMode(distanceModeForStep());
        }
        return;
      }

      if (measurePoints.length >= 2 || !pixelsPerInch) return;
      const nextMeasurePoints = [...measurePoints, point];
      setMeasurePoints(nextMeasurePoints);

      if (nextMeasurePoints.length === 2) {
        const dx = nextMeasurePoints[1].x - nextMeasurePoints[0].x;
        const dy = nextMeasurePoints[1].y - nextMeasurePoints[0].y;
        const feet = (Math.sqrt(dx * dx + dy * dy) / pixelsPerInch) / 12;
        const roundedFeet = Math.round(feet * 10) / 10;

        setMeasurements((previous) => {
          if (measurementMode === 'rampHeight') return { ...previous, rampHeight: roundedFeet };
          if (measurementMode === 'gap') return { ...previous, gapDistance: roundedFeet };
          return { ...previous, landingHeight: roundedFeet };
        });
        setMeasurePoints([]);
      }
    };

    const confirmAngle = () => {
      if (currentAngle === null) return;
      setMeasurements((previous) => ({ ...previous, rampAngle: currentAngle }));
      stopAngleMeasurement();
      setStep(1);
    };

    const resetPhoto = () => {
      setImage(null);
      setImageSize(null);
      setCardPoints([]);
      setMeasurePoints([]);
      setPixelsPerInch(null);
      setMeasurementMode(null);
    };

    const hasCurrentValue = () => {
      if (step === 0) return measurements.rampAngle !== null;
      if (step === 1) return measurements.rampHeight !== null;
      if (step === 2) return measurements.gapDistance !== null;
      return measurements.landingHeight !== null;
    };

    const canGoNext = () => hasCurrentValue() || (PREVIEW_NEXT && step < 3);

    const nextStep = () => {
      if (!canGoNext()) return;
      if (step < 3) {
        setMeasurePoints([]);
        setStep(step + 1);
        setMeasurementMode(pixelsPerInch ? (step === 1 ? 'gap' : 'landing') : null);
        return;
      }
      if (onCompleteMeasurements) {
        onCompleteMeasurements(measurements);
      } else {
        onUseMeasurements?.(measurements);
      }
    };

    const backStep = () => {
      setMeasurePoints([]);
      setStep((previous) => Math.max(0, previous - 1));
    };

    const renderOverlay = () => {
      if (!imageSize) return null;
      const displayHeight = (photoContentWidth / imageSize.width) * imageSize.height;

      return (
        <Svg width={photoContentWidth} height={displayHeight} style={styles.svgOverlay}>
          {cardPoints.map((point, index) => (
            <Circle key={`card-${index}`} cx={point.x} cy={point.y} r={8} fill={RACING_THEME.accent} stroke={RACING_THEME.text} strokeWidth={2} />
          ))}
          {cardPoints.length === 2 && (
            <Line x1={cardPoints[0].x} y1={cardPoints[0].y} x2={cardPoints[1].x} y2={cardPoints[1].y} stroke={RACING_THEME.accent} strokeWidth={3} />
          )}
          {measurePoints.map((point, index) => (
            <Circle key={`point-${index}`} cx={point.x} cy={point.y} r={8} fill={RACING_THEME.primary} stroke={RACING_THEME.text} strokeWidth={2} />
          ))}
          {measurePoints.length === 2 && (
            <Line x1={measurePoints[0].x} y1={measurePoints[0].y} x2={measurePoints[1].x} y2={measurePoints[1].y} stroke={RACING_THEME.primary} strokeWidth={3} strokeDasharray="7,5" />
          )}
        </Svg>
      );
    };

    const currentValue =
      step === 0 ? measurements.rampAngle :
      step === 1 ? measurements.rampHeight :
      step === 2 ? measurements.gapDistance :
      measurements.landingHeight;

    return (
      <SafeAreaView style={styles.container}>
        <StatusBar style="light" />
        <ScrollView
          style={styles.scrollView}
          scrollEnabled={!isCompactPhone}
          contentContainerStyle={[styles.scrollContent, isCompactPhone && styles.compactScrollContent]}
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.progressHeader, isCompactPhone && styles.compactProgressHeader]}>
            <View>
              <Text style={styles.eyebrow}>MEASUREMENT SETUP</Text>
            </View>
            <View style={styles.progressHeaderActions}>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${((step + 1) / 4) * 100}%` }]} />
              </View>
              {showAccessibilityToggle && <AccessibilityModeButton />}
            </View>
          </View>

          <View style={[styles.stepRail, isCompactPhone && styles.compactStepRail]}>
            {stepDetails.map((detail, index) => {
              const complete = index === 0
                ? measurements.rampAngle !== null
                : index === 1
                  ? measurements.rampHeight !== null
                  : index === 2
                    ? measurements.gapDistance !== null
                    : measurements.landingHeight !== null;
              return (
                <View key={detail.title} style={[styles.stepItem, index === step && styles.stepItemActive]}>
                  <View style={[styles.stepDot, complete && styles.stepDotComplete]}>
                    {complete ? (
                      <Ionicons name="checkmark" size={14} color={RACING_THEME.text} />
                    ) : (
                      <Text style={styles.stepNumber}>{index + 1}</Text>
                    )}
                  </View>
                  <Text numberOfLines={1} style={[styles.stepLabel, index === step && styles.stepLabelActive]}>
                    {detail.shortTitle}
                  </Text>
                </View>
              );
            })}
          </View>

          <View style={[styles.measurementCard, isCompactPhone && styles.compactMeasurementCard]}>
            <View style={[styles.cardHeading, isCompactPhone && styles.compactCardHeading]}>
              <View style={[styles.cardIcon, isCompactPhone && styles.compactCardIcon]}>
                <Ionicons name={stepDetails[step].icon} size={24} color={RACING_THEME.text} />
              </View>
              <View style={styles.cardHeadingCopy}>
                <Text style={styles.cardTitle}>{stepDetails[step].title}</Text>
                <Text style={styles.cardInstruction}>{stepDetails[step].instruction}</Text>
              </View>
            </View>

            {step === 0 ? (
              <View style={styles.anglePage}>
                {isCalibrating ? (
                  <>
                    <View style={[styles.angleGauge, isCompactPhone && styles.compactAngleGauge]}>
                      <Text style={[styles.angleValue, isCompactPhone && styles.compactAngleValue]}>
                        {currentAngle ?? '--'}°
                      </Text>
                      <Text style={[styles.angleStatus, angleStable && styles.angleStatusStable]}>
                        {angleStable ? 'Reading is stable' : 'Hold the phone still'}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={[
                        styles.primaryButton,
                        isCompactPhone && styles.compactPrimaryButton,
                        !angleStable && styles.disabledButton,
                      ]}
                      onPress={confirmAngle}
                      disabled={!angleStable}
                      accessibilityRole="button"
                    >
                      <Ionicons name="checkmark-circle" size={22} color={RACING_THEME.text} />
                      <Text style={styles.primaryButtonText}>Confirm Angle</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.secondaryButton} onPress={stopAngleMeasurement} accessibilityRole="button">
                      <Text style={styles.secondaryButtonText}>Cancel</Text>
                    </TouchableOpacity>
                  </>
                ) : (
                  <>
                    <View style={[styles.angleGauge, isCompactPhone && styles.compactAngleGauge]}>
                      <Ionicons name="phone-portrait-outline" size={58} color={RACING_THEME.accent} />
                      <Text style={styles.angleHint}>{measurements.rampAngle !== null ? `${measurements.rampAngle}° saved` : 'Ready to measure'}</Text>
                    </View>
                    <TouchableOpacity
                      style={[
                        styles.primaryButton,
                        isCompactPhone && styles.compactPrimaryButton,
                        Platform.OS === 'web' && styles.disabledButton,
                      ]}
                      onPress={startAngleMeasurement}
                      disabled={Platform.OS === 'web'}
                      accessibilityRole="button"
                    >
                      <Ionicons name="compass" size={22} color={RACING_THEME.text} />
                      <Text style={styles.primaryButtonText}>
                        {Platform.OS === 'web' ? 'Mobile app only' : 'Measure Angle'}
                      </Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            ) : (
              <View style={styles.photoPage}>
                {!image ? (
                  <View style={[styles.emptyPhoto, isCompactPhone && styles.compactEmptyPhoto]}>
                    <View style={[styles.cameraIcon, isCompactPhone && styles.compactCameraIcon]}>
                      <Ionicons name="camera" size={34} color={RACING_THEME.accent} />
                    </View>
                    <Text style={styles.emptyPhotoTitle}>Add a jump photo</Text>
                    <Text style={[styles.emptyPhotoText, isCompactPhone && styles.compactEmptyPhotoText]}>
                      Keep a standard credit card in the frame for scale.
                    </Text>
                    <TouchableOpacity
                      style={[styles.primaryButton, isCompactPhone && styles.compactPrimaryButton]}
                      onPress={pickImage}
                      accessibilityRole="button"
                    >
                      <Ionicons name="camera" size={22} color={RACING_THEME.text} />
                      <Text style={styles.primaryButtonText}>Take Photo</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <>
                    <TouchableOpacity activeOpacity={1} onPress={handleImagePress} style={styles.imageWrapper}>
                      <Image
                        source={{ uri: image }}
                        style={[
                          styles.previewImage,
                          imageSize && {
                            height: (photoContentWidth / imageSize.width) * imageSize.height,
                            width: photoContentWidth,
                          },
                        ]}
                        resizeMode="contain"
                      />
                      {renderOverlay()}
                    </TouchableOpacity>

                    <View style={styles.photoStatus}>
                      <View style={[styles.statusDot, pixelsPerInch !== null && styles.statusDotComplete]} />
                      <Text style={styles.statusText}>
                        {pixelsPerInch
                          ? measurementMode === 'rampHeight'
                            ? 'Scale ready — mark the ramp height'
                            : measurementMode === 'gap'
                              ? 'Scale ready — mark the gap'
                              : 'Scale ready — mark the landing height'
                          : 'Tap the left, then right edge of the credit card'}
                      </Text>
                    </View>

                    {currentValue !== null && (
                      <View style={styles.resultChip}>
                        <Text style={styles.resultChipLabel}>Measured</Text>
                        <Text style={styles.resultChipValue}>{currentValue} ft</Text>
                      </View>
                    )}

                    <TouchableOpacity style={styles.retakeButton} onPress={resetPhoto} accessibilityRole="button">
                      <Ionicons name="refresh" size={18} color={RACING_THEME.accent} />
                      <Text style={styles.retakeButtonText}>Retake Photo</Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            )}
          </View>

        </ScrollView>
        <View
          pointerEvents={isCompactPhone ? 'box-none' : 'auto'}
          style={[styles.navigationRow, isCompactPhone && styles.compactNavigationRow]}
        >
          {step > 0 ? (
            <TouchableOpacity style={styles.backButton} onPress={backStep} accessibilityRole="button">
              <Ionicons name="arrow-back" size={20} color={RACING_THEME.textSecondary} />
              <Text style={styles.backButtonText}>Back</Text>
            </TouchableOpacity>
          ) : (
            <View />
          )}
          <TouchableOpacity
            style={[
              styles.nextButton,
              !canGoNext() && styles.nextButtonDisabled,
              isCompactPhone && styles.compactNextButton,
            ]}
            onPress={nextStep}
            disabled={!canGoNext()}
            accessibilityRole="button"
          >
            <Text style={styles.nextButtonText}>
              {step === 3 ? 'Use Measurements' : 'Next'}
            </Text>
            <Ionicons
              name="arrow-forward"
              size={20}
              color="#FFFFFF"
            />
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }
);

export default MeasureScreen;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: RACING_THEME.background,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 24,
  },
  compactScrollContent: {
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 72,
  },
  progressHeader: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 16,
    marginBottom: 14,
  },
  compactProgressHeader: {
    marginBottom: 8,
  },
  progressHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  eyebrow: {
    color: RACING_THEME.accent,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.8,
  },
  progressTrack: {
    width: 120,
    height: 7,
    borderRadius: 4,
    backgroundColor: RACING_THEME.borderSubtle,
    overflow: 'hidden',
    marginBottom: 5,
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: RACING_THEME.primary,
  },
  stepRail: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  compactStepRail: {
    marginBottom: 8,
  },
  stepItem: {
    flex: 1,
    alignItems: 'center',
    opacity: 0.58,
  },
  stepItemActive: {
    opacity: 1,
  },
  stepDot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: RACING_THEME.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDotComplete: {
    backgroundColor: RACING_THEME.primary,
    borderColor: RACING_THEME.primary,
  },
  stepNumber: {
    color: RACING_THEME.text,
    fontSize: 13,
    fontWeight: '900',
  },
  stepLabel: {
    color: '#AAB7BE',
    fontSize: 11,
    fontWeight: '700',
    marginTop: 5,
  },
  stepLabelActive: {
    color: RACING_THEME.text,
  },
  measurementCard: {
    flex: 1,
    minHeight: 430,
    backgroundColor: '#191B20',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: RACING_THEME.border,
    borderTopColor: RACING_THEME.accent,
    borderTopWidth: 3,
    padding: 16,
  },
  compactMeasurementCard: {
    minHeight: 350,
    padding: 12,
  },
  cardHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  compactCardHeading: {
    gap: 8,
    marginBottom: 10,
  },
  cardIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: RACING_THEME.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactCardIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
  },
  cardHeadingCopy: {
    flex: 1,
  },
  cardTitle: {
    color: RACING_THEME.text,
    fontFamily: RACING_FONT.display,
    fontSize: 24,
    fontWeight: '900',
    fontStyle: 'italic',
  },
  cardInstruction: {
    color: '#BCC7CB',
    fontSize: 13,
    lineHeight: 18,
    marginTop: 2,
  },
  anglePage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  angleGauge: {
    width: 210,
    height: 210,
    borderRadius: 105,
    borderWidth: 9,
    borderColor: RACING_THEME.primary,
    backgroundColor: '#111316',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  compactAngleGauge: {
    width: 160,
    height: 160,
    borderRadius: 80,
    borderWidth: 7,
    marginBottom: 12,
  },
  angleValue: {
    color: RACING_THEME.text,
    fontFamily: RACING_FONT.display,
    fontSize: 52,
    fontWeight: '900',
    fontStyle: 'italic',
  },
  compactAngleValue: {
    fontSize: 44,
  },
  angleStatus: {
    color: '#BCC7CB',
    fontSize: 13,
    marginTop: 4,
  },
  angleStatusStable: {
    color: RACING_THEME.accent,
  },
  angleHint: {
    color: RACING_THEME.accent,
    fontSize: 16,
    fontWeight: '800',
    marginTop: 12,
  },
  primaryButton: {
    minHeight: 56,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    borderRadius: 32,
    backgroundColor: RACING_THEME.primary,
    borderWidth: 3,
    borderColor: RACING_THEME.text,
    borderTopColor: RACING_THEME.danger,
    borderBottomColor: '#690B17',
    paddingHorizontal: 18,
    shadowColor: RACING_THEME.primary,
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 4,
  },
  compactPrimaryButton: {
    minHeight: 48,
    paddingHorizontal: 12,
  },
  primaryButtonText: {
    color: RACING_THEME.text,
    fontFamily: RACING_FONT.display,
    fontSize: 17,
    fontWeight: '900',
    fontStyle: 'italic',
  },
  disabledButton: {
    opacity: 0.45,
  },
  secondaryButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonText: {
    color: RACING_THEME.textSecondary,
    fontSize: 15,
    fontWeight: '800',
  },
  photoPage: {
    flex: 1,
  },
  emptyPhoto: {
    flex: 1,
    minHeight: 330,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactEmptyPhoto: {
    minHeight: 250,
  },
  cameraIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#25272D',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  compactCameraIcon: {
    width: 58,
    height: 58,
    borderRadius: 29,
    marginBottom: 8,
  },
  emptyPhotoTitle: {
    color: RACING_THEME.text,
    fontSize: 21,
    fontWeight: '900',
  },
  emptyPhotoText: {
    color: '#BCC7CB',
    fontSize: 13,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 18,
  },
  compactEmptyPhotoText: {
    marginBottom: 10,
    fontSize: 12,
  },
  imageWrapper: {
    position: 'relative',
    overflow: 'hidden',
    borderRadius: 14,
  },
  previewImage: {
    width: '100%',
  },
  svgOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  photoStatus: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    backgroundColor: '#25272D',
    borderRadius: 12,
    marginTop: 10,
    paddingHorizontal: 12,
  },
  statusDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: RACING_THEME.border,
  },
  statusDotComplete: {
    backgroundColor: RACING_THEME.primary,
  },
  statusText: {
    flex: 1,
    color: RACING_THEME.text,
    fontSize: 12,
    lineHeight: 17,
  },
  resultChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: RACING_THEME.primary,
    borderWidth: 1,
    borderColor: RACING_THEME.text,
    borderRadius: 12,
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  resultChipLabel: {
    color: RACING_THEME.text,
    fontSize: 13,
    fontWeight: '800',
  },
  resultChipValue: {
    color: RACING_THEME.text,
    fontSize: 22,
    fontWeight: '900',
  },
  retakeButton: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  retakeButtonText: {
    color: RACING_THEME.accent,
    fontSize: 14,
    fontWeight: '800',
  },
  navigationRow: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
  },
  compactNavigationRow: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 2,
    minHeight: 58,
    paddingHorizontal: 14,
    paddingTop: 4,
    backgroundColor: 'transparent',
  },
  backButton: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  backButtonText: {
    color: RACING_THEME.textSecondary,
    fontSize: 16,
    fontWeight: '900',
  },
  nextButton: {
    minWidth: 145,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    borderRadius: 14,
    backgroundColor: RACING_THEME.primary,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    borderTopColor: '#FFFFFF',
    borderBottomColor: '#FFFFFF',
    paddingHorizontal: 16,
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  compactNextButton: {
    minWidth: 132,
    minHeight: 48,
    backgroundColor: RACING_THEME.primary,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    borderTopColor: '#FFFFFF',
    borderBottomColor: '#FFFFFF',
    borderRadius: 14,
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  nextButtonDisabled: {
    opacity: 0.55,
  },
  nextButtonText: {
    color: '#FFFFFF',
    fontFamily: RACING_FONT.display,
    fontSize: 16,
    fontWeight: '900',
    fontStyle: 'italic',
  },
  compactNextButtonText: {
    color: '#FFFFFF',
  },
});
