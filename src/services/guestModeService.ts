import {
  addGuestAllowedApp,
  createGuestSession,
  endActiveGuestSession,
  getActiveGuestSession,
  getGuestAllowedApps,
  removeGuestAllowedApp,
  type GuestSession,
} from '../database/repositories/guestSessionRepository';
import {createSecurityEvent} from '../database/repositories/securityRepository';
import {findCatalogApp} from '../constants/apps';
import {EVENT_TYPES} from '../constants/events';
import {syncNativeBlocker} from './nativeBlockerSync';
import {deactivateStayMode} from './stayModeService';

export const DEFAULT_GUEST_ALLOWED = ['Phone', 'Messages', 'Chrome'];
export const DEFAULT_GUEST_MINUTES = 240;

export type GuestSessionInfo = {
  session: GuestSession;
  allowedNames: string[];
  allowedPackages: string[];
  expiresAt: string | null;
};

function expiresInMinutes(minutes: number): string {
  return new Date(Date.now() + minutes * 60 * 1000).toISOString();
}

function toPackage(nameOrPackage: string): string {
  return findCatalogApp(nameOrPackage)?.packageName ?? nameOrPackage;
}

function toName(nameOrPackage: string): string {
  return findCatalogApp(nameOrPackage)?.name ?? nameOrPackage;
}

/** Ends the session when its time is up, and records that it ended. */
async function activeSessionOrExpire(userId: number): Promise<GuestSession | null> {
  const session = await getActiveGuestSession(userId);
  if (!session) {
    return null;
  }
  if (session.expires_at && new Date(session.expires_at).getTime() <= Date.now()) {
    await endActiveGuestSession(userId);
    // Not awaited: this can run inside a blocker sync, which then repeats.
    void syncNativeBlocker(userId);
    await createSecurityEvent(
      userId,
      EVENT_TYPES.GUEST_DEACTIVATED,
      undefined,
      'Guest Mode ended: time is up',
    );
    return null;
  }
  return session;
}

export async function isGuestModeActive(userId: number): Promise<boolean> {
  return Boolean(await activeSessionOrExpire(userId));
}

export async function getGuestSessionInfo(
  userId: number,
): Promise<GuestSessionInfo | null> {
  const session = await activeSessionOrExpire(userId);
  if (!session) {
    return null;
  }

  const allowed = await getGuestAllowedApps(session.id);
  const allowedPackages = allowed.map(row => row.package_name);
  return {
    session,
    allowedPackages,
    allowedNames: allowedPackages.map(toName),
    expiresAt: session.expires_at,
  };
}

export async function activateGuestMode(
  userId: number,
  allowedNames: string[] = DEFAULT_GUEST_ALLOWED,
  durationMinutes = DEFAULT_GUEST_MINUTES,
): Promise<void> {
  await deactivateStayMode(userId);
  await endActiveGuestSession(userId);
  const sessionId = await createGuestSession(userId, expiresInMinutes(durationMinutes));

  const packages = [...new Set(allowedNames.map(toPackage))];
  for (const packageName of packages) {
    await addGuestAllowedApp(sessionId, packageName);
  }
  await syncNativeBlocker(userId);

  await createSecurityEvent(
    userId,
    EVENT_TYPES.GUEST_ACTIVATED,
    undefined,
    `Guest Mode enabled for ${durationLabel(durationMinutes)}`,
  );
}

export async function deactivateGuestMode(userId: number): Promise<boolean> {
  const session = await getActiveGuestSession(userId);
  if (!session) {
    return false;
  }
  await endActiveGuestSession(userId);
  await syncNativeBlocker(userId);
  await createSecurityEvent(
    userId,
    EVENT_TYPES.GUEST_DEACTIVATED,
    undefined,
    'Guest Mode disabled',
  );
  return true;
}

/** Adds or removes an app while a session is running. */
export async function setGuestAppAllowed(
  userId: number,
  appName: string,
  allowed: boolean,
): Promise<void> {
  const session = await activeSessionOrExpire(userId);
  if (!session) {
    return;
  }
  if (allowed) {
    await addGuestAllowedApp(session.id, toPackage(appName));
  } else {
    await removeGuestAllowedApp(session.id, toPackage(appName));
  }
  const rows = await getGuestAllowedApps(session.id);
  await syncNativeBlocker(userId);
}

export function durationLabel(minutes: number): string {
  if (minutes < 60) {
    return `${minutes} min`;
  }
  const hours = minutes / 60;
  return `${hours} hour${hours === 1 ? '' : 's'}`;
}
