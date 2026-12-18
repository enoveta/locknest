import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../types/navigation';
import { LockNestHeader } from '../../components/LockNestHeader';
import { Screen } from '../../components/Screen';
import { Notice } from '../../components/Notice';
import { colors } from '../../theme';
import {
  appEmoji,
  checkAppAccess,
  listProtectedApps,
  lockApp,
  unlockAllApps,
  unlockApp,
} from '../../services/appLockService';
import { ensureLocalUser } from '../../services/userService';
import type { ProtectedApp } from '../../database/repositories/protectedAppRepository';
import { isInstalledAppsBridgeAvailable } from '../../services/installedAppsService';
import { BlockerStatus } from '../../components/BlockerStatus';

type Props = NativeStackScreenProps<RootStackParamList, 'AppLock'>;

export function AppLockScreen({ navigation }: Props) {
  const [query, setQuery] = useState('');
  const [apps, setApps] = useState<ProtectedApp[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [userId, setUserId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const nativeBlocking = isInstalledAppsBridgeAvailable();

  const loadApps = useCallback(async () => {
    try {
      const user = await ensureLocalUser();
      setUserId(user.id);
      const protectedApps = await listProtectedApps(user.id);
      // Locked apps first. The order is fixed here, so rows do not jump
      // around while you lock and unlock.
      protectedApps.sort(
        (a, b) => b.is_locked - a.is_locked || a.app_name.localeCompare(b.app_name),
      );
      setApps(protectedApps);
      setLoaded(true);
      setError(null);
    } catch (loadError) {
      setError('Unable to load your apps. Please try again.');
      console.warn('Failed to load protected apps:', loadError);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadApps();
    }, [loadApps]),
  );

  const setLocked = (packageName: string, locked: boolean) =>
    setApps(current =>
      current.map(item =>
        item.package_name === packageName ? { ...item, is_locked: locked ? 1 : 0 } : item,
      ),
    );

  // The switch changes at once; saving happens behind it.
  const toggleLock = async (app: ProtectedApp) => {
    if (userId === null) return;
    const isLocked = app.is_locked === 1;
    setLocked(app.package_name, !isLocked);
    setError(null);
    setInfo(
      isLocked
        ? `${app.app_name} is unlocked.`
        : `${app.app_name} is locked. Tap its name to test opening it.`,
    );
    try {
      if (isLocked) {
        await unlockApp(userId, app.package_name);
      } else {
        await lockApp(userId, app.package_name, app.app_name);
      }
    } catch (toggleError) {
      console.warn('Failed to update app lock state:', toggleError);
      setLocked(app.package_name, isLocked);
      setInfo(null);
      setError(`Could not change ${app.app_name}. Please try again.`);
    }
  };

  // Simulates opening the app, applying Guest Mode, Stay Mode and the lock.
  const testOpen = async (app: ProtectedApp) => {
    if (userId === null) return;
    const decision = await checkAppAccess(userId, app.package_name);
    const params = {
      appName: app.app_name,
      emoji: appEmoji(app.package_name),
      packageName: app.package_name,
    };
    if (decision.status === 'open') {
      navigation.navigate('AppLocked', { ...params, granted: true });
    } else {
      navigation.navigate('AppLocked', params);
    }
  };

  const filteredApps = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return apps;
    return apps.filter(app => app.app_name.toLowerCase().includes(normalized));
  }, [apps, query]);

  const lockedCount = apps.filter(app => app.is_locked === 1).length;

  const confirmUnlockAll = () => {
    if (userId === null || lockedCount === 0) return;
    Alert.alert(
      'Unlock every app?',
      `All ${lockedCount} locked ${lockedCount === 1 ? 'app' : 'apps'} will open without the passcode.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Unlock all',
          style: 'destructive',
          onPress: async () => {
            const before = apps;
            setApps(current => current.map(item => ({ ...item, is_locked: 0 })));
            setError(null);
            try {
              const count = await unlockAllApps(userId);
              setInfo(`${count} ${count === 1 ? 'app is' : 'apps are'} now unlocked.`);
            } catch (unlockError) {
              console.warn('Failed to unlock all apps:', unlockError);
              setApps(before);
              setInfo(null);
              setError('Could not unlock all apps. Please try again.');
            }
          },
        },
      ],
    );
  };

  return (
    <Screen scroll>
      <LockNestHeader
        title="App Lock"
        subtitle={loaded ? `${lockedCount} of ${apps.length} apps locked` : 'Loading your apps…'}
        onBack={() => navigation.goBack()}
      />

      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search apps"
        placeholderTextColor={colors.textMuted}
        style={styles.search}
      />

      {nativeBlocking ? (
        <BlockerStatus />
      ) : (
        <Notice>
          Preview mode: LockNest saves your locks here, and tapping an app's name shows exactly what
          happens when someone opens it. Blocking other apps system-wide needs the LockNest Android
          app (APK).
        </Notice>
      )}

      {error ? <Notice tone="error">{error}</Notice> : null}
      {info ? <Notice tone="success">{info}</Notice> : null}

      {loaded && lockedCount > 0 ? (
        <Pressable
          accessibilityLabel="Unlock every app"
          onPress={confirmUnlockAll}
          style={({ pressed }) => [styles.unlockAll, pressed ? { opacity: 0.7 } : null]}>
          <Text style={styles.unlockAllText}>🔓  Unlock all {lockedCount} apps</Text>
        </Pressable>
      ) : null}

      {filteredApps.length === 0 && apps.length > 0 ? (
        <Text style={styles.empty}>No app matches “{query}”.</Text>
      ) : null}

      {!loaded && !error ? (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.loadingText}>Reading the apps on this phone…</Text>
        </View>
      ) : null}

      <View style={styles.list}>
        {filteredApps.map(app => {
          const isLocked = app.is_locked === 1;
          return (
            <View key={app.id} style={styles.appRow}>
              <Pressable
                style={styles.appMain}
                onPress={() => testOpen(app)}
                accessibilityHint="Shows what happens when this app is opened">
                <View style={styles.appIcon}>
                  <Text style={styles.appIconText}>{appEmoji(app.package_name)}</Text>
                </View>
                <View style={styles.appMeta}>
                  <Text style={styles.appName}>{app.app_name}</Text>
                  <Text style={styles.appState}>{isLocked ? 'Protected · tap to test' : 'Not protected'}</Text>
                </View>
              </Pressable>
              <Pressable
                accessibilityRole="switch"
                accessibilityState={{ checked: isLocked }}
                accessibilityLabel={`${isLocked ? 'Unlock' : 'Lock'} ${app.app_name}`}
                onPress={() => toggleLock(app)}
                style={[styles.statusPill, isLocked ? styles.locked : styles.unlocked]}>
                <Text style={[styles.statusText, isLocked ? styles.lockedText : styles.unlockedText]}>
                  {isLocked ? '🔒 Locked' : 'Lock'}
                </Text>
              </Pressable>
            </View>
          );
        })}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: colors.text,
    marginBottom: 16,
    fontSize: 15,
  },
  accessibilityButton: {
    marginBottom: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(77,163,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(77,163,255,0.35)',
  },
  accessibilityText: {
    color: colors.primarySoft,
    fontWeight: '700',
    textAlign: 'center',
  },
  helpText: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 14,
  },
  unlockAll: {
    marginBottom: 12,
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: 'center',
    backgroundColor: 'rgba(255,189,89,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,189,89,0.45)',
  },
  unlockAllText: {
    color: colors.amber,
    fontWeight: '800',
    fontSize: 14,
  },
  empty: {
    color: colors.textMuted,
    textAlign: 'center',
    marginVertical: 16,
  },
  list: {
    gap: 10,
  },
  loading: {
    alignItems: 'center',
    paddingVertical: 28,
    gap: 10,
  },
  loadingText: {
    color: colors.textMuted,
    fontSize: 13,
  },
  appRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.panel,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  appMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  appIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: colors.panelStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  appIconText: {
    fontSize: 20,
  },
  appMeta: {
    flex: 1,
  },
  appName: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
  },
  appState: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  statusPill: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
  },
  locked: {
    backgroundColor: 'rgba(77,163,255,0.16)',
    borderColor: 'rgba(77,163,255,0.5)',
  },
  unlocked: {
    backgroundColor: 'transparent',
    borderColor: colors.border,
  },
  statusText: {
    fontSize: 13,
    fontWeight: '800',
  },
  lockedText: {
    color: colors.primarySoft,
  },
  unlockedText: {
    color: colors.textMuted,
  },
});
