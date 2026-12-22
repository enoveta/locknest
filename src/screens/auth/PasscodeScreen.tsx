import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList, PasscodeMode } from '../../types/navigation';
import { LockNestButton } from '../../components/LockNestButton';
import { Screen } from '../../components/Screen';
import { AppIcon } from '../../components/AppIcon';
import { LockNestLogo } from '../../components/LockNestLogo';
import {
  IntruderCamera,
  requestIntruderCameraPermission,
  type IntruderCameraHandle,
} from '../../components/IntruderCamera';
import { colors, typography } from '../../theme';
import { getPasscodeLength, savePasscode, verifyPasscode } from '../../services/authService';
import { ensureLocalUser } from '../../services/userService';
import { recordFailedUnlock, recordPasscodeChanged } from '../../services/securityService';
import { loadSettings } from '../../services/settingsService';
import { deactivateStayMode } from '../../services/stayModeService';
import { syncNativeBlocker } from '../../services/nativeBlockerSync';
import { captureIntruderPhoto } from '../../services/intruderCaptureService';
import {
  clearPendingLockedPackage,
  goToHomeScreen,
  openLockedPackage,
} from '../../services/installedAppsService';
import { authenticateWithBiometrics, getBiometricStatus } from '../../services/biometricService';
import {
  DEFAULT_MAX_FAILED_ATTEMPTS,
  shouldCaptureIntruder,
  wrongPasscodeMessage,
} from '../../utils/unlockPolicy';
import {
  getSessionFailedAttempts,
  recordSessionFailedAttempt,
  resetSessionFailedAttempts,
} from '../../utils/unlockSession';

type Props = NativeStackScreenProps<RootStackParamList, 'Passcode'>;

/** current: check the old passcode · enter: type a new one · confirm: repeat it · verify: unlock */
type Step = 'current' | 'enter' | 'confirm' | 'verify';

const MIN_LENGTH = 4;
const MAX_LENGTH = 6;
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'bio', '0', '⌫'];

function firstStep(mode: PasscodeMode): Step {
  if (mode === 'create') return 'enter';
  if (mode === 'change') return 'current';
  return 'verify';
}

export function PasscodeScreen({ navigation, route }: Props) {
  const mode: PasscodeMode = route.params?.mode ?? 'create';
  const packageName = route.params?.packageName;
  const appName = route.params?.appName;
  const emoji = route.params?.emoji ?? '🔒';
  const fromBlocker = route.params?.fromBlocker === true;

  const [step, setStep] = useState<Step>(firstStep(mode));
  const [value, setValue] = useState('');
  const [firstEntry, setFirstEntry] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [maxAttempts, setMaxAttempts] = useState(DEFAULT_MAX_FAILED_ATTEMPTS);
  const [biometricReady, setBiometricReady] = useState(false);
  const [savedLength, setSavedLength] = useState<number | null>(null);
  // The camera starts after the first wrong passcode, not before: a live
  // camera slows the keypad down on many phones.
  const [cameraOn, setCameraOn] = useState(() => getSessionFailedAttempts() > 0);
  const cameraRef = useRef<IntruderCameraHandle>(null);

  const checksPasscode = step === 'verify' || step === 'current';

  const grantAccess = useCallback(async () => {
    resetSessionFailedAttempts();
    if (mode === 'stayExit') {
      const user = await ensureLocalUser();
      await deactivateStayMode(user.id);
      navigation.reset({ index: 0, routes: [{ name: 'Dashboard' }] });
      return;
    }
    if (mode === 'app' && packageName && fromBlocker) {
      // Opened by the Android blocker: open the app the user wanted, and
      // leave LockNest itself locked behind it.
      clearPendingLockedPackage();
      navigation.reset({ index: 0, routes: [{ name: 'Passcode', params: { mode: 'unlock' } }] });
      await openLockedPackage(packageName).catch(() => undefined);
      return;
    }
    if (mode === 'app' && appName && packageName) {
      navigation.replace('AppLocked', { appName, emoji, packageName, granted: true });
      return;
    }
    navigation.replace('Dashboard');
  }, [appName, emoji, fromBlocker, mode, navigation, packageName]);

  // In Stay Mode, Back returns to the app the phone is staying in.
  const backToStayApp = useCallback(() => {
    if (packageName) {
      void openLockedPackage(packageName).catch(() => undefined);
    }
  }, [packageName]);

  useEffect(() => {
    if (mode !== 'stayExit') return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      backToStayApp();
      return true;
    });
    return () => subscription.remove();
  }, [backToStayApp, mode]);

  // Backing out of a locked app goes to the home screen, never into the app.
  useEffect(() => {
    if (!fromBlocker) return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      clearPendingLockedPackage();
      navigation.reset({ index: 0, routes: [{ name: 'Passcode', params: { mode: 'unlock' } }] });
      goToHomeScreen();
      return true;
    });
    return () => subscription.remove();
  }, [fromBlocker, navigation]);

  useEffect(() => {
    let active = true;
    ensureLocalUser()
      .then(user => loadSettings(user.id))
      .then(async settings => {
        if (!active) return;
        setMaxAttempts(settings.maxFailedAttempts);
        if (settings.biometricEnabled && (mode === 'unlock' || mode === 'app' || mode === 'stayExit')) {
          const status = await getBiometricStatus();
          if (active && status.available) {
            setBiometricReady(true);
          }
        }
      })
      .catch(() => setMaxAttempts(DEFAULT_MAX_FAILED_ATTEMPTS));
    return () => {
      active = false;
    };
  }, [mode]);

  const tryBiometrics = useCallback(async () => {
    try {
      if (await authenticateWithBiometrics()) {
        await grantAccess();
      }
    } catch {
      setError('Biometric check failed. Use your passcode.');
    }
  }, [grantAccess]);

  // Offer fingerprint / face straight away when it is switched on.
  useEffect(() => {
    if (biometricReady) {
      void tryBiometrics();
    }
  }, [biometricReady, tryBiometrics]);

  const title = useMemo(() => {
    if (step === 'current') return 'Current Passcode';
    if (step === 'confirm') return 'Confirm Passcode';
    if (step === 'enter') return mode === 'change' ? 'New Passcode' : 'Create Passcode';
    if (mode === 'app') return appName ? `Unlock ${appName}` : 'Unlock App';
    if (mode === 'stayExit') return 'Leave Stay Mode';
    return 'Unlock LockNest';
  }, [appName, mode, step]);

  const subtitle = useMemo(() => {
    if (step === 'current') return 'Enter the passcode you use now';
    if (step === 'confirm') return 'Enter the same passcode again';
    if (step === 'enter') return `Choose a ${MIN_LENGTH}-${MAX_LENGTH} digit passcode`;
    if (mode === 'stayExit') return `The phone is staying in ${appName ?? 'one app'}. Enter your passcode to leave it.`;
    return 'Enter your passcode';
  }, [appName, mode, step]);

  const onKey = (key: string) => {
    if (busy) return;
    if (key === '⌫') {
      setValue(current => current.slice(0, -1));
      return;
    }
    if (key === 'bio') {
      if (biometricReady) void tryBiometrics();
      return;
    }
    setValue(current => (current + key).slice(0, MAX_LENGTH));
    setError(null);
  };

  const handleWrongPasscode = async () => {
    const attempt = recordSessionFailedAttempt();
    setCameraOn(true);
    const user = await ensureLocalUser();
    const eventId = await recordFailedUnlock(user.id, packageName, attempt, maxAttempts);
    setValue('');
    setError(wrongPasscodeMessage(attempt, maxAttempts));
    if (shouldCaptureIntruder(attempt, maxAttempts)) {
      const capture = await captureIntruderPhoto(eventId, () =>
        cameraRef.current?.capture() ?? Promise.resolve(undefined),
      );
      navigation.replace('Intruder', {
        photoPath: capture.photoPath,
        cameraError: capture.cameraError,
        lockedOut: true,
        retry: { mode, packageName, appName, emoji, fromBlocker },
      });
    }
  };

  const submit = async () => {
    if (value.length < MIN_LENGTH || busy) {
      return;
    }
    setBusy(true);
    try {
      if (checksPasscode) {
        if (!(await verifyPasscode(value))) {
          await handleWrongPasscode();
          return;
        }
        if (step === 'current') {
          resetSessionFailedAttempts();
          setValue('');
          setStep('enter');
          return;
        }
        await grantAccess();
        return;
      }

      if (step === 'enter') {
        setFirstEntry(value);
        setValue('');
        setStep('confirm');
        return;
      }

      // step === 'confirm'
      if (value !== firstEntry) {
        setValue('');
        setFirstEntry('');
        setStep('enter');
        setError('The passcodes did not match. Start again.');
        return;
      }
      await savePasscode(value);
      // Give the Android lock screen the new passcode check.
      void ensureLocalUser().then(user => syncNativeBlocker(user.id)).catch(() => undefined);
      if (mode === 'change') {
        const user = await ensureLocalUser();
        await recordPasscodeChanged(user.id);
        navigation.goBack();
        return;
      }
      // Ask for the camera now, so the prompt never collides with the
      // fingerprint prompt on a later unlock.
      await requestIntruderCameraPermission();
      navigation.replace('Dashboard');
    } catch (submitError) {
      console.warn('Passcode step failed:', submitError);
      setError('Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  // Unlock as soon as the last digit is typed.
  useEffect(() => {
    getPasscodeLength()
      .then(setSavedLength)
      .catch(() => setSavedLength(null));
  }, []);

  useEffect(() => {
    if (checksPasscode && savedLength && value.length === savedLength && !busy) {
      void submit();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, savedLength, checksPasscode]);

  const buttonTitle = step === 'enter' || step === 'current' ? 'Continue' : step === 'confirm' ? 'Save Passcode' : mode === 'stayExit' ? 'Leave Stay Mode' : 'Unlock';
  const canCancel = mode === 'change' || (mode === 'app' && Boolean(appName));

  return (
    <Screen contentStyle={styles.screen}>
      {checksPasscode && cameraOn ? <IntruderCamera ref={cameraRef} /> : null}

      <View>
        {mode === 'app' ? (
          packageName ? (
            <AppIcon packageName={packageName} appName={appName} size={64} style={styles.appIcon} />
          ) : (
            <Text style={styles.appEmoji}>{emoji}</Text>
          )
        ) : (
          <View style={styles.logo}>
            <LockNestLogo size={76} />
          </View>
        )}
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.subtitle}>{subtitle}</Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>

      <View style={styles.pinRow}>
        {Array.from({ length: MAX_LENGTH }).map((_, index) => (
          <View
            key={index}
            style={[styles.pinDot, index < value.length ? styles.pinDotFilled : null]}
          />
        ))}
      </View>

      <View style={styles.keypad}>
        {KEYS.map(key => {
          if (key === 'bio' && !(biometricReady && checksPasscode)) {
            return <View key={key} style={styles.keypadCell} />;
          }
          return (
            <View key={key} style={styles.keypadCell}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={key === '⌫' ? 'Delete' : key === 'bio' ? 'Use fingerprint or face' : key}
                onPress={() => onKey(key)}
                style={({ pressed }) => [styles.key, pressed ? styles.keyPressed : null]}>
                <Text style={key === 'bio' ? styles.keyIcon : styles.keyText}>
                  {key === 'bio' ? '👆' : key}
                </Text>
              </Pressable>
            </View>
          );
        })}
      </View>

      <View style={styles.actions}>
        <LockNestButton
          title={busy ? 'Checking…' : buttonTitle}
          onPress={submit}
          disabled={value.length < MIN_LENGTH || busy}
        />
        {mode === 'stayExit' && packageName ? (
          <LockNestButton title={`Back to ${appName ?? 'the app'}`} variant="ghost" onPress={backToStayApp} />
        ) : null}
        {canCancel ? (
          <LockNestButton title="Cancel" variant="ghost" onPress={() => navigation.goBack()} />
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  logo: {
    alignItems: 'center',
    marginBottom: 12,
  },
  screen: {
    justifyContent: 'space-between',
    paddingTop: 40,
  },
  appIcon: {
    alignSelf: 'center',
    marginBottom: 10,
  },
  appEmoji: {
    fontSize: 44,
    textAlign: 'center',
    marginBottom: 8,
  },
  title: {
    ...typography.heading,
    color: colors.text,
    textAlign: 'center',
  },
  subtitle: {
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 10,
    fontSize: 14,
  },
  error: {
    color: colors.red,
    textAlign: 'center',
    marginTop: 12,
    fontWeight: '600',
  },
  pinRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 14,
  },
  pinDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  pinDotFilled: {
    backgroundColor: colors.primary,
  },
  keypad: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 14,
  },
  keypadCell: {
    width: '33.33%',
    alignItems: 'center',
  },
  key: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: colors.panel,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyPressed: {
    backgroundColor: colors.panelStrong,
  },
  keyText: {
    color: colors.text,
    fontSize: 28,
    fontWeight: '700',
  },
  keyIcon: {
    fontSize: 26,
  },
  actions: {
    gap: 10,
  },
});
