import React, { useEffect, useState } from 'react';
import {
  View,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, router } from 'expo-router';
import { useSubscription } from './_layout';
import { BACKEND_URL, isPaywallEnabled } from '@/lib/appSupport';
import { RACING_THEME } from '@/lib/appTheme';
import {
  AccessibilityModeButton,
  AccessibilityText as Text,
} from '@/lib/accessibilityMode';

export default function PaymentSuccessScreen() {
  const { session_id } = useLocalSearchParams();
  const { setSubscribed, checkSubscription } = useSubscription();
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('Verifying your payment...');

  useEffect(() => {
    const verifyPayment = async () => {
      if (!session_id) {
        setStatus('error');
        setMessage('No session ID found');
        return;
      }

      try {
        if (!isPaywallEnabled || !BACKEND_URL) {
          setSubscribed(true);
          router.replace('/(tabs)');
          return;
        }

        // Poll for payment status
        let attempts = 0;
        const maxAttempts = 10;
        const pollInterval = 2000;

        const poll = async () => {
          attempts++;
          const response = await fetch(`${BACKEND_URL}/api/payments/status/${session_id}`);
          
          if (!response.ok) {
            throw new Error('Failed to verify payment');
          }

          const data = await response.json();

          if (data.payment_status === 'paid') {
            setStatus('success');
            setMessage('Payment successful! Enjoy the app.');
            setSubscribed(true);
            await checkSubscription();
            
            // Redirect to main app after delay
            setTimeout(() => {
              router.replace('/(tabs)');
            }, 2000);
            return;
          }

          if (data.status === 'expired') {
            setStatus('error');
            setMessage('Payment session expired. Please try again.');
            return;
          }

          if (attempts < maxAttempts) {
            setTimeout(poll, pollInterval);
          } else {
            setStatus('error');
            setMessage('Payment verification timed out. Please contact support.');
          }
        };

        await poll();
      } catch (error: any) {
        setStatus('error');
        setMessage(error.message || 'Failed to verify payment');
      }
    };

    verifyPayment();
  }, [checkSubscription, session_id, setSubscribed]);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />
      <View style={styles.accessibilityModeButton}>
        <AccessibilityModeButton />
      </View>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {status === 'loading' && (
          <>
            <ActivityIndicator size="large" color={RACING_THEME.primary} />
            <Text style={styles.message}>{message}</Text>
          </>
        )}

        {status === 'success' && (
          <>
            <View style={styles.iconContainer}>
              <Ionicons name="checkmark-circle" size={80} color={RACING_THEME.positive} />
            </View>
            <Text style={styles.title}>Thank You!</Text>
            <Text style={styles.message}>{message}</Text>
            <Text style={styles.redirect}>Redirecting to the app...</Text>
          </>
        )}

        {status === 'error' && (
          <>
            <View style={styles.iconContainer}>
              <Ionicons name="close-circle" size={80} color={RACING_THEME.danger} />
            </View>
            <Text style={styles.title}>Payment Issue</Text>
            <Text style={styles.message}>{message}</Text>
            <Text 
              style={styles.retryLink}
              onPress={() => router.replace('/paywall')}
            >
              Try Again
            </Text>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: RACING_THEME.background,
  },
  accessibilityModeButton: {
    position: 'absolute',
    top: 8,
    right: 12,
    zIndex: 1,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  iconContainer: {
    marginBottom: 24,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: RACING_THEME.text,
    marginBottom: 16,
    textAlign: 'center',
  },
  message: {
    fontSize: 16,
    color: RACING_THEME.textSecondary,
    textAlign: 'center',
    marginTop: 16,
    lineHeight: 24,
  },
  redirect: {
    fontSize: 14,
    color: RACING_THEME.primary,
    marginTop: 24,
  },
  retryLink: {
    fontSize: 16,
    color: RACING_THEME.primary,
    marginTop: 24,
    textDecorationLine: 'underline',
  },
});
