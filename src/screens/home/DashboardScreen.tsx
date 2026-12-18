import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { BlockerStatus } from '../../components/BlockerStatus';
import { BlockerSetupPrompt } from '../../components/BlockerSetupPrompt';
import { LockControls } from '../../components/LockControls';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../types/navigation';
import { LockNestCard } from '../../components/LockNestCard';
import { Screen } from '../../components/Screen';
import { EventRow } from '../../components/EventRow';
import { Notice } from '../../components/Notice';
import { colors, typography } from '../../theme';
import { bootstrapApp } from '../../services/bootstrapService';
import type { BootstrapState } from '../../services/bootstrapService';

type Props = NativeStackScreenProps<RootStackParamList, 'Dashboard'>;

const shortcuts: Array<{ title: string; icon: string; route: keyof RootStackParamList }> = [
  { title: 'App Lock', icon: '🔐', route: 'AppLock' },
  { title: 'Stay Mode', icon: '🏠', route: 'StayMode' },
  { title: 'Guest Mode', icon: '👥', route: 'GuestMode' },
  { title: 'Security', icon: '🛡️', route: 'SecurityEvents' },
  { title: 'Voice', icon: '🎙️', route: 'VoiceAssistant' },
  { title: 'Settings', icon: '⚙️', route: 'Settings' },
];

/** The last Dashboard data, shown at once when the screen opens again. */
let lastState: BootstrapState | null = null;

export function DashboardScreen({ navigation }: Props) {
  const [state, setState] = useState<BootstrapState | null>(lastState);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const activeRef = useRef(true);

  const reload = useCallback(() => {
    bootstrapApp()
      .then(nextState => {
        lastState = nextState;
        if (activeRef.current) {
          setState(nextState);
          setError(null);
        }
      })
      .catch(loadError => {
        console.warn('Failed to load the dashboard:', loadError);
        if (activeRef.current) setError('Could not load your security status. Open another screen and come back to retry.');
      });
  }, []);

  // Reload every time the Dashboard comes back into view.
  useFocusEffect(
    useCallback(() => {
      activeRef.current = true;
      reload();
      return () => {
        activeRef.current = false;
      };
    }, [reload]),
  );

  // A timed pause ends by itself: refresh the screen when it does.
  const pausedUntil = state?.paused?.until ?? null;
  useEffect(() => {
    if (pausedUntil === null) return;
    const timer = setTimeout(reload, Math.max(0, pausedUntil - Date.now()) + 500);
    return () => clearTimeout(timer);
  }, [pausedUntil, reload]);

  const loading = state === null;
  const lockedCount = state?.lockedApps.filter(app => app.is_locked === 1).length ?? 0;
  const paused = state?.paused ?? null;
  const secure = lockedCount > 0 && !paused;
  // "Security alerts" in Settings controls this banner.
  const recentIntruder = state?.settings.notificationsEnabled && state.events.find(
    event =>
      event.event_type === 'INTRUDER_DETECTED' &&
      Date.now() - new Date(event.created_at).getTime() < 24 * 60 * 60 * 1000,
  );

  const statusCards = [
    {
      label: 'Locked apps',
      value: loading ? '–' : String(lockedCount),
      style: styles.blue,
      route: 'AppLock' as const,
    },
    {
      label: 'Security events',
      value: loading ? '–' : String(state.events.length),
      style: styles.green,
      route: 'SecurityEvents' as const,
    },
    {
      label: 'Stay Mode',
      value: loading ? '–' : state.stayModeActive ? 'On' : 'Off',
      style: state?.stayModeActive ? styles.purple : styles.gray,
      route: 'StayMode' as const,
    },
    {
      label: 'Guest Mode',
      value: loading ? '–' : state.guestModeActive ? 'On' : 'Off',
      style: state?.guestModeActive ? styles.green : styles.gray,
      route: 'GuestMode' as const,
    },
  ];

  return (
    <Screen scroll>
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.eyebrow}>LOCKNEST</Text>
          <Text style={styles.title}>Dashboard</Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable
            accessibilityLabel="Open profile"
            style={styles.iconButton}
            onPress={() => navigation.navigate('Profile')}>
            <Text style={styles.iconText}>👤</Text>
          </Pressable>
          <Pressable
            accessibilityLabel="Lock LockNest now"
            style={styles.iconButton}
            onPress={() => navigation.reset({ index: 0, routes: [{ name: 'Passcode', params: { mode: 'unlock' } }] })}>
            <Text style={styles.iconText}>🔒</Text>
          </Pressable>
        </View>
      </View>

      {error ? <Notice tone="error">{error}</Notice> : null}
      {recentIntruder ? (
        <Pressable onPress={() => navigation.navigate('Intruder')}>
          <Notice tone="error">
            Intruder alert: {recentIntruder.description ?? 'too many wrong passcodes'}. Tap to see the photo.
          </Notice>
        </Pressable>
      ) : null}

      <BlockerStatus onlyWhenOff />
      <BlockerSetupPrompt />

      {message ? <Notice tone="success">{message}</Notice> : null}

      <LockNestCard variant="accent" style={styles.heroCard}>
        <Text style={styles.heroLabel}>Security status</Text>
        <Text style={styles.heroValue}>
          {loading ? 'Checking…' : paused ? 'LockNest is paused' : secure ? 'All systems secure' : 'Nothing is locked yet'}
        </Text>
        <Text style={styles.heroMeta}>
          {loading
            ? 'Reading your locks'
            : paused
            ? 'Every app opens without the passcode until you turn LockNest back on.'
            : secure
            ? `${lockedCount} ${lockedCount === 1 ? 'app' : 'apps'} protected by your passcode`
            : 'Open App Lock and choose the apps to protect.'}
          {state?.guestModeActive ? ' · Guest Mode on' : ''}
          {state?.stayModeActive ? ' · Stay Mode on' : ''}
        </Text>
      </LockNestCard>

      <LockControls
        userId={state?.user.id ?? null}
        lockedCount={lockedCount}
        paused={paused}
        onChanged={text => {
          setMessage(text);
          reload();
        }}
      />

      <View style={styles.statusGrid}>
        {statusCards.map(card => (
          <Pressable
            key={card.label}
            style={styles.statCard}
            onPress={() => navigation.navigate(card.route)}>
            <Text style={styles.statLabel}>{card.label}</Text>
            <Text style={[styles.statValue, card.style]}>{card.value}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.sectionLabel}>Quick actions</Text>
      <View style={styles.quickGrid}>
        {shortcuts.map(item => (
          <Pressable
            key={item.title}
            style={({ pressed }) => [styles.quickTile, pressed ? styles.pressed : null]}
            onPress={() =>
              item.route === 'VoiceAssistant'
                ? navigation.navigate('VoiceAssistant', { listen: true })
                : navigation.navigate(item.route as never)
            }>
            <Text style={styles.quickIcon}>{item.icon}</Text>
            <Text style={styles.quickText}>{item.title}</Text>
          </Pressable>
        ))}
      </View>

      <LockNestCard>
        <View style={styles.activityHeader}>
          <Text style={styles.sectionLabelInline}>Recent security activity</Text>
          <Pressable onPress={() => navigation.navigate('SecurityEvents')} hitSlop={8}>
            <Text style={styles.link}>See all</Text>
          </Pressable>
        </View>
        {(state?.events ?? []).length === 0 ? (
          <Text style={styles.empty}>No activity yet.</Text>
        ) : (
          (state?.events ?? []).slice(0, 4).map(event => <EventRow key={event.id} event={event} />)
        )}
      </LockNestCard>
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
    marginTop: 8,
  },
  headerActions: {
    flexDirection: 'row',
    gap: 10,
  },
  eyebrow: {
    color: colors.primarySoft,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.6,
  },
  title: {
    ...typography.heading,
    color: colors.text,
    marginTop: 4,
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.panelStrong,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  iconText: {
    fontSize: 18,
  },
  heroCard: {
    marginBottom: 18,
  },
  heroLabel: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  heroValue: {
    marginTop: 8,
    color: colors.text,
    fontSize: 24,
    fontWeight: '700',
  },
  heroMeta: {
    marginTop: 8,
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 19,
  },
  statusGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  statCard: {
    width: '48%',
    backgroundColor: colors.panel,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    marginBottom: 12,
  },
  statLabel: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 8,
  },
  statValue: {
    fontSize: 24,
    fontWeight: '700',
  },
  green: { color: colors.green },
  blue: { color: colors.primarySoft },
  purple: { color: colors.purple },
  gray: { color: colors.textMuted },
  sectionLabel: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 12,
  },
  sectionLabelInline: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
  },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  quickTile: {
    width: '31%',
    aspectRatio: 1.05,
    backgroundColor: colors.panel,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  pressed: {
    backgroundColor: colors.panelStrong,
  },
  quickIcon: {
    fontSize: 26,
    marginBottom: 8,
  },
  quickText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  activityHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  link: {
    color: colors.primarySoft,
    fontWeight: '700',
    fontSize: 13,
  },
  empty: {
    color: colors.textMuted,
    marginTop: 10,
  },
});
