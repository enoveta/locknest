import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../types/navigation';
import { LockNestButton } from '../../components/LockNestButton';
import { LockNestCard } from '../../components/LockNestCard';
import { LockNestHeader } from '../../components/LockNestHeader';
import { Screen } from '../../components/Screen';
import { Notice } from '../../components/Notice';
import { BlockerStatus } from '../../components/BlockerStatus';
import { colors } from '../../theme';
import {
  activateStayMode,
  deactivateStayMode,
  getLastStayApp,
  getStayInfo,
  type StayInfo,
} from '../../services/stayModeService';
import { ensureLocalUser } from '../../services/userService';
import { appEmoji } from '../../services/appLockService';
import {
  isBlockerEnabled,
  isInstalledAppsBridgeAvailable,
  listInstalledApps,
  openLockedPackage,
  type InstalledApp,
} from '../../services/installedAppsService';

type Props = NativeStackScreenProps<RootStackParamList, 'StayMode'>;

export function StayModeScreen({ navigation }: Props) {
  const native = isInstalledAppsBridgeAvailable();
  const [userId, setUserId] = useState<number | null>(null);
  const [stay, setStay] = useState<StayInfo | null>(null);
  const [apps, setApps] = useState<InstalledApp[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const busy = useRef(false); // ignores a second tap while a change is saving

  const load = useCallback(async () => {
    try {
      const user = await ensureLocalUser();
      setUserId(user.id);
      const [current, installed, last] = await Promise.all([
        getStayInfo(user.id),
        listInstalledApps(),
        getLastStayApp(user.id),
      ]);
      setStay(current);
      setApps(installed);
      setSelected(prev => prev ?? current?.packageName ?? last?.packageName ?? null);
    } catch (error) {
      console.warn('Failed to load Stay Mode:', error);
      setMessage({ tone: 'error', text: 'Could not load Stay Mode. Please try again.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = needle ? apps.filter(app => app.appName.toLowerCase().includes(needle)) : apps;
    // Keep the chosen app at the top so it is easy to see.
    return [...list].sort((a, b) =>
      a.packageName === selected ? -1 : b.packageName === selected ? 1 : 0,
    );
  }, [apps, query, selected]);

  const chosen = apps.find(app => app.packageName === selected) ?? null;

  const start = async () => {
    if (userId === null || busy.current) return;
    if (!chosen) {
      setMessage({ tone: 'error', text: 'Choose the app the phone should stay in.' });
      return;
    }
    busy.current = true;
    try {
      if (native && !(await isBlockerEnabled())) {
        setMessage({
          tone: 'error',
          text: 'Stay Mode needs app blocking. Turn it on with the button above, then try again.',
        });
        return;
      }
      const info = await activateStayMode(userId, chosen.packageName, chosen.appName);
      setStay(info);
      if (native) {
        // Open the app straight away; leaving it now needs the passcode.
        await openLockedPackage(info.packageName).catch(() => undefined);
      } else {
        setMessage({
          tone: 'success',
          text: `Stay Mode is on for ${info.appName}. On the phone app, LockNest opens ${info.appName} and asks for the passcode before anyone can leave it.`,
        });
      }
    } catch (error) {
      console.warn('Failed to start Stay Mode:', error);
      setMessage({ tone: 'error', text: 'Could not turn on Stay Mode.' });
    } finally {
      busy.current = false;
    }
  };

  const stop = async () => {
    if (userId === null || busy.current) return;
    busy.current = true;
    try {
      await deactivateStayMode(userId);
      setStay(null);
      setMessage({ tone: 'success', text: 'Stay Mode is off. The phone can leave the app again.' });
    } catch (error) {
      console.warn('Failed to stop Stay Mode:', error);
      setMessage({ tone: 'error', text: 'Could not turn off Stay Mode.' });
    } finally {
      busy.current = false;
    }
  };

  return (
    <Screen scroll>
      <LockNestHeader title="Stay Mode" subtitle="Keep the phone in one app" onBack={() => navigation.goBack()} />

      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
      <BlockerStatus onlyWhenOff />

      <LockNestCard variant={stay ? 'accent' : 'soft'} style={styles.hero}>
        <Text style={[styles.badge, stay ? styles.badgeOn : styles.badgeOff]}>{stay ? 'ON' : 'OFF'}</Text>
        <Text style={styles.title}>
          {stay ? `Staying in ${stay.appName}` : 'Stay Mode is off'}
        </Text>
        <Text style={styles.meta}>
          {stay
            ? `Everything inside ${stay.appName} works. Going home, to recent apps or to another app asks for your passcode, which ends Stay Mode.`
            : 'Choose one app and start. The phone then stays in that app: everything inside it works, but nobody can leave it without your passcode.'}
        </Text>
      </LockNestCard>

      {stay ? (
        <View style={styles.actions}>
          {native ? (
            <LockNestButton
              title={`Open ${stay.appName}`}
              onPress={() => void openLockedPackage(stay.packageName).catch(() => undefined)}
            />
          ) : null}
          <LockNestButton title="Turn off Stay Mode" variant="danger" onPress={stop} />
        </View>
      ) : (
        <>
          <LockNestButton
            title={chosen ? `Start Stay Mode in ${chosen.appName}` : 'Choose an app below'}
            onPress={start}
            disabled={!chosen || loading}
            style={styles.startButton}
          />

          <Text style={styles.sectionTitle}>Which app should the phone stay in?</Text>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search apps"
            placeholderTextColor={colors.textMuted}
            style={styles.search}
          />
          {loading ? (
            <Text style={styles.muted}>Loading apps…</Text>
          ) : (
            <View style={styles.list}>
              {filtered.map(app => {
                const isChosen = app.packageName === selected;
                return (
                  <Pressable
                    key={app.packageName}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: isChosen }}
                    onPress={() => setSelected(app.packageName)}
                    style={({ pressed }) => [styles.row, isChosen ? styles.rowChosen : null, pressed ? styles.pressed : null]}>
                    <Text style={styles.emoji}>{appEmoji(app.appName)}</Text>
                    <Text style={styles.name}>{app.appName}</Text>
                    <View style={[styles.radio, isChosen ? styles.radioOn : null]}>
                      {isChosen ? <View style={styles.radioDot} /> : null}
                    </View>
                  </Pressable>
                );
              })}
              {filtered.length === 0 ? <Text style={styles.muted}>No app matches “{query}”.</Text> : null}
            </View>
          )}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { marginBottom: 16 },
  badge: { fontSize: 12, fontWeight: '800', letterSpacing: 1.5, marginBottom: 8 },
  badgeOn: { color: colors.green },
  badgeOff: { color: colors.amber },
  title: { color: colors.text, fontSize: 24, fontWeight: '800', marginBottom: 8 },
  meta: { color: colors.textMuted, lineHeight: 20 },
  actions: { gap: 10 },
  startButton: { marginBottom: 20 },
  sectionTitle: { color: colors.text, fontSize: 16, fontWeight: '700', marginBottom: 10 },
  search: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: colors.text,
    fontSize: 15,
    marginBottom: 12,
  },
  muted: { color: colors.textMuted, paddingVertical: 8 },
  list: { gap: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.panel,
  },
  rowChosen: { borderColor: colors.primary },
  pressed: { opacity: 0.75 },
  emoji: { fontSize: 22 },
  name: { flex: 1, color: colors.text, fontSize: 15, fontWeight: '600' },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { borderColor: colors.primary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
});
