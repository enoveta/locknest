import {NativeModules, Platform} from 'react-native';
import {APP_CATALOG} from '../constants/apps';

export type InstalledApp = {
  packageName: string;
  appName: string;
};

// The InstalledApps module is LockNest's own Android code. It exists only in
// the LockNest APK, not in Expo Go or the browser.
function installedAppsModule() {
  if (Platform.OS !== 'android' || !NativeModules.InstalledApps) {
    return null;
  }
  return NativeModules.InstalledApps;
}

/** True when LockNest can list real apps and block them system-wide. */
export function isInstalledAppsBridgeAvailable(): boolean {
  return installedAppsModule() != null;
}

function catalogApps(): InstalledApp[] {
  return APP_CATALOG.map(app => ({packageName: app.packageName, appName: app.name}));
}

const APP_LIST_TTL_MS = 2 * 60 * 1000;
let appList: {at: number; apps: Promise<InstalledApp[]>} | null = null;

/**
 * Apps the user can protect: the phone's real launchable apps in the APK, or
 * LockNest's built-in catalog of 15 common apps in Expo Go and the browser.
 * Reading every app's name is slow on some phones, so the list is kept for
 * two minutes.
 */
export function listInstalledApps(): Promise<InstalledApp[]> {
  const native = installedAppsModule();
  if (!native) {
    return Promise.resolve(catalogApps());
  }
  if (appList && Date.now() - appList.at < APP_LIST_TTL_MS) {
    return appList.apps;
  }
  const apps = (native.listLaunchableApps() as Promise<InstalledApp[]>)
    .then(found => (found.length > 0 ? found : catalogApps()))
    .catch(() => {
      appList = null;
      return catalogApps();
    });
  appList = {at: Date.now(), apps};
  return apps;
}

/** One app's name, without reading the whole list. */
export async function getAppLabel(packageName: string): Promise<string | undefined> {
  const native = installedAppsModule();
  if (native?.getAppLabel) {
    try {
      const label: string | null = await native.getAppLabel(packageName);
      if (label) return label;
    } catch {
      // Fall through to the catalog.
    }
  }
  return APP_CATALOG.find(app => app.packageName === packageName)?.name;
}

const iconRequests = new Map<string, Promise<string | null>>();
const loadedIcons = new Map<string, string | null>();

/**
 * The app's real icon as an image URI (APK only), or null in Expo Go, the
 * browser, or when the app has no icon. Each icon is read once per run.
 */
export function getAppIconUri(packageName: string): Promise<string | null> {
  const native = installedAppsModule();
  if (!native?.getAppIcon) return Promise.resolve(null);
  let request = iconRequests.get(packageName);
  if (!request) {
    request = (native.getAppIcon(packageName) as Promise<string | null>)
      .catch(() => null)
      .then(uri => {
        loadedIcons.set(packageName, uri);
        return uri;
      });
    iconRequests.set(packageName, request);
  }
  return request;
}

/** An icon already read this run (undefined if not read yet), so it shows with no flash. */
export function peekAppIconUri(packageName: string): string | null | undefined {
  return loadedIcons.get(packageName);
}

export async function syncLockedPackages(packages: string[]): Promise<void> {
  const native = installedAppsModule();
  if (native) {
    await native.setLockedPackages(packages);
  }
}

/**
 * Tells the Android blocker which mode is on. Guest Mode passes the time it
 * ends (ms since 1970) so the blocker stops by itself even if LockNest is closed.
 */
export async function syncAccessPolicy(
  mode: 'guest' | 'stay' | null,
  allowedPackages: string[],
  expiresAtMs = 0,
): Promise<void> {
  const native = installedAppsModule();
  if (native) {
    await native.setAccessPolicy(mode, allowedPackages, expiresAtMs);
  }
}

/** True when the LockNest blocker is switched on in Accessibility settings. */
export async function isBlockerEnabled(): Promise<boolean> {
  const native = installedAppsModule();
  if (!native?.isBlockerEnabled) {
    return false;
  }
  try {
    return Boolean(await native.isBlockerEnabled());
  } catch {
    return false;
  }
}

/** Opens LockNest's page in Android settings (for "Allow restricted settings"). */
export function openAppDetailsSettings(): void {
  installedAppsModule()?.openAppDetailsSettings?.();
}

/** Sends the user to the home screen, e.g. when they back out of a locked app. */
export function goToHomeScreen(): void {
  installedAppsModule()?.goHome?.();
}

export function openAccessibilitySettings(): void {
  installedAppsModule()?.openAccessibilitySettings();
}

export async function getPendingLockedPackage(): Promise<string | null> {
  const native = installedAppsModule();
  if (!native) {
    return null;
  }
  return native.getPendingLockedPackage();
}

export function clearPendingLockedPackage(): void {
  installedAppsModule()?.clearPendingLockedPackage();
}

export async function openLockedPackage(packageName: string): Promise<void> {
  const native = installedAppsModule();
  if (!native?.openLockedPackage) {
    return;
  }
  await native.openLockedPackage(packageName);
}

/** What LockNest's native lock screen needs to check the passcode on its own. */
export type NativeLockConfig = {
  salt: string | null;
  hash: string | null;
  length: number;
  biometricEnabled: boolean;
  maxFailedAttempts: number;
};

export async function setNativeLockConfig(config: NativeLockConfig): Promise<void> {
  const native = installedAppsModule();
  if (!native?.setLockConfig) return;
  await native.setLockConfig(
    config.salt,
    config.hash,
    config.length,
    config.biometricEnabled,
    config.maxFailedAttempts,
  );
}

/** Something the native lock screen did while LockNest was closed. */
export type NativeLockEvent = {
  type: 'unlock' | 'failed' | 'intruder' | 'stay_exit';
  at: number;
  packageName?: string;
  attempt?: number;
  attempts?: number;
  photoPath?: string;
  error?: string;
};

/** Returns, and clears, what the native lock screen did since last asked. */
export async function takeNativeLockEvents(): Promise<NativeLockEvent[]> {
  const native = installedAppsModule();
  if (!native?.takeLockEvents) return [];
  try {
    const raw: string = await native.takeLockEvents();
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** The mode the Android blocker is enforcing: 'stay', 'guest' or null. */
export async function getNativeAccessMode(): Promise<string | null> {
  const native = installedAppsModule();
  if (!native?.getAccessMode) return null;
  return native.getAccessMode().catch(() => null);
}

/** Whether LockNest may switch app blocking on itself, with no Settings screens. */
export async function canEnableBlockerDirectly(): Promise<boolean> {
  const native = installedAppsModule();
  if (!native?.canEnableBlockerDirectly) return false;
  return native.canEnableBlockerDirectly().catch(() => false);
}

/** Switches app blocking on (or restarts it) without Settings. */
export async function enableBlockerDirectly(): Promise<boolean> {
  const native = installedAppsModule();
  if (!native?.enableBlockerDirectly) return false;
  return native.enableBlockerDirectly().catch(() => false);
}

/**
 * Pauses or resumes the Android blocker. untilMs: when the pause ends (ms
 * since 1970), -1 for "until turned back on", 0 to resume. The blocker ends a
 * timed pause by itself, even if LockNest is closed.
 */
export async function setNativePause(untilMs: number): Promise<void> {
  const native = installedAppsModule();
  if (!native?.setPausedUntil) return;
  await native.setPausedUntil(untilMs);
}
