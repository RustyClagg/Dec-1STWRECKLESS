import React, { useState } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  ScrollView,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { useSubscription } from './_layout';
import { BACKEND_URL, isPaywallEnabled } from '@/lib/appSupport';
import { RACING_THEME } from '@/lib/appTheme';
import {
  AccessibilityModeButton,
  AccessibilityText as Text,
} from '@/lib/accessibilityMode';

export default function PaywallScreen() {
  const { deviceId, checkSubscription } = useSubscription();
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);
  const [isTrialLoading, setIsTrialLoading] = useState(false);
  const [error, setError] = useState('');

  const handleStartTrial = async () => {
    setIsTrialLoading(true);
    setError('');

    try {
      if (!isPaywallEnabled || !BACKEND_URL) {
        router.replace('/(tabs)');
        return;
      }

      // Start free trial — no credit card or Stripe checkout needed
      const response = await fetch(`${BACKEND_URL}/api/payments/start-trial`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          device_id: deviceId,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to start free trial');
      }

      const data = await response.json();

      if (!data.success) {
        setError(data.message || 'Could not start trial. Please try subscribing instead.');
        return;
      }

      // Trial started! Refresh subscription state to pass the paywall
      await checkSubscription();
      // Navigate to main app
      router.replace('/(tabs)');
    } catch (err: any) {
      setError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setIsTrialLoading(false);
    }
  };

  const handleSubscribe = async () => {
    setIsLoading(true);
    setError('');

    try {
      if (!isPaywallEnabled || !BACKEND_URL) {
        router.replace('/(tabs)');
        return;
      }

      const successUrl =
        Platform.OS === 'web'
          ? `${window.location.origin}/payment-success?session_id={CHECKOUT_SESSION_ID}`
          : `${Linking.createURL('/payment-success')}?session_id={CHECKOUT_SESSION_ID}`;
      const cancelUrl =
        Platform.OS === 'web'
          ? `${window.location.origin}/payment-cancel`
          : Linking.createURL('/payment-cancel');

      const response = await fetch(`${BACKEND_URL}/api/payments/create-checkout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          success_url: successUrl,
          cancel_url: cancelUrl,
          device_id: deviceId,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to create checkout session');
      }

      const data = await response.json();

      if (Platform.OS === 'web') {
        window.location.href = data.checkout_url;
      } else {
        const result = await WebBrowser.openBrowserAsync(data.checkout_url);
        if (result.type === 'cancel' || result.type === 'dismiss') {
          await checkSubscription();
        }
      }
    } catch (err: any) {
      setError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const features = [
    { icon: 'calculator', title: 'Jump Calculator', description: 'Calculate exact speed for any gap' },
    { icon: 'analytics', title: 'Trajectory Animation', description: 'Visualize your flight path' },
    { icon: 'bookmark', title: 'Save & Share', description: 'Save calculations with location' },
    { icon: 'map', title: 'Jump Map', description: 'See jump locations worldwide' },
    { icon: 'shield-checkmark', title: 'Safety Warnings', description: 'Get important safety alerts' },
    { icon: 'sync', title: 'Ride Notes', description: 'Keep each jump setup organized' },
  ];

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Logo/Header */}
        <View style={styles.header}>
          <AccessibilityModeButton style={styles.accessibilityModeButton} />
          <Image
            source={require('../assets/images/wreckless-logo.jpg')}
            style={styles.logo}
            resizeMode="contain"
          />
        </View>

        {/* Features */}
        <View style={styles.featuresContainer}>
          {features.map((feature, index) => (
            <View key={index} style={styles.featureRow}>
              <View style={styles.featureIcon}>
                <Ionicons name={feature.icon as any} size={24} color={RACING_THEME.primary} />
              </View>
              <View style={styles.featureContent}>
                <Text style={styles.featureTitle}>{feature.title}</Text>
                <Text style={styles.featureDescription}>{feature.description}</Text>
              </View>
              <Ionicons name="checkmark-circle" size={20} color={RACING_THEME.positive} />
            </View>
          ))}
        </View>

        {/* Free Trial Card */}
        <View style={styles.trialCard}>
          <View style={styles.trialHeader}>
            <Text style={styles.trialLabel}>START FREE</Text>
          </View>
          <View style={styles.trialContent}>
            <Text style={styles.trialDays}>3</Text>
            <Text style={styles.trialDaysLabel}>Day Free Trial</Text>
          </View>
          <View style={styles.trialInfo}>
            <Ionicons name="checkmark-circle" size={16} color={RACING_THEME.positive} />
            <Text style={styles.trialInfoText}>No credit card needed</Text>
          </View>
          <Text style={styles.trialNote}>Try everything free for 3 days</Text>
        </View>

        {/* Pricing Card */}
        <View style={styles.pricingCard}>
          <View style={styles.pricingHeader}>
            <Text style={styles.pricingLabel}>OR $2.99 FOR 30 DAYS</Text>
          </View>
            <Text style={styles.pricingNote}>Unlock full app access for the next 30 days</Text>
        </View>

        {/* Error Message */}
        {error ? (
          <View style={styles.errorContainer}>
            <Ionicons name="alert-circle" size={20} color={RACING_THEME.danger} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {/* Start Trial Button */}
        <TouchableOpacity
          style={[styles.trialButton, isTrialLoading && styles.buttonDisabled]}
          onPress={handleStartTrial}
          disabled={isTrialLoading || isLoading}
        >
          {isTrialLoading ? (
            <ActivityIndicator color={RACING_THEME.text} />
          ) : (
            <>
              <Ionicons name="rocket" size={24} color={RACING_THEME.text} />
              <Text style={styles.trialButtonText}>Start 3-Day Free Trial</Text>
            </>
          )}
        </TouchableOpacity>

        {/* Or Subscribe Now */}
        <View style={styles.orContainer}>
          <View style={styles.orLine} />
          <Text style={styles.orText}>or</Text>
          <View style={styles.orLine} />
        </View>

        {/* Subscribe Button */}
        <TouchableOpacity
          style={[styles.subscribeButton, isLoading && styles.buttonDisabled]}
          onPress={handleSubscribe}
          disabled={isLoading || isTrialLoading}
        >
          {isLoading ? (
            <ActivityIndicator color={RACING_THEME.primary} />
          ) : (
            <>
              <Ionicons name="card" size={24} color={RACING_THEME.primary} />
              <Text style={styles.subscribeButtonText}>Unlock 30-Day Access - $2.99</Text>
            </>
          )}
        </TouchableOpacity>

        {/* Terms */}
        <Text style={styles.terms}>
          By starting a trial, you agree to our Terms of Service and Privacy Policy. 
          After the 3-day free trial, you can unlock 30 days of access for $2.99.
        </Text>

        {/* Secure Payment Badge */}
        <View style={styles.securePayment}>
          <Ionicons name="lock-closed" size={16} color={RACING_THEME.textSecondary} />
          <Text style={styles.securePaymentText}>Secure payment via Stripe</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: RACING_THEME.background,
  },
  scrollContent: {
    padding: 24,
    paddingBottom: 40,
  },
  header: {
    alignItems: 'center',
    marginBottom: 24,
  },
  logo: {
    width: 280,
    height: 153,
    marginBottom: 8,
    position: 'relative',
  },
  accessibilityModeButton: {
    position: 'absolute',
    top: 0,
    right: 0,
    zIndex: 1,
  },
  featuresContainer: {
    backgroundColor: RACING_THEME.surface,
    borderRadius: 16,
    padding: 16,
    marginBottom: 24,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: RACING_THEME.surfaceRaised,
  },
  featureIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: RACING_THEME.primarySoft,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  featureContent: {
    flex: 1,
  },
  featureTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: RACING_THEME.text,
  },
  featureDescription: {
    fontSize: 13,
    color: RACING_THEME.textSecondary,
    marginTop: 2,
  },
  trialCard: {
    backgroundColor: RACING_THEME.surface,
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    marginBottom: 16,
    borderWidth: 2,
    borderColor: RACING_THEME.accent,
  },
  trialHeader: {
    backgroundColor: RACING_THEME.primary,
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 20,
    marginBottom: 16,
  },
  trialLabel: {
    color: RACING_THEME.text,
    fontSize: 12,
    fontWeight: 'bold',
    letterSpacing: 1,
  },
  trialContent: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginBottom: 12,
  },
  trialDays: {
    fontSize: 64,
    fontWeight: 'bold',
    color: RACING_THEME.accent,
  },
  trialDaysLabel: {
    fontSize: 24,
    color: RACING_THEME.accent,
    marginLeft: 8,
  },
  trialInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  trialInfoText: {
    color: RACING_THEME.textSecondary,
    fontSize: 14,
  },
  trialNote: {
    fontSize: 13,
    color: RACING_THEME.accent,
  },
  pricingCard: {
    backgroundColor: RACING_THEME.surface,
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
    marginBottom: 24,
    borderWidth: 1,
    borderColor: RACING_THEME.border,
  },
  pricingHeader: {
    backgroundColor: RACING_THEME.primary,
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 20,
    marginBottom: 8,
  },
  pricingLabel: {
    color: RACING_THEME.text,
    fontSize: 12,
    fontWeight: 'bold',
    letterSpacing: 1,
  },
  pricingNote: {
    fontSize: 13,
    color: RACING_THEME.textSecondary,
  },
  errorContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 122, 134, 0.1)',
    padding: 12,
    borderRadius: 8,
    marginBottom: 16,
    gap: 8,
  },
  errorText: {
    color: RACING_THEME.danger,
    fontSize: 14,
    flex: 1,
  },
  trialButton: {
    backgroundColor: RACING_THEME.primary,
    borderRadius: 12,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  trialButtonText: {
    color: RACING_THEME.text,
    fontSize: 18,
    fontWeight: 'bold',
  },
  orContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 16,
  },
  orLine: {
    flex: 1,
    height: 1,
    backgroundColor: RACING_THEME.border,
  },
  orText: {
    color: RACING_THEME.textMuted,
    paddingHorizontal: 16,
    fontSize: 14,
  },
  subscribeButton: {
    backgroundColor: 'transparent',
    borderRadius: 12,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    borderWidth: 2,
    borderColor: RACING_THEME.primary,
    marginBottom: 16,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  subscribeButtonText: {
    color: RACING_THEME.primary,
    fontSize: 18,
    fontWeight: 'bold',
  },
  terms: {
    fontSize: 12,
    color: RACING_THEME.textMuted,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 16,
  },
  securePayment: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  securePaymentText: {
    fontSize: 13,
    color: RACING_THEME.textSecondary,
  },
});
