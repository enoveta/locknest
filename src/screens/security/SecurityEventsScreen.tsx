import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../types/navigation';
import { LockNestCard } from '../../components/LockNestCard';
import { LockNestHeader } from '../../components/LockNestHeader';
import { Screen } from '../../components/Screen';
import { EventRow } from '../../components/EventRow';
import { Notice } from '../../components/Notice';
import { colors } from '../../theme';
import { getEvidenceForEvent, listSecurityEvents } from '../../services/securityService';
import { ensureLocalUser } from '../../services/userService';
import { EVENT_TYPES } from '../../constants/events';
import type { SecurityEvent } from '../../database/repositories/securityRepository';

type Props = NativeStackScreenProps<RootStackParamList, 'SecurityEvents'>;

const FILTERS: Array<{ key: string; label: string; types: string[] | null }> = [
  { key: 'all', label: 'All', types: null },
  {
    key: 'alerts',
    label: 'Alerts',
    types: [EVENT_TYPES.UNLOCK_FAILED, EVENT_TYPES.INTRUDER_DETECTED],
  },
  {
    key: 'apps',
    label: 'App locks',
    types: [EVENT_TYPES.APP_LOCKED, EVENT_TYPES.APP_UNLOCKED],
  },
  {
    key: 'modes',
    label: 'Modes',
    types: [
      EVENT_TYPES.STAY_ACTIVATED,
      EVENT_TYPES.STAY_DEACTIVATED,
      EVENT_TYPES.GUEST_ACTIVATED,
      EVENT_TYPES.GUEST_DEACTIVATED,
      EVENT_TYPES.LOCKNEST_PAUSED,
      EVENT_TYPES.LOCKNEST_RESUMED,
    ],
  },
];

export function SecurityEventsScreen({ navigation }: Props) {
  const [events, setEvents] = useState<SecurityEvent[]>([]);
  const [filter, setFilter] = useState('all');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      ensureLocalUser()
        .then(user => listSecurityEvents(user.id))
        .then(rows => {
          if (active) {
            setEvents(rows);
            setError(null);
          }
        })
        .catch(() => active && setError('Could not load security events.'))
        .finally(() => active && setLoading(false));
      return () => {
        active = false;
      };
    }, []),
  );

  const visible = useMemo(() => {
    const types = FILTERS.find(item => item.key === filter)?.types;
    return types ? events.filter(event => types.includes(event.event_type)) : events;
  }, [events, filter]);

  const openIntruder = async (event: SecurityEvent) => {
    const evidence = await getEvidenceForEvent(event.id).catch(() => []);
    const photo = evidence.find(item => !item.deleted_at);
    navigation.navigate('Intruder', {
      photoPath: photo?.file_path,
      cameraError: photo ? undefined : 'No photo was stored for this attempt.',
    });
  };

  return (
    <Screen scroll>
      <LockNestHeader
        title="Security Events"
        subtitle={`${events.length} recorded on this device`}
        onBack={() => navigation.goBack()}
      />

      <View style={styles.filters}>
        {FILTERS.map(item => (
          <Pressable
            key={item.key}
            onPress={() => setFilter(item.key)}
            style={[styles.chip, filter === item.key ? styles.chipOn : null]}>
            <Text style={[styles.chipText, filter === item.key ? styles.chipTextOn : null]}>
              {item.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {error ? <Notice tone="error">{error}</Notice> : null}

      <LockNestCard>
        {loading ? (
          <Text style={styles.empty}>Loading…</Text>
        ) : visible.length === 0 ? (
          <Text style={styles.empty}>No events here yet.</Text>
        ) : (
          visible.map((event, index) => (
            <View key={event.id} style={index > 0 ? styles.divider : null}>
              <EventRow
                event={event}
                onPress={
                  event.event_type === EVENT_TYPES.INTRUDER_DETECTED
                    ? () => openIntruder(event)
                    : undefined
                }
              />
            </View>
          ))
        )}
      </LockNestCard>
    </Screen>
  );
}

const styles = StyleSheet.create({
  filters: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  chipOn: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipText: {
    color: colors.text,
    fontWeight: '700',
    fontSize: 13,
  },
  chipTextOn: {
    color: '#04101d',
  },
  divider: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  empty: {
    color: colors.textMuted,
    paddingVertical: 12,
    textAlign: 'center',
  },
});
