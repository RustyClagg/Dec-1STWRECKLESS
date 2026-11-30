import React from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { RACING_THEME } from '@/lib/appTheme';
import {
  AccessibilityModeButton,
  AccessibilityText as Text,
} from '@/lib/accessibilityMode';

export default function PaymentCancelScreen() {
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
        <View style={styles.iconContainer}>
          <Ionicons name="close-circle" size={80} color={RACING_THEME.accent} />
        </View>
        <Text style={styles.title}>Payment Cancelled</Text>
        <Text style={styles.message}>
          Your payment was not completed. No charges have been made to your account.
        </Text>

        <TouchableOpacity
          style={styles.retryButton}
          onPress={() => router.replace('/paywall')}
        >
          <Ionicons name="arrow-back" size={20} color={RACING_THEME.text} />
          <Text style={styles.retryButtonText}>Back to Subscribe</Text>
        </TouchableOpacity>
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
    lineHeight: 24,
    marginBottom: 32,
  },
  retryButton: {
    backgroundColor: RACING_THEME.primary,
    borderRadius: 12,
    paddingVertical: 16,
    paddingHorizontal: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  retryButtonText: {
    color: RACING_THEME.text,
    fontSize: 16,
    fontWeight: '600',
  },
});
