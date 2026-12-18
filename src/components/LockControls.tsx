import React, { useState } from 'react';
import { Alert, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';
import { unlockAllApps } from '../services/appLockService';
import {
  PAUSE_CHOICES,
  pauseLockNest,
  pauseUntilText,
  resumeLockNest,
  type PauseState,
} from '../services/pauseService';

type Props = {
  userId: number | null;
  lockedCount: number;
  paused: PauseState | null;
  /** Called after a change, so the screen can reload. */
  onChanged: (message: string) => void;
};

/**
 * The two big switches: unlock every app at once, and pause LockNest
 * completely (nothing is locked, Stay Mode and Guest Mode end) for a while
 * or until it is turned back on.
 */
export function LockControls({ userId, lockedCount, paused, onChanged }: Props) {
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);

  const run = async (work: () => Promise<string>) => {
    if (userId === null || busy) return;
    setBusy(true);
    try {
      onChanged(await work());
    } catch (error) {
      console.warn('LockNest control failed:', error);
      onChanged('Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const confirmUnlockAll = () => {
    if (userId === null) return;
    if (lockedCount === 0) {
      onChanged('No app is locked right now.');
      return;
    }
    Alert.alert(
      'Unlock every app?',
      `All ${lockedCount} locked ${lockedCount === 1 ? 'app' : 'apps'} will open without the passcode. You can lock them again in App Lock.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Unlock all',
          style: 'destructive',
          onPress: () =>
            void run(async () => {
              const count = await unlockAllApps(userId);
              return `${count} ${count === 1 ? 'app is' : 'apps are'} now unlocked.`;
            }),
        },
      ],
    );
  };

  const pause = (minutes: number | null) => {
    setChoosing(false);
    void run(async () => {
      const state = await pauseLockNest(userId as number, minutes);
      return `LockNest is paused ${pauseUntilText(state)}. No app will ask for the passcode.`;
    });
  };

  const resume = () =>
    void run(async () => {
      await resumeLockNest(userId as number);
      return 'LockNest is on again. Your locked apps ask for the passcode.';
    });

  return (
    <View style={[styles.card, paused ? styles.cardPaused : null]}>
      {paused ? (
        <>
          <Text style={styles.pausedTitle}>⏸  LockNest is paused</Text>
          <Text style={styles.text}>
            Nothing is locked {pauseUntilText(paused)}. Your locked apps are remembered.
          </Text>
          <Pressable
            disabled={busy}
            onPress={resume}
            style={({ pressed }) => [styles.resume, pressed ? styles.pressed : null]}>
            <Text style={styles.resumeText}>▶  Turn LockNest back on</Text>
          </Pressable>
        </>
      ) : (
        <View style={styles.row}>
          <Pressable
            disabled={busy}
            accessibilityLabel="Unlock every app"
            onPress={confirmUnlockAll}
            style={({ pressed }) => [styles.button, pressed ? styles.pressed : null]}>
            <Text style={styles.icon}>🔓</Text>
            <Text style={styles.label}>Unlock all apps</Text>
          </Pressable>
          <Pressable
            disabled={busy}
            accessibilityLabel="Pause LockNest"
            onPress={() => setChoosing(true)}
            style={({ pressed }) => [styles.button, pressed ? styles.pressed : null]}>
            <Text style={styles.icon}>⏸</Text>
            <Text style={styles.label}>Pause LockNest</Text>
          </Pressable>
        </View>
      )}

      <Modal transparent animationType="fade" visible={choosing} onRequestClose={() => setChoosing(false)}>
        <Pressable style={styles.backdrop} onPress={() => setChoosing(false)}>
          <Pressable style={styles.sheet} onPress={() => undefined}>
            <Text style={styles.sheetTitle}>Pause LockNest</Text>
            <Text style={styles.sheetText}>
              While paused, no app asks for the passcode and Stay Mode and Guest Mode stop. Your list
              of locked apps is kept.
            </Text>
            {PAUSE_CHOICES.map(choice => (
              <Pressable
                key={choice.label}
                onPress={() => pause(choice.minutes)}
                style={({ pressed }) => [styles.choice, pressed ? styles.pressed : null]}>
                <Text style={styles.choiceText}>{choice.label}</Text>
              </Pressable>
            ))}
            <Pressable onPress={() => setChoosing(false)} style={styles.cancel}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: 18,
  },
  cardPaused: {
    backgroundColor: 'rgba(255,189,89,0.12)',
    borderColor: 'rgba(255,189,89,0.45)',
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
  },
  row: {
    flexDirection: 'row',
    gap: 12,
  },
  button: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 16,
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pressed: {
    opacity: 0.7,
  },
  icon: {
    fontSize: 18,
  },
  label: {
    color: colors.text,
    fontWeight: '700',
    fontSize: 14,
  },
  pausedTitle: {
    color: colors.amber,
    fontSize: 18,
    fontWeight: '800',
  },
  text: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 6,
  },
  resume: {
    marginTop: 14,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: colors.amber,
    alignItems: 'center',
  },
  resumeText: {
    color: '#1A1206',
    fontWeight: '800',
    fontSize: 15,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.panelStrong,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 22,
    paddingBottom: 30,
  },
  sheetTitle: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '800',
  },
  sheetText: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 6,
    marginBottom: 14,
  },
  choice: {
    paddingVertical: 15,
    paddingHorizontal: 16,
    borderRadius: 14,
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    marginTop: 8,
  },
  choiceText: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
  },
  cancel: {
    marginTop: 14,
    alignItems: 'center',
    paddingVertical: 10,
  },
  cancelText: {
    color: colors.textMuted,
    fontWeight: '700',
  },
});
