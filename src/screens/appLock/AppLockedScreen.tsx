import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../types/navigation';
import { LockNestButton } from '../../components/LockNestButton';
import { LockNestCard } from '../../components/LockNestCard';
import { AppIcon } from '../../components/AppIcon';
import { LockNestHeader } from '../../components/LockNestHeader';
import { Screen } from '../../components/Screen';
import { colors } from '../../theme';
import { checkAppAccess, type AccessDecision } from '../../services/appLockService';
import { ensureLocalUser } from '../../services/userService';

type Props = NativeStackScreenProps<RootStackParamList, 'AppLocked'>;

/**
 * What someone sees when they open a protected app. In the APK the Android
 * blocker shows the passcode screen over the real app; in Expo Go and the
 * browser this screen stands in for that app.
 */
export function AppLockedScreen({ navigation, route }: Props) {
  const { appName, emoji, packageName, granted } = route.params;
  const [decision, setDecision] = useState<AccessDecision | null>(null);

  useEffect(() => {
    if (granted) return;
    ensureLocalUser()
      .then(user => checkAppAccess(user.id, packageName))
      .then(setDecision)
      .catch(() =>
        setDecision({ status: 'passcode', reason: 'This app is locked. Enter your passcode to open it.' }),
      );
  }, [granted, packageName]);

  const openWithPasscode = () =>
    navigation.navigate('Passcode', { mode: 'app', packageName, appName, emoji });

  if (granted) {
    return (
      <Screen>
        <LockNestHeader title={appName} subtitle="Opened" onBack={() => navigation.goBack()} />
        <LockNestCard variant="accent" style={styles.hero}>
          <View style={[styles.iconWrap, styles.iconOpen]}>
            {packageName ? <AppIcon packageName={packageName} appName={appName} size={56} /> : <Text style={styles.iconText}>{emoji}</Text>}
          </View>
          <Text style={[styles.badge, styles.badgeOpen]}>ACCESS GRANTED</Text>
          <Text style={styles.title}>{appName} is open</Text>
          <Text style={styles.meta}>
            On a phone with the LockNest app installed, {appName} would now be on screen.
          </Text>
        </LockNestCard>
        <LockNestButton title="Back to App Lock" onPress={() => navigation.navigate('AppLock')} />
      </Screen>
    );
  }

  const blocked = decision?.status === 'blocked';

  return (
    <Screen>
      <LockNestHeader title={appName} subtitle="Protected access" onBack={() => navigation.goBack()} />

      <LockNestCard variant="accent" style={styles.hero}>
        <View style={styles.iconWrap}>
          {packageName ? <AppIcon packageName={packageName} appName={appName} size={56} /> : <Text style={styles.iconText}>{emoji}</Text>}
        </View>
        <Text style={styles.badge}>{blocked ? 'BLOCKED IN GUEST MODE' : 'LOCKED APP'}</Text>
        <Text style={styles.title}>{appName}</Text>
        <Text style={styles.meta}>{decision?.reason ?? 'Checking access…'}</Text>
      </LockNestCard>

      <LockNestCard style={styles.details}>
        <Text style={styles.label}>Package</Text>
        <Text style={styles.value}>{packageName}</Text>
        <Text style={styles.label}>Security policy</Text>
        <Text style={styles.value}>
          {blocked ? 'Guest Mode allows only the apps the owner chose.' : 'Passcode required to open.'}
        </Text>
      </LockNestCard>

      <View style={styles.actions}>
        <LockNestButton
          title={blocked ? 'Owner unlock with passcode' : 'Enter passcode'}
          onPress={openWithPasscode}
        />
        <LockNestButton title="Cancel" variant="secondary" onPress={() => navigation.goBack()} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: {
    alignItems: 'center',
    marginBottom: 16,
  },
  iconWrap: {
    width: 84,
    height: 84,
    borderRadius: 28,
    backgroundColor: 'rgba(77,163,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  iconOpen: {
    backgroundColor: 'rgba(56,211,159,0.18)',
  },
  iconText: {
    fontSize: 40,
  },
  badge: {
    color: colors.primarySoft,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  badgeOpen: {
    color: colors.green,
  },
  title: {
    color: colors.text,
    fontSize: 26,
    fontWeight: '800',
    marginBottom: 8,
    textAlign: 'center',
  },
  meta: {
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 20,
  },
  details: {
    marginBottom: 18,
  },
  label: {
    color: colors.textMuted,
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 1.2,
    marginTop: 8,
  },
  value: {
    color: colors.text,
    fontSize: 15,
    marginTop: 4,
  },
  actions: {
    gap: 10,
  },
});
