import React, { useEffect, useState } from 'react';
import { Alert, Image, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../types/navigation';
import { LockNestButton } from '../../components/LockNestButton';
import { LockNestCard } from '../../components/LockNestCard';
import { LockNestHeader } from '../../components/LockNestHeader';
import { colors } from '../../theme';
import { Screen } from '../../components/Screen';
import { ensureLocalUser } from '../../services/userService';
import { loadLatestIntruderPhoto, removeIntruderPhoto } from '../../services/intruderCaptureService';
import { toFileUri } from '../../utils/unlockPolicy';

type Props = NativeStackScreenProps<RootStackParamList, 'Intruder'>;

export function IntruderDetectedScreen({ navigation, route }: Props) {
  const lockedOut = route.params?.lockedOut ?? false;
  const retry = route.params?.retry;
  const cameraError = route.params?.cameraError;
  const [photoPath, setPhotoPath] = useState(route.params?.photoPath);
  const [deleted, setDeleted] = useState(false);

  const confirmDelete = () => {
    if (!photoPath) return;
    Alert.alert('Delete this photo?', 'It will be removed from your phone. This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          const path = photoPath;
          void removeIntruderPhoto(path)
            .then(() => {
              setPhotoPath(undefined);
              setDeleted(true);
            })
            .catch(() => Alert.alert('Could not delete the photo', 'Please try again.'));
        },
      },
    ]);
  };

  useEffect(() => {
    // Opened from the Dashboard alert: show the newest stored photo.
    if (photoPath || lockedOut || cameraError || deleted) {
      return;
    }
    ensureLocalUser()
      .then(user => loadLatestIntruderPhoto(user.id))
      .then(path => {
        if (path) {
          setPhotoPath(path);
        }
      })
      .catch(() => undefined);
  }, [cameraError, deleted, lockedOut, photoPath]);

  return (
    <Screen scroll>
      <LockNestHeader
        title="Intruder Detected"
        subtitle="Security notice"
        onBack={lockedOut ? undefined : () => navigation.goBack()}
      />

      <LockNestCard variant="accent" style={styles.hero}>
        <Text style={styles.badge}>ALERT</Text>
        <Text style={styles.title}>Unauthorized access attempt</Text>
        <Text style={styles.meta}>
          Too many wrong passcodes were entered. LockNest recorded the attempt
          {photoPath ? ' and took a photo with the front camera.' : '.'}
        </Text>
      </LockNestCard>

      <LockNestCard style={styles.details}>
        <Text style={styles.label}>Status</Text>
        <Text style={styles.value}>
          {lockedOut ? 'Access is still blocked.' : 'The attempt is saved in Security Events.'}
        </Text>
        <Text style={styles.label}>Evidence</Text>
        {photoPath ? (
          <>
            <Image source={{ uri: toFileUri(photoPath) }} style={styles.photo} resizeMode="cover" />
            {lockedOut ? null : (
              <LockNestButton title="Delete photo" variant="danger" onPress={confirmDelete} style={styles.delete} />
            )}
          </>
        ) : (
          <Text style={styles.value}>
            {deleted
              ? 'The photo was deleted.'
              : cameraError ?? 'No photo was stored. The time of the attempt is still saved.'}
          </Text>
        )}
      </LockNestCard>

      <View style={styles.actions}>
        {lockedOut ? (
          <LockNestButton
            title="Try passcode again"
            onPress={() => navigation.replace('Passcode', retry ?? { mode: 'unlock' })}
          />
        ) : (
          <>
            <LockNestButton title="Review Events" onPress={() => navigation.navigate('SecurityEvents')} />
            <LockNestButton title="Go to Dashboard" variant="secondary" onPress={() => navigation.navigate('Dashboard')} />
          </>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: {
    marginBottom: 16,
  },
  badge: {
    color: colors.red,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginBottom: 8,
  },
  title: {
    color: colors.text,
    fontSize: 28,
    fontWeight: '700',
    marginBottom: 8,
  },
  meta: {
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 20,
  },
  details: {
    marginBottom: 20,
  },
  label: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    marginTop: 10,
  },
  value: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '600',
    marginTop: 6,
  },
  photo: {
    width: '100%',
    height: 220,
    borderRadius: 16,
    marginTop: 10,
    backgroundColor: colors.panel,
  },
  actions: {
    gap: 12,
  },
  delete: {
    marginTop: 12,
  },
});
