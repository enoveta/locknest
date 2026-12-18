import React, { useCallback, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { colors } from '../theme';
import {
  canEnableBlockerDirectly,
  enableBlockerDirectly,
  isBlockerEnabled,
  isInstalledAppsBridgeAvailable,
  openAccessibilitySettings,
  openAppDetailsSettings,
} from '../services/installedAppsService';

type Props = {
  /** Only show something when blocking is off (for the Dashboard). */
  onlyWhenOff?: boolean;
};

/**
 * Shows whether LockNest's Android blocker is switched on, with the steps to
 * switch it on. Renders nothing outside the APK.
 */
export function BlockerStatus({ onlyWhenOff = false }: Props) {
  const native = isInstalledAppsBridgeAvailable();
  const [enabled, setEnabled] = useState<boolean | null>(null);

  const refresh = useCallback(() => {
    if (native) {
      void isBlockerEnabled().then(setEnabled);
    }
  }, [native]);

  // Re-check on focus and when coming back from Android settings.
  useFocusEffect(
    useCallback(() => {
      refresh();
      const subscription = AppState.addEventListener('change', state => {
        if (state === 'active') refresh();
      });
      return () => subscription.remove();
    }, [refresh]),
  );

  // Switch it on directly when LockNest is allowed to; else open Settings.
  const turnOn = async () => {
    if ((await canEnableBlockerDirectly()) && (await enableBlockerDirectly())) {
      setTimeout(refresh, 1200);
      return;
    }
    openAccessibilitySettings();
  };

  if (!native || enabled === null) {
    return null;
  }

  if (enabled) {
    if (onlyWhenOff) return null;
    return (
      <View style={[styles.card, styles.cardOn]}>
        <Text style={styles.titleOn}>✓ App blocking is on</Text>
        <Text style={styles.body}>Locked apps ask for your passcode as soon as they are opened.</Text>
      </View>
    );
  }

  return (
    <View style={[styles.card, styles.cardOff]}>
      <Text style={styles.titleOff}>App blocking is off</Text>
      <Text style={styles.body}>
        To lock apps on this phone, switch on LockNest in Accessibility:
      </Text>
      <Text style={styles.step}>1. Tap “Turn on app blocking” below.</Text>
      <Text style={styles.step}>2. Open “Installed apps” (or “Downloaded apps”), choose LockNest, switch it on and tap Allow.</Text>
      <Text style={styles.step}>
        3. If the switch is greyed out (“Restricted setting”), tap “Allow restricted settings”
        below, then ⋮ (top right) → Allow restricted settings, and try step 1 again.
      </Text>
      <Pressable onPress={turnOn} style={({ pressed }) => [styles.primary, pressed ? styles.pressed : null]}>
        <Text style={styles.primaryText}>Turn on app blocking</Text>
      </Pressable>
      <Pressable onPress={openAppDetailsSettings} style={({ pressed }) => [styles.secondary, pressed ? styles.pressed : null]}>
        <Text style={styles.secondaryText}>Allow restricted settings</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 14,
  },
  cardOn: {
    backgroundColor: 'rgba(52, 211, 153, 0.10)',
    borderColor: colors.green,
  },
  cardOff: {
    backgroundColor: 'rgba(255, 189, 89, 0.10)',
    borderColor: colors.amber,
  },
  titleOn: {
    color: colors.green,
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 4,
  },
  titleOff: {
    color: colors.amber,
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 6,
  },
  body: {
    color: colors.text,
    fontSize: 13,
    lineHeight: 19,
  },
  step: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 6,
  },
  primary: {
    backgroundColor: colors.primary,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 12,
  },
  primaryText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '800',
  },
  secondary: {
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  secondaryText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.75,
  },
});
