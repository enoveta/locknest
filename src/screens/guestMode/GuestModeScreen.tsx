import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../types/navigation';
import { LockNestButton } from '../../components/LockNestButton';
import { LockNestCard } from '../../components/LockNestCard';
import { LockNestHeader } from '../../components/LockNestHeader';
import { Screen } from '../../components/Screen';
import { Notice } from '../../components/Notice';
import { AppChoiceList } from '../../components/AppChoiceList';
import { colors } from '../../theme';
import {
  DEFAULT_GUEST_ALLOWED,
  DEFAULT_GUEST_MINUTES,
  activateGuestMode,
  deactivateGuestMode,
  durationLabel,
  getGuestSessionInfo,
  setGuestAppAllowed,
} from '../../services/guestModeService';
import { ensureLocalUser } from '../../services/userService';
import { listInstalledApps, type InstalledApp } from '../../services/installedAppsService';
import { findCatalogApp } from '../../constants/apps';

type Props = NativeStackScreenProps<RootStackParamList, 'GuestMode'>;

const DURATIONS = [15, 60, 120, 240, 480];

function toPackage(nameOrPackage: string): string {
  return findCatalogApp(nameOrPackage)?.packageName ?? nameOrPackage;
}

function timeLeft(expiresAt: string | null, now: number): string {
  if (!expiresAt) return 'No end time';
  const ms = new Date(expiresAt).getTime() - now;
  if (ms <= 0) return 'Ending now';
  const minutes = Math.ceil(ms / 60000);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours > 0 ? `${hours} h ${rest} min left` : `${rest} min left`;
}

export function GuestModeScreen({ navigation }: Props) {
  const [active, setActive] = useState(false);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [userId, setUserId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [apps, setApps] = useState<InstalledApp[]>([]);
  const [selected, setSelected] = useState<string[]>(DEFAULT_GUEST_ALLOWED.map(toPackage));
  const [duration, setDuration] = useState(DEFAULT_GUEST_MINUTES);
  const [now, setNow] = useState(Date.now());
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const busy = useRef(false); // ignores a second tap while a change is saving

  const loadState = useCallback(async () => {
    try {
      const user = await ensureLocalUser();
      setUserId(user.id);
      const [info, installed] = await Promise.all([
        getGuestSessionInfo(user.id),
        listInstalledApps(),
      ]);
      setApps(installed);
      setActive(Boolean(info));
      setExpiresAt(info?.expiresAt ?? null);
      if (info) {
        setSelected(info.allowedPackages);
      }
    } catch (error) {
      console.warn('Failed to load Guest Mode state:', error);
      setMessage({ tone: 'error', text: 'Could not load Guest Mode. Please try again.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadState();
    }, [loadState]),
  );

  // Count down while a session runs, and switch off when time is up.
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      setNow(Date.now());
      if (expiresAt && new Date(expiresAt).getTime() <= Date.now()) {
        void loadState();
      }
    }, 30000);
    return () => clearInterval(timer);
  }, [active, expiresAt, loadState]);

  const handleEnable = async () => {
    if (userId === null || busy.current) return;
    busy.current = true;
    try {
      await handleEnableInner();
    } finally {
      busy.current = false;
    }
  };

  const handleEnableInner = async () => {
    if (userId === null) return;
    if (selected.length === 0) {
      setMessage({ tone: 'error', text: 'Choose at least one app the guest may use.' });
      return;
    }
    try {
      await activateGuestMode(userId, selected, duration);
      setNow(Date.now());
      setMessage({ tone: 'success', text: `Guest Mode is on for ${durationLabel(duration)}.` });
      await loadState();
    } catch (error) {
      console.warn('Failed to enable Guest Mode:', error);
      setMessage({ tone: 'error', text: 'Could not turn on Guest Mode.' });
    }
  };

  const handleDisable = async () => {
    if (userId === null || busy.current) return;
    busy.current = true;
    try {
      await handleDisableInner();
    } finally {
      busy.current = false;
    }
  };

  const handleDisableInner = async () => {
    if (userId === null) return;
    try {
      await deactivateGuestMode(userId);
      setMessage({ tone: 'success', text: 'Guest Mode is off.' });
      await loadState();
    } catch (error) {
      console.warn('Failed to disable Guest Mode:', error);
      setMessage({ tone: 'error', text: 'Could not turn off Guest Mode.' });
    }
  };

  const handleToggleApp = async (app: InstalledApp, allow: boolean) => {
    setSelected(current =>
      allow ? [...current, app.packageName] : current.filter(pkg => pkg !== app.packageName),
    );
    if (active && userId !== null) {
      try {
        await setGuestAppAllowed(userId, app.packageName, allow);
      } catch (error) {
        console.warn('Failed to update Guest Mode apps:', error);
      }
    }
  };

  return (
    <Screen scroll>
      <LockNestHeader title="Guest Mode" subtitle="Lend your phone safely" onBack={() => navigation.goBack()} />

      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}

      <LockNestCard variant={active ? 'accent' : 'soft'} style={styles.hero}>
        <Text style={[styles.badge, active ? styles.badgeActive : styles.badgeInactive]}>
          {active ? 'ACTIVE' : 'OFF'}
        </Text>
        <Text style={styles.title}>Guest Mode is {active ? 'on' : 'off'}</Text>
        <Text style={styles.meta}>
          {active
            ? `Only the ticked apps can be opened. ${timeLeft(expiresAt, now)}.`
            : 'Pick the apps a guest may use and for how long. Everything else stays blocked.'}
        </Text>
      </LockNestCard>

      <View style={styles.row}>
        <LockNestButton
          title="Turn on"
          onPress={handleEnable}
          disabled={active || loading}
          style={styles.button}
        />
        <LockNestButton
          title="Turn off"
          variant="danger"
          onPress={handleDisable}
          disabled={!active || loading}
          style={styles.button}
        />
      </View>

      {!active ? (
        <>
          <Text style={styles.sectionTitle}>How long</Text>
          <View style={styles.durationRow}>
            {DURATIONS.map(minutes => (
              <Pressable
                key={minutes}
                onPress={() => setDuration(minutes)}
                style={[styles.durationOption, duration === minutes ? styles.durationSelected : null]}>
                <Text style={[styles.durationText, duration === minutes ? styles.durationTextSelected : null]}>
                  {durationLabel(minutes)}
                </Text>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}

      <Text style={styles.sectionTitle}>Apps the guest may use ({selected.length})</Text>
      <Text style={styles.sectionHint}>
        {active ? 'Changes apply straight away.' : 'Used when you turn Guest Mode on.'}
      </Text>
      {loading ? (
        <Text style={styles.loadingText}>Loading…</Text>
      ) : (
        <AppChoiceList apps={apps} selected={selected} onToggle={handleToggleApp} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: {
    marginBottom: 16,
  },
  badge: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginBottom: 8,
  },
  badgeActive: {
    color: colors.green,
  },
  badgeInactive: {
    color: colors.amber,
  },
  title: {
    color: colors.text,
    fontSize: 26,
    fontWeight: '800',
    marginBottom: 8,
  },
  meta: {
    color: colors.textMuted,
    lineHeight: 20,
  },
  row: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 20,
  },
  button: {
    flex: 1,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 10,
  },
  sectionHint: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: -6,
    marginBottom: 12,
  },
  durationRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 20,
  },
  durationOption: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  durationSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  durationText: {
    color: colors.text,
    fontWeight: '700',
    fontSize: 13,
  },
  durationTextSelected: {
    color: '#04101d',
  },
  loadingText: {
    color: colors.textMuted,
  },
});
