import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../types/navigation';
import { LockNestCard } from '../../components/LockNestCard';
import { LockNestHeader } from '../../components/LockNestHeader';
import { LockNestToggle } from '../../components/LockNestToggle';
import { LockNestButton } from '../../components/LockNestButton';
import { Screen } from '../../components/Screen';
import { Notice } from '../../components/Notice';
import { colors } from '../../theme';
import { ensureLocalUser } from '../../services/userService';
import { loadSettings, saveSettings } from '../../services/settingsService';
import { syncNativeBlocker } from '../../services/nativeBlockerSync';
import { getBiometricStatus } from '../../services/biometricService';
import type { AppSettings } from '../../types';
import { MAX_FAILED_ATTEMPT_OPTIONS } from '../../utils/unlockPolicy';

type Props = NativeStackScreenProps<RootStackParamList, 'Settings'>;

export function SettingsScreen({ navigation }: Props) {
  const [userId, setUserId] = useState<number | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [biometricNote, setBiometricNote] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      ensureLocalUser()
        .then(async user => {
          setUserId(user.id);
          setSettings(await loadSettings(user.id));
          const status = await getBiometricStatus();
          setBiometricNote(status.available ? null : status.reason ?? 'Not available on this device.');
        })
        .catch(() => setMessage({ tone: 'error', text: 'Unable to load settings.' }));
    }, []),
  );

  const updateSetting = async (patch: Partial<AppSettings>, confirmation?: string) => {
    if (userId === null || !settings) {
      return;
    }
    const previous = settings;
    setSettings({ ...settings, ...patch });
    try {
      await saveSettings(userId, patch);
      // The Android lock screen uses fingerprint and attempt settings too.
      void syncNativeBlocker(userId);
      setMessage(confirmation ? { tone: 'success', text: confirmation } : null);
    } catch {
      setSettings(previous);
      setMessage({ tone: 'error', text: 'Unable to save settings.' });
    }
  };

  const toggleBiometric = async (next: boolean) => {
    if (next) {
      const status = await getBiometricStatus();
      if (!status.available) {
        setMessage({ tone: 'error', text: status.reason ?? 'Biometric unlock is not available.' });
        return;
      }
    }
    await updateSetting(
      { biometricEnabled: next },
      next ? 'Fingerprint / face unlock is on.' : 'Fingerprint / face unlock is off.',
    );
  };

  return (
    <Screen scroll>
      <LockNestHeader title="Settings" subtitle="Security preferences" onBack={() => navigation.goBack()} />

      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}

      <LockNestCard style={styles.card}>
        <LockNestToggle
          label="Fingerprint / face unlock"
          value={(settings?.biometricEnabled ?? false) && !biometricNote}
          onValueChange={toggleBiometric}
        />
        <Text style={styles.hint}>
          {biometricNote ?? 'Unlock with your fingerprint or face instead of typing the passcode.'}
        </Text>
        <LockNestToggle
          label="Voice assistant"
          value={settings?.voiceEnabled ?? false}
          onValueChange={value => updateSetting({ voiceEnabled: value })}
        />
        <Text style={styles.hint}>Control LockNest with commands like “Turn on Guest Mode”.</Text>
        <LockNestToggle
          label="Security alerts"
          value={settings?.notificationsEnabled ?? false}
          onValueChange={value => updateSetting({ notificationsEnabled: value })}
        />
        <Text style={styles.hint}>Show an intruder warning on the Dashboard after a break-in attempt.</Text>
      </LockNestCard>

      <LockNestCard style={styles.card}>
        <Text style={styles.label}>Wrong passcodes before intruder photo</Text>
        <View style={styles.row}>
          {MAX_FAILED_ATTEMPT_OPTIONS.map(option => (
            <Pressable
              key={option}
              onPress={() => updateSetting({ maxFailedAttempts: option }, `Intruder photo after ${option} wrong passcodes.`)}
              style={[
                styles.option,
                settings?.maxFailedAttempts === option ? styles.optionSelected : null,
              ]}>
              <Text
                style={[
                  styles.optionText,
                  settings?.maxFailedAttempts === option ? styles.optionTextSelected : null,
                ]}>
                {option}
              </Text>
            </Pressable>
          ))}
        </View>
      </LockNestCard>

      <LockNestCard style={styles.card}>
        <Text style={styles.label}>Passcode</Text>
        <LockNestButton
          title="Change passcode"
          variant="secondary"
          onPress={() => navigation.navigate('Passcode', { mode: 'change' })}
          style={styles.cardButton}
        />
        <LockNestButton
          title="Lock LockNest now"
          variant="ghost"
          onPress={() => navigation.reset({ index: 0, routes: [{ name: 'Passcode', params: { mode: 'unlock' } }] })}
        />
      </LockNestCard>

      <LockNestCard style={styles.card}>
        <Text style={styles.label}>Profile</Text>
        <Pressable onPress={() => navigation.navigate('Profile')}>
          <Text style={styles.value}>{settings?.displayName ?? 'LockNest User'}  ›</Text>
        </Pressable>
        <Text style={styles.label}>Theme</Text>
        <Text style={styles.value}>Dark security</Text>
      </LockNestCard>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: 14,
  },
  hint: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17,
    marginTop: -4,
    marginBottom: 8,
  },
  label: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    marginBottom: 10,
    marginTop: 4,
  },
  value: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 12,
  },
  row: {
    flexDirection: 'row',
    gap: 10,
  },
  option: {
    minWidth: 52,
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  optionText: {
    color: colors.text,
    fontWeight: '800',
  },
  optionTextSelected: {
    color: '#04101d',
  },
  cardButton: {
    marginBottom: 10,
  },
});
