import {
  createStaySession,
  endActiveStaySession,
  getActiveStaySession,
  getStaySessionsByUser,
} from '../database/repositories/staySessionRepository';
import {
  addStayAllowedApp,
  getStayAllowedApps,
} from '../database/repositories/stayAllowedAppRepository';
import {createSecurityEvent} from '../database/repositories/securityRepository';
import {findCatalogApp} from '../constants/apps';
import {EVENT_TYPES} from '../constants/events';
import {syncNativeBlocker} from './nativeBlockerSync';
import {getAppLabel} from './installedAppsService';
import {deactivateGuestMode} from './guestModeService';

/**
 * Stay Mode keeps the phone in ONE app. While it is on, that app works
 * normally, but leaving it (home screen, recent apps, another app) needs the
 * owner's passcode. Entering the passcode ends Stay Mode.
 */
export type StayInfo = {
  packageName: string;
  appName: string;
};

async function nameOf(packageName: string): Promise<string> {
  return (
    findCatalogApp(packageName)?.name ??
    (await getAppLabel(packageName)) ??
    packageName
  );
}

export async function isStayModeActive(userId: number): Promise<boolean> {
  return Boolean(await getActiveStaySession(userId));
}

/** The app Stay Mode keeps the phone in, or null when Stay Mode is off. */
export async function getStayInfo(userId: number): Promise<StayInfo | null> {
  const session = await getActiveStaySession(userId);
  if (!session) {
    return null;
  }
  const rows = await getStayAllowedApps(session.id);
  const packageName = rows[0]?.package_name ?? session.package_name;
  return {packageName, appName: await nameOf(packageName)};
}

/** Packages the Android blocker lets through: just the Stay Mode app. */
export async function getActiveStayAllowedPackages(
  userId: number,
): Promise<string[] | null> {
  const info = await getStayInfo(userId);
  return info ? [info.packageName] : null;
}

/** The app used the last time Stay Mode was on, to suggest it again. */
export async function getLastStayApp(userId: number): Promise<StayInfo | null> {
  const sessions = await getStaySessionsByUser(userId);
  const latest = [...sessions].sort((a, b) => b.id - a.id)[0];
  if (!latest || latest.package_name.startsWith('com.locknest')) {
    return null;
  }
  return {packageName: latest.package_name, appName: await nameOf(latest.package_name)};
}

/** Turns Stay Mode on for one app. Guest Mode is turned off first. */
export async function activateStayMode(
  userId: number,
  packageName: string,
  appName?: string,
): Promise<StayInfo> {
  await deactivateGuestMode(userId);

  await endActiveStaySession(userId);
  const sessionId = await createStaySession(userId, packageName);
  await addStayAllowedApp(sessionId, packageName);
  const name = appName ?? (await nameOf(packageName));

  await syncNativeBlocker(userId);
  await createSecurityEvent(
    userId,
    EVENT_TYPES.STAY_ACTIVATED,
    packageName,
    `Stay Mode on: phone kept in ${name}`,
  );
  return {packageName, appName: name};
}

export async function deactivateStayMode(userId: number): Promise<boolean> {
  const info = await getStayInfo(userId);
  if (!info) {
    return false;
  }
  await endActiveStaySession(userId);
  await syncNativeBlocker(userId);
  await createSecurityEvent(
    userId,
    EVENT_TYPES.STAY_DEACTIVATED,
    info.packageName,
    `Stay Mode off: left ${info.appName}`,
  );
  return true;
}
