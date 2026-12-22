import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';
import { LockNestLogo } from './LockNestLogo';
import {
  canEnableBlockerDirectly,
  enableBlockerDirectly,
  isBlockerEnabled,
  isInstalledAppsBridgeAvailable,
  openAccessibilitySettings,
  openAppDetailsSettings,
} from '../services/installedAppsService';

/** Shown once per app start; "Later" hides it until LockNest is opened again. */
let dismissedThisRun = false;

/**
 * Pops up when app blocking is off and offers to switch it on in one tap.
 * Android only lets the owner switch on Accessibility access in Settings, so
 * the button opens LockNest's own switch there, and LockNest comes back by
 * itself once it is on.
 */
export function BlockerSetupPrompt() {
  const native = isInstalledAppsBridgeAvailable();
  const [visible, setVisible] = useState(false);
  const [opened, setOpened] = useState(false);
  const [direct, setDirect] = useState(false);
  const [working, setWorking] = useState(false);

  const check = useCallback(() => {
    if (!native) return;
    void Promise.all([isBlockerEnabled(), canEnableBlockerDirectly()]).then(([on, canDirect]) => {
      setDirect(canDirect);
      setVisible(!on && !dismissedThisRun);
    });
  }, [native]);

  useEffect(() => {
    check();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') check();
    });
    return () => subscription.remove();
  }, [check]);

  if (!native) return null;

  // Android 13+ greys the switch out for apps not installed from a store.
  const restricted = Platform.OS === 'android' && Number(Platform.Version) >= 33;

  const turnOn = () => {
    setOpened(true);
    openAccessibilitySettings();
  };

  const later = () => {
    dismissedThisRun = true;
    setVisible(false);
  };

  // LockNest may switch blocking on itself: a plain Allow / Deny, no Settings.
  const allow = async () => {
    setWorking(true);
    const done = await enableBlockerDirectly();
    if (!done) {
      setWorking(false);
      setDirect(false);
      return;
    }
    // Android takes a moment to start it.
    setTimeout(() => {
      setWorking(false);
      setVisible(false);
      check();
    }, 1200);
  };

  if (direct) {
    return (
      <Modal visible={visible} transparent animationType="fade" onRequestClose={later} statusBarTranslucent>
        <View style={styles.dialogBackdrop}>
          <View style={styles.dialog}>
            <View style={styles.dialogTop}>
              <LockNestLogo size={44} />
              <Text style={styles.dialogTitle}>
                Allow <Text style={styles.dialogBold}>LockNest</Text> to lock your apps?
              </Text>
              <Text style={styles.dialogBody}>
                LockNest will see which app opens, to ask for your passcode. It never reads what you
                type or see.
              </Text>
            </View>
            <Pressable
              onPress={allow}
              disabled={working}
              style={({ pressed }) => [styles.dialogButton, pressed ? styles.dialogPressed : null]}>
              <Text style={styles.dialogButtonText}>{working ? 'TURNING ON…' : 'ALLOW'}</Text>
            </Pressable>
            <Pressable
              onPress={later}
              style={({ pressed }) => [styles.dialogButton, pressed ? styles.dialogPressed : null]}>
              <Text style={styles.dialogButtonText}>DENY</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    );
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={later} statusBarTranslucent>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.logo}>
            <LockNestLogo size={84} />
          </View>
          <Text style={styles.title}>Turn on app blocking</Text>
          <Text style={styles.body}>
            One switch lets LockNest lock your apps. Android keeps this switch in Settings, so
            LockNest takes you straight to it and brings you back when it is on.
          </Text>
          <Text style={styles.disclosure}>
            LockNest uses Android's Accessibility service only to see the name of the app you open,
            so it can ask for your passcode. It does not read your screen or what you type, and
            nothing leaves your phone.
          </Text>

          <View style={styles.steps}>
            <Step n={1} text="Tap “Turn on now”." />
            <Step n={2} text="Switch on “LockNest” (or “Use LockNest”) and tap Allow." />
            {restricted ? (
              <Step
                n={3}
                text="Switch greyed out? Tap “Allow restricted settings” below, then ⋮ → Allow restricted settings, and try again."
              />
            ) : null}
          </View>

          {opened ? (
            <Text style={styles.hint}>
              If you see a list, open “Installed apps” or “Downloaded apps” and choose LockNest.
            </Text>
          ) : null}

          <Pressable onPress={turnOn} style={({ pressed }) => [styles.primary, pressed ? styles.pressed : null]}>
            <Text style={styles.primaryText}>Turn on now</Text>
          </Pressable>
          {restricted ? (
            <Pressable onPress={openAppDetailsSettings} style={({ pressed }) => [styles.secondary, pressed ? styles.pressed : null]}>
              <Text style={styles.secondaryText}>Allow restricted settings</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={later} style={styles.later} hitSlop={8}>
            <Text style={styles.laterText}>Later</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function Step({ n, text }: { n: number; text: string }) {
  return (
    <View style={styles.step}>
      <View style={styles.stepNumber}>
        <Text style={styles.stepNumberText}>{n}</Text>
      </View>
      <Text style={styles.stepText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  disclosure: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 10,
    padding: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(77,163,255,0.08)',
  },
  dialogBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'center',
    paddingHorizontal: 34,
  },
  dialog: {
    backgroundColor: '#3C4043',
    borderRadius: 4,
    overflow: 'hidden',
  },
  dialogTop: {
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 22,
    paddingBottom: 22,
    gap: 12,
  },
  dialogTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    lineHeight: 26,
    textAlign: 'center',
  },
  dialogBold: {
    fontWeight: '800',
  },
  dialogBody: {
    color: '#C9CDD2',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  dialogButton: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.12)',
    paddingVertical: 17,
    alignItems: 'center',
  },
  dialogPressed: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  dialogButtonText: {
    color: '#7FD3C8',
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(3, 8, 15, 0.78)',
    justifyContent: 'center',
    padding: 22,
  },
  sheet: {
    backgroundColor: colors.panel,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 22,
  },
  logo: {
    alignItems: 'center',
    marginBottom: 10,
  },
  title: {
    color: colors.text,
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
  },
  body: {
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 8,
  },
  steps: {
    marginTop: 16,
    gap: 10,
  },
  step: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  stepNumber: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(77,163,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumberText: {
    color: colors.primarySoft,
    fontWeight: '800',
    fontSize: 13,
  },
  stepText: {
    flex: 1,
    color: colors.text,
    fontSize: 14,
    lineHeight: 20,
  },
  hint: {
    color: colors.amber,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 14,
    textAlign: 'center',
  },
  primary: {
    marginTop: 18,
    backgroundColor: colors.primary,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryText: {
    color: '#07111d',
    fontWeight: '800',
    fontSize: 16,
  },
  secondary: {
    marginTop: 10,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(77,163,255,0.4)',
  },
  secondaryText: {
    color: colors.primarySoft,
    fontWeight: '700',
    fontSize: 14,
  },
  later: {
    marginTop: 12,
    alignItems: 'center',
  },
  laterText: {
    color: colors.textMuted,
    fontWeight: '600',
    fontSize: 14,
  },
  pressed: {
    opacity: 0.75,
  },
});
