import React, { useCallback, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../types/navigation';
import { LockNestButton } from '../../components/LockNestButton';
import { LockNestCard } from '../../components/LockNestCard';
import { LockNestHeader } from '../../components/LockNestHeader';
import { Screen } from '../../components/Screen';
import { Notice } from '../../components/Notice';
import { colors } from '../../theme';
import { ensureLocalUser, getDeviceId } from '../../services/userService';
import { loadSettings, saveSettings } from '../../services/settingsService';
import { listProtectedApps } from '../../services/appLockService';
import { listSecurityEvents } from '../../services/securityService';
import { PROFILE } from '../../constants/events';

type Props = NativeStackScreenProps<RootStackParamList, 'Profile'>;

const MAX_NAME_LENGTH = 40;

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] ?? 'L').slice(0, 2);
  return letters.toUpperCase();
}

export function ProfileScreen({ navigation }: Props) {
  const [userId, setUserId] = useState<number | null>(null);
  const [name, setName] = useState<string>(PROFILE.displayName);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(false);
  const [deviceId, setDeviceId] = useState('');
  const [memberSince, setMemberSince] = useState('');
  const [stats, setStats] = useState({ locked: 0, events: 0 });
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        const user = await ensureLocalUser();
        const [settings, id, apps, events] = await Promise.all([
          loadSettings(user.id),
          getDeviceId(),
          listProtectedApps(user.id),
          listSecurityEvents(user.id),
        ]);
        if (!active) return;
        setUserId(user.id);
        setName(settings.displayName);
        setDeviceId(id);
        setMemberSince(new Date(user.created_at).toLocaleDateString());
        setStats({ locked: apps.filter(app => app.is_locked === 1).length, events: events.length });
      })().catch(() => active && setMessage({ tone: 'error', text: 'Could not load your profile.' }));
      return () => {
        active = false;
      };
    }, []),
  );

  const startEditing = () => {
    setDraft(name);
    setEditing(true);
    setMessage(null);
  };

  const saveName = async () => {
    const trimmed = draft.trim();
    if (!trimmed) {
      setMessage({ tone: 'error', text: 'Please enter a name.' });
      return;
    }
    if (userId === null) return;
    try {
      await saveSettings(userId, { displayName: trimmed });
      setName(trimmed);
      setEditing(false);
      setMessage({ tone: 'success', text: 'Profile saved.' });
    } catch {
      setMessage({ tone: 'error', text: 'Could not save your name.' });
    }
  };

  return (
    <Screen scroll>
      <LockNestHeader title="Profile" subtitle="Account overview" onBack={() => navigation.goBack()} />

      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}

      <LockNestCard style={styles.card}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{initials(editing ? draft || name : name)}</Text>
        </View>
        {editing ? (
          <TextInput
            value={draft}
            onChangeText={setDraft}
            autoFocus
            maxLength={MAX_NAME_LENGTH}
            placeholder="Your name"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
            returnKeyType="done"
            onSubmitEditing={saveName}
          />
        ) : (
          <Text style={styles.name}>{name}</Text>
        )}
        <Text style={styles.role}>Owner of this device</Text>
        <Text style={styles.tagline}>{PROFILE.tagline}</Text>
      </LockNestCard>

      <View style={styles.statsRow}>
        <LockNestCard style={styles.stat}>
          <Text style={styles.statValue}>{stats.locked}</Text>
          <Text style={styles.statLabel}>Locked apps</Text>
        </LockNestCard>
        <LockNestCard style={styles.stat}>
          <Text style={styles.statValue}>{stats.events}</Text>
          <Text style={styles.statLabel}>Security events</Text>
        </LockNestCard>
      </View>

      <LockNestCard style={styles.details}>
        <Text style={styles.label}>Device ID</Text>
        <Text style={styles.value}>{deviceId || '…'}</Text>
        <Text style={styles.label}>Using LockNest since</Text>
        <Text style={styles.value}>{memberSince || '…'}</Text>
        <Text style={styles.label}>Data</Text>
        <Text style={styles.value}>Stored only on this device. No account or server.</Text>
      </LockNestCard>

      {editing ? (
        <View style={styles.actions}>
          <LockNestButton title="Save" onPress={saveName} />
          <LockNestButton title="Cancel" variant="ghost" onPress={() => setEditing(false)} />
        </View>
      ) : (
        <LockNestButton title="Edit name" variant="secondary" onPress={startEditing} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    marginBottom: 14,
  },
  avatar: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: 'rgba(77,163,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  avatarText: {
    color: colors.text,
    fontSize: 28,
    fontWeight: '800',
  },
  name: {
    color: colors.text,
    fontSize: 22,
    fontWeight: '700',
    textAlign: 'center',
  },
  input: {
    alignSelf: 'stretch',
    color: colors.text,
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
    borderBottomWidth: 1,
    borderBottomColor: colors.primary,
    paddingVertical: 6,
  },
  role: {
    color: colors.textMuted,
    marginTop: 6,
    fontSize: 14,
  },
  tagline: {
    color: colors.primarySoft,
    marginTop: 16,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
  },
  statsRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 14,
  },
  stat: {
    flex: 1,
    alignItems: 'center',
  },
  statValue: {
    color: colors.text,
    fontSize: 26,
    fontWeight: '800',
  },
  statLabel: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: 4,
  },
  details: {
    marginBottom: 18,
  },
  label: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    marginTop: 8,
  },
  value: {
    color: colors.text,
    fontSize: 15,
    marginTop: 4,
    marginBottom: 4,
  },
  actions: {
    gap: 10,
  },
});
