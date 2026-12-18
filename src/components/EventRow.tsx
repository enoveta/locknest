import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';
import { eventLabel, eventTone, type EventTone } from '../services/securityService';
import { formatEventTime } from '../utils/time';
import { findCatalogApp } from '../constants/apps';
import type { SecurityEvent } from '../database/repositories/securityRepository';

const toneColors: Record<EventTone, string> = {
  blue: colors.primary,
  green: colors.green,
  red: colors.red,
  purple: colors.purple,
  amber: colors.amber,
  gray: colors.textMuted,
};

type Props = {
  event: SecurityEvent;
  onPress?: () => void;
};

/** One security event: coloured marker, what happened, which app, and when. */
export function EventRow({ event, onPress }: Props) {
  const appName = event.package_name ? findCatalogApp(event.package_name)?.name : undefined;
  const detail = [event.description, appName && !event.description?.includes(appName) ? appName : null]
    .filter(Boolean)
    .join(' · ');

  return (
    <Pressable onPress={onPress} disabled={!onPress} style={styles.row}>
      <View style={[styles.marker, { backgroundColor: toneColors[eventTone(event.event_type)] }]} />
      <View style={styles.meta}>
        <Text style={styles.title}>{eventLabel(event.event_type)}</Text>
        {detail ? <Text style={styles.detail}>{detail}</Text> : null}
      </View>
      <Text style={styles.time}>{formatEventTime(event.created_at)}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 10,
  },
  marker: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginTop: 5,
    marginRight: 12,
  },
  meta: {
    flex: 1,
  },
  title: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
    textTransform: 'capitalize',
  },
  detail: {
    color: colors.textMuted,
    fontSize: 13,
    marginTop: 3,
  },
  time: {
    color: colors.textMuted,
    fontSize: 12,
    marginLeft: 8,
    marginTop: 2,
  },
});
