import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../types/navigation';
import { LockNestButton } from '../../components/LockNestButton';
import { Screen } from '../../components/Screen';
import { colors, typography } from '../../theme';
import { markOnboardingComplete } from '../../services/authService';

type Props = NativeStackScreenProps<RootStackParamList, 'Onboarding'>;

const slides = [
  {
    icon: '🛡️',
    label: 'WELCOME',
    title: 'Secure.',
    body: 'Keep your private apps protected from unauthorized access.',
  },
  {
    icon: '🔒',
    label: 'APP LOCK',
    title: 'Private.',
    body: 'Lock sensitive apps behind your personal passcode and secure storage.',
  },
  {
    icon: '👥',
    label: 'GUEST & STAY MODE',
    title: 'Peace of mind.',
    body: 'Lend your phone safely: choose which apps a guest can open and for how long.',
  },
];

export function OnboardingScreen({ navigation }: Props) {
  const [index, setIndex] = useState(0);
  const slide = slides[index];
  const isLast = index === slides.length - 1;

  const finish = async () => {
    try {
      await markOnboardingComplete();
    } catch (error) {
      console.warn('Failed to mark onboarding complete:', error);
    }
    navigation.replace('Passcode', { mode: 'create' });
  };

  return (
    <Screen contentStyle={styles.container}>
      <View style={styles.topRow}>
        {!isLast ? (
          <Pressable onPress={finish} hitSlop={12}>
            <Text style={styles.skip}>Skip</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.preview}>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{slide.icon}</Text>
        </View>
      </View>

      <View style={styles.meta}>
        <Text style={styles.label}>{slide.label}</Text>
        <Text style={styles.title}>{slide.title}</Text>
        <Text style={styles.body}>{slide.body}</Text>
      </View>

      <View style={styles.dots}>
        {slides.map((item, dotIndex) => (
          <Pressable
            key={item.title}
            onPress={() => setIndex(dotIndex)}
            hitSlop={8}
            style={[styles.dot, dotIndex === index ? styles.dotActive : null]}
          />
        ))}
      </View>

      <LockNestButton
        title={isLast ? 'Get Started' : 'Next'}
        onPress={isLast ? finish : () => setIndex(current => current + 1)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    justifyContent: 'space-between',
    paddingBottom: 32,
  },
  topRow: {
    height: 24,
    alignItems: 'flex-end',
  },
  skip: {
    color: colors.textMuted,
    fontSize: 15,
    fontWeight: '600',
  },
  preview: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    width: 180,
    height: 180,
    borderRadius: 52,
    backgroundColor: 'rgba(77, 163, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(77, 163, 255, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontSize: 80,
  },
  meta: {
    alignItems: 'center',
  },
  label: {
    color: colors.primarySoft,
    fontSize: 12,
    letterSpacing: 1.8,
    fontWeight: '700',
    marginBottom: 12,
  },
  title: {
    ...typography.title,
    color: colors.text,
    marginBottom: 10,
  },
  body: {
    color: colors.textMuted,
    fontSize: 16,
    textAlign: 'center',
    lineHeight: 24,
    maxWidth: 300,
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  dotActive: {
    width: 34,
    backgroundColor: colors.primary,
  },
});
