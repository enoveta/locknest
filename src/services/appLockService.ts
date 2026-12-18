import {
  createProtectedApp,
  deleteProtectedApp,
  getProtectedAppByPackageName,
  getProtectedAppsByUser,
  updateProtectedApp,
  type ProtectedApp,
} from '../database/repositories/protectedAppRepository';
import {createLockSettings} from '../database/repositories/lockSettingsRepository';
import {createSecurityEvent} from '../database/repositories/securityRepository';
import {
  APP_CATALOG,
  DEFAULT_LOCKED_APPS,
  findCatalogApp,
} from '../constants/apps';
import {EVENT_TYPES} from '../constants/events';
import {
  isInstalledAppsBridgeAvailable,
  listInstalledApps,
} from './installedAppsService';
import {syncNativeBlocker} from './nativeBlockerSync';
import {getGuestSessionInfo} from './guestModeService';
import {getStayInfo} from './stayModeService';
import {getPauseState} from './pauseState';

let seeding: Promise<void> | null = null;

/** Adds the 15 catalog apps once, with WhatsApp, Facebook, Instagram, Gallery and YouTube locked. */
export function seedDefaultLockedApps(userId: number): Promise<void> {
  if (!seeding) {
    seeding = seed(userId)
      .then(() => syncNativeBlocker(userId))
      .finally(() => {
      seeding = null;
    });
  }
  return seeding;
}

async function seed(userId: number): Promise<void> {
  const existing = await getProtectedAppsByUser(userId);

  for (const catalog of APP_CATALOG) {
    if (existing.some(app => app.package_name === catalog.packageName)) {
      continue;
    }

    const shouldLock = DEFAULT_LOCKED_APPS.includes(catalog.name);
    const id = await createProtectedApp(
      userId,
      catalog.packageName,
      catalog.name,
      shouldLock,
    );
    await createLockSettings(id, 'passcode', true, 5, true);
    if (shouldLock) {
      await createSecurityEvent(
        userId,
        EVENT_TYPES.APP_LOCKED,
        catalog.packageName,
        `${catalog.name} locked`,
      );
    }
  }
}

/**
 * All apps the user can protect. Newly found apps start unlocked. In the APK
 * only apps installed on this phone are listed.
 */
export async function listProtectedApps(
  userId: number,
): Promise<ProtectedApp[]> {
  await seedDefaultLockedApps(userId);
  const installedApps = await listInstalledApps();
  const existing = await getProtectedAppsByUser(userId);
  for (const app of installedApps) {
    if (!existing.some(row => row.package_name === app.packageName)) {
      await createProtectedApp(userId, app.packageName, app.appName, false);
    }
  }
  const rows = await getProtectedAppsByUser(userId);
  if (!isInstalledAppsBridgeAvailable()) {
    return rows;
  }
  const installed = new Set(installedApps.map(app => app.packageName));
  return rows.filter(row => installed.has(row.package_name));
}

export async function lockApp(
  userId: number,
  packageName: string,
  appName: string,
): Promise<void> {
  const existing = await getProtectedAppByPackageName(userId, packageName);
  if (existing) {
    await updateProtectedApp(existing.id, appName, true);
  } else {
    const id = await createProtectedApp(userId, packageName, appName, true);
    await createLockSettings(id, 'passcode', true, 5, true);
  }

  await createSecurityEvent(
    userId,
    EVENT_TYPES.APP_LOCKED,
    packageName,
    `${appName} locked`,
  );
  await syncNativeBlocker(userId);
}

export async function unlockApp(
  userId: number,
  packageName: string,
): Promise<void> {
  const existing = await getProtectedAppByPackageName(userId, packageName);
  if (!existing) {
    return;
  }

  await updateProtectedApp(existing.id, existing.app_name, false);
  await createSecurityEvent(
    userId,
    EVENT_TYPES.APP_UNLOCKED,
    packageName,
    `${existing.app_name} unlocked`,
  );
  await syncNativeBlocker(userId);
}

/**
 * Unlocks every locked app at once. Returns how many were unlocked. The apps
 * stay in the list, so each one can be locked again with one tap.
 */
export async function unlockAllApps(userId: number): Promise<number> {
  const locked = (await getProtectedAppsByUser(userId)).filter(app => app.is_locked === 1);
  if (locked.length === 0) {
    return 0;
  }
  for (const app of locked) {
    await updateProtectedApp(app.id, app.app_name, false);
  }
  await createSecurityEvent(
    userId,
    EVENT_TYPES.APP_UNLOCKED,
    undefined,
    `All apps unlocked (${locked.length})`,
  );
  await syncNativeBlocker(userId);
  return locked.length;
}

export async function removeProtectedApp(
  userId: number,
  packageName: string,
): Promise<void> {
  const existing = await getProtectedAppByPackageName(userId, packageName);
  if (!existing) {
    return;
  }
  await deleteProtectedApp(existing.id);
  await syncNativeBlocker(userId);
}

export function unlockedCatalog(lockedNames: string[]) {
  return APP_CATALOG.filter(app => !lockedNames.includes(app.name));
}

export function appEmoji(nameOrPackage: string): string {
  return findCatalogApp(nameOrPackage)?.emoji ?? '📱';
}

export type AccessDecision =
  | {status: 'open'; reason: string}
  | {status: 'passcode'; reason: string}
  | {status: 'blocked'; reason: string};

/**
 * What happens when someone opens an app, following the same rules the
 * Android blocker uses: Guest Mode allows only its list, Stay Mode keeps the
 * phone in one app, and locked apps ask for the passcode.
 */
export async function checkAppAccess(
  userId: number,
  packageName: string,
): Promise<AccessDecision> {
  if (await getPauseState()) {
    return {status: 'open', reason: 'LockNest is paused, so every app opens normally.'};
  }
  const guest = await getGuestSessionInfo(userId);
  if (guest) {
    const allowed = guest.allowedPackages.includes(packageName);
    return allowed
      ? {status: 'open', reason: 'Allowed in Guest Mode.'}
      : {status: 'blocked', reason: 'Not allowed while Guest Mode is on. The owner can unlock it with the passcode.'};
  }

  const stay = await getStayInfo(userId);
  if (stay) {
    return stay.packageName === packageName
      ? {status: 'open', reason: `Stay Mode keeps the phone in ${stay.appName}, so it stays open.`}
      : {status: 'blocked', reason: `Stay Mode keeps the phone in ${stay.appName}. Enter the passcode to leave it.`};
  }

  const app = await getProtectedAppByPackageName(userId, packageName);
  if (app?.is_locked === 1) {
    return {status: 'passcode', reason: 'This app is locked. Enter your passcode to open it.'};
  }
  return {status: 'open', reason: 'This app is not locked, so it opens normally.'};
}
