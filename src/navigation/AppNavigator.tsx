import React, { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  NavigationContainer,
  DarkTheme,
  createNavigationContainerRef,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../types/navigation';
import { SplashScreen } from '../screens/auth/SplashScreen';
import { OnboardingScreen } from '../screens/auth/OnboardingScreen';
import { PasscodeScreen } from '../screens/auth/PasscodeScreen';
import { DashboardScreen } from '../screens/home/DashboardScreen';
import { AppLockScreen } from '../screens/appLock/AppLockScreen';
import { StayModeScreen } from '../screens/stayMode/StayModeScreen';
import { GuestModeScreen } from '../screens/guestMode/GuestModeScreen';
import { SecurityEventsScreen } from '../screens/security/SecurityEventsScreen';
import { IntruderDetectedScreen } from '../screens/security/IntruderDetectedScreen';
import { SettingsScreen } from '../screens/settings/SettingsScreen';
import { ProfileScreen } from '../screens/profile/ProfileScreen';
import { VoiceAssistantScreen } from '../screens/voice/VoiceAssistantScreen';
import { AppLockedScreen } from '../screens/appLock/AppLockedScreen';
import {
  clearPendingLockedPackage,
  getPendingLockedPackage,
  getAppLabel,
  isInstalledAppsBridgeAvailable,
} from '../services/installedAppsService';
import { getStayInfo } from '../services/stayModeService';
import { hasPasscode } from '../services/authService';
import { ensureLocalUser } from '../services/userService';
import { saveNativeLockEvents, syncNativeBlocker } from '../services/nativeBlockerSync';
import { appEmoji } from '../services/appLockService';
import type { PasscodeParams } from '../types/navigation';
import { colors } from '../theme';

const Stack = createNativeStackNavigator<RootStackParamList>();
const navigationRef = createNavigationContainerRef<RootStackParamList>();

/** LockNest locks itself again after being in the background this long. */
const RELOCK_AFTER_MS = 15_000;
/** Screens that are already locked, or come before the passcode exists. */
const UNLOCKED_SAFE = new Set(['Splash', 'Onboarding', 'Passcode', 'Intruder']);

/**
 * The screen LockNest must open on, if any: in Stay Mode (APK only) the
 * passcode to leave it; otherwise the passcode for an app the blocker stopped.
 */
async function lockScreenParams(): Promise<PasscodeParams | null> {
  if (isInstalledAppsBridgeAvailable()) {
    const user = await ensureLocalUser();
    // Stay Mode may have been ended on the Android lock screen.
    await saveNativeLockEvents(user.id).catch(() => undefined);
    const stay = await getStayInfo(user.id);
    if (stay) {
      clearPendingLockedPackage();
      return {
        mode: 'stayExit',
        packageName: stay.packageName,
        appName: stay.appName,
        emoji: appEmoji(stay.appName),
      };
    }
  }
  return pendingPasscodeParams();
}

/** The passcode screen for an app the Android blocker stopped, if any. */
async function pendingPasscodeParams(): Promise<PasscodeParams | null> {
  const packageName = await getPendingLockedPackage().catch(() => null);
  if (!packageName) {
    return null;
  }
  const appName = await getAppLabel(packageName);
  return {
    mode: 'app',
    packageName,
    appName,
    emoji: appEmoji(appName ?? packageName),
    fromBlocker: true,
  };
}

const navigationTheme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: colors.background, card: colors.background },
};

export function AppNavigator() {
  // In the LockNest APK, the Android blocker opens LockNest with the package
  // the user tried to open. Ask for the passcode for that app straight away.
  const [pending, setPending] = useState<PasscodeParams | null | undefined>(undefined);
  const backgroundSince = useRef<number | null>(null);

  useEffect(() => {
    lockScreenParams()
      .then(params => setPending(params))
      .catch(() => setPending(null));
    // Make sure the Android blocker matches what is saved.
    ensureLocalUser()
      .then(user => syncNativeBlocker(user.id))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'background') {
        backgroundSince.current = Date.now();
        return;
      }
      if (state !== 'active') return;
      const awayFor = backgroundSince.current ? Date.now() - backgroundSince.current : 0;
      backgroundSince.current = null;
      void onReturn(awayFor);
    });
    return () => subscription.remove();
  }, []);

  async function onReturn(awayFor: number) {
    if (!navigationRef.isReady()) return;
    ensureLocalUser()
      .then(user => syncNativeBlocker(user.id))
      .catch(() => undefined);

    // Stay Mode, or someone opened a locked app while LockNest was in the background.
    const params = await lockScreenParams().catch(() => null);
    if (params) {
      const route = navigationRef.getCurrentRoute();
      const showing = route?.name === 'Passcode' &&
        (route.params as PasscodeParams | undefined)?.mode === params.mode &&
        params.mode === 'stayExit';
      const inIntruder = route?.name === 'Intruder';
      if (!showing && !inIntruder) {
        clearPendingLockedPackage();
        navigationRef.reset({ index: 0, routes: [{ name: 'Passcode', params }] });
      }
      return;
    }

    // Lock LockNest again after a while away.
    const current = navigationRef.getCurrentRoute()?.name;
    if (awayFor >= RELOCK_AFTER_MS && current && !UNLOCKED_SAFE.has(current) && (await hasPasscode())) {
      navigationRef.reset({ index: 0, routes: [{ name: 'Passcode', params: { mode: 'unlock' } }] });
    }
  }

  if (pending === undefined) {
    return null;
  }

  return (
    <NavigationContainer ref={navigationRef} theme={navigationTheme}>
      <Stack.Navigator
        initialRouteName={pending ? 'Passcode' : 'Splash'}
        screenOptions={{
          headerShown: false,
          animation: 'slide_from_right',
          contentStyle: { backgroundColor: colors.background },
        }}>
        <Stack.Screen name="Splash" component={SplashScreen} />
        <Stack.Screen name="Onboarding" component={OnboardingScreen} />
        <Stack.Screen
          name="Passcode"
          component={PasscodeScreen}
          initialParams={pending ?? undefined}
        />
        <Stack.Screen name="Dashboard" component={DashboardScreen} />
        <Stack.Screen name="AppLock" component={AppLockScreen} />
        <Stack.Screen name="AppLocked" component={AppLockedScreen} />
        <Stack.Screen name="StayMode" component={StayModeScreen} />
        <Stack.Screen name="GuestMode" component={GuestModeScreen} />
        <Stack.Screen name="VoiceAssistant" component={VoiceAssistantScreen} />
        <Stack.Screen name="Intruder" component={IntruderDetectedScreen} />
        <Stack.Screen name="SecurityEvents" component={SecurityEventsScreen} />
        <Stack.Screen name="Settings" component={SettingsScreen} />
        <Stack.Screen name="Profile" component={ProfileScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
