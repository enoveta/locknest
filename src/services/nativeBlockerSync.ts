import {getProtectedAppsByUser} from '../database/repositories/protectedAppRepository';
import {
  createAuthAttempt,
  createIntruderEvidence,
  createSecurityEvent,
} from '../database/repositories/securityRepository';
import {
  endActiveStaySession,
  getActiveStaySession,
} from '../database/repositories/staySessionRepository';
import {EVENT_TYPES} from '../constants/events';
import {
  canEnableBlockerDirectly,
  enableBlockerDirectly,
  getAppLabel,
  isBlockerEnabled,
  isInstalledAppsBridgeAvailable,
  setNativeLockConfig,
  setNativePause,
  syncAccessPolicy,
  syncLockedPackages,
  takeNativeLockEvents,
  type NativeLockEvent,
} from './installedAppsService';
import {getPasscodeVerifier} from './authService';
import {loadSettings} from './settingsService';
import {getGuestSessionInfo} from './guestModeService';
import {getActiveStayAllowedPackages} from './stayModeService';
import {getPauseState} from './pauseState';

let running: Promise<void> | null = null;
let again = false;

/**
 * Sends the full lock state to the Android blocker: locked apps, and Guest
 * Mode (with its end time) or Stay Mode. Does nothing outside the APK.
 * Calls made while a sync runs are merged into one more sync.
 */
export function syncNativeBlocker(userId: number): Promise<void> {
  if (!isInstalledAppsBridgeAvailable()) {
    return Promise.resolve();
  }
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await pushState(userId);
    } while (again);
  })()
    .catch(error => console.warn('Could not update the app blocker:', error))
    .finally(() => {
      running = null;
    });
  return running;
}

async function pushState(userId: number): Promise<void> {
  // First save what the native lock screen did (it may have ended Stay Mode),
  // so the state sent below is current.
  await saveNativeLockEvents(userId);
  await pushLockConfig(userId);
  await healBlocker();

  const pause = await getPauseState();
  await setNativePause(pause ? pause.until ?? -1 : 0);

  const apps = await getProtectedAppsByUser(userId);
  await syncLockedPackages(
    apps.filter(app => app.is_locked === 1).map(app => app.package_name),
  );

  const guest = await getGuestSessionInfo(userId);
  if (guest) {
    const endsAt = guest.expiresAt ? new Date(guest.expiresAt).getTime() : 0;
    await syncAccessPolicy('guest', guest.allowedPackages, endsAt);
    return;
  }
  const stay = await getActiveStayAllowedPackages(userId);
  if (stay) {
    await syncAccessPolicy('stay', stay);
    return;
  }
  await syncAccessPolicy(null, []);
}

/** Gives the native lock screen the passcode check and the unlock settings. */
async function pushLockConfig(userId: number): Promise<void> {
  const verifier = await getPasscodeVerifier();
  const settings = await loadSettings(userId);
  await setNativeLockConfig({
    salt: verifier?.salt ?? null,
    hash: verifier?.hash ?? null,
    length: verifier?.length ?? 0,
    biometricEnabled: settings.biometricEnabled,
    maxFailedAttempts: settings.maxFailedAttempts,
  });
}

/**
 * Saves in LockNest's database what the native lock screen did while the app
 * was closed: wrong passcodes, intruder photos and Stay Mode being ended.
 */
export async function saveNativeLockEvents(userId: number): Promise<void> {
  const events = await takeNativeLockEvents();
  for (const event of events) {
    try {
      await saveEvent(userId, event);
    } catch (error) {
      console.warn('Could not save a lock screen event:', error);
    }
  }
}

async function saveEvent(userId: number, event: NativeLockEvent): Promise<void> {
  const pkg = event.packageName;
  switch (event.type) {
    case 'failed': {
      const id = await createSecurityEvent(
        userId,
        EVENT_TYPES.UNLOCK_FAILED,
        pkg,
        'Wrong passcode entered',
      );
      await createAuthAttempt(id, 'passcode', false, pkg);
      return;
    }
    case 'intruder': {
      const id = await createSecurityEvent(
        userId,
        EVENT_TYPES.INTRUDER_DETECTED,
        pkg,
        `${event.attempts ?? 3} failed unlock attempts`,
      );
      if (event.photoPath) {
        await createIntruderEvidence(id, event.photoPath);
      }
      return;
    }
    case 'stay_exit': {
      if (!(await getActiveStaySession(userId))) return;
      await endActiveStaySession(userId);
      const name = pkg ? (await getAppLabel(pkg)) ?? pkg : 'the app';
      await createSecurityEvent(
        userId,
        EVENT_TYPES.STAY_DEACTIVATED,
        pkg,
        `Stay Mode off: left ${name}`,
      );
      return;
    }
    default:
      // Unlocks are not logged (same as unlocking inside the app).
      return;
  }
}

/**
 * If Android or a battery saver stopped the blocker, start it again, when
 * LockNest is allowed to (without that, the Dashboard asks the person).
 */
async function healBlocker(): Promise<void> {
  if (await isBlockerEnabled()) return;
  if (!(await canEnableBlockerDirectly())) return;
  if (!(await getPasscodeVerifier())) return;
  await enableBlockerDirectly();
}
