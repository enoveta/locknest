import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { LockNestLogo } from '../../components/LockNestLogo';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../types/navigation';
import { colors, radii, sharedStyles, spacing, typography } from '../../theme';
import { hasPasscode, isOnboardingComplete } from '../../services/authService';

type Props = NativeStackScreenProps<RootStackParamList, 'Splash'>;

const MIN_SPLASH_MS = 300;

export function SplashScreen({ navigation }: Props) {
  useEffect(() => {
    let active = true;
    const started = Date.now();

    // First launch → onboarding; set up but no passcode → create one;
    // otherwise ask for the passcode to open LockNest.
    Promise.all([isOnboardingComplete(), hasPasscode()])
      .catch(() => [false, false] as const)
      .then(([onboarded, passcodeSet]) => {
        const wait = Math.max(0, MIN_SPLASH_MS - (Date.now() - started));
        setTimeout(() => {
          if (!active) {
            return;
          }
          if (!onboarded) {
            navigation.replace('Onboarding');
          } else if (!passcodeSet) {
            navigation.replace('Passcode', { mode: 'create' });
          } else {
            navigation.replace('Passcode', { mode: 'unlock' });
          }
        }, wait);
      });

    return () => {
      active = false;
    };
  }, [navigation]);

  return (
    <View style={sharedStyles.container}>
      <View style={styles.screen}>
        <LockNestLogo size={150} />
        <Text style={styles.title}>
          Lock<Text style={styles.titleAccent}>Nest</Text>
        </Text>
        <Text style={styles.tagline}>YOUR WORLD. SECURED.</Text>
        <ActivityIndicator size="large" color={colors.primary} style={styles.loader} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
    paddingHorizontal: spacing.xl,
  },
  title: {
    ...typography.title,
    color: colors.text,
    marginTop: 20,
    letterSpacing: 0.5,
  },
  titleAccent: {
    color: colors.amber,
  },
  tagline: {
    marginTop: 10,
    color: colors.textMuted,
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  loader: {
    marginTop: 28,
  },
});
