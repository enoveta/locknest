import {ensureLocalUser} from './userService';
import {seedDefaultLockedApps} from './appLockService';
import {getProtectedAppsByUser} from '../database/repositories/protectedAppRepository';
import {isStayModeActive} from './stayModeService';
import {isGuestModeActive} from './guestModeService';
import {listNotifications, listSecurityEvents} from './securityService';
import {loadSettings} from './settingsService';
import {hasPasscode, isOnboardingComplete} from './authService';
import {getPauseState, type PauseState} from './pauseState';
import type {AppNotification, AppSettings} from '../types';
import type {ProtectedApp} from '../database/repositories/protectedAppRepository';
import type {SecurityEvent} from '../database/repositories/securityRepository';
import type {User} from '../database/repositories/userRepository';

export type BootstrapState = {
  user: User;
  settings: AppSettings;
  lockedApps: ProtectedApp[];
  stayModeActive: boolean;
  guestModeActive: boolean;
  notifications: AppNotification[];
  events: SecurityEvent[];
  hasPasscode: boolean;
  onboardingComplete: boolean;
  /** Set while LockNest is paused. */
  paused: PauseState | null;
};

export async function bootstrapApp(): Promise<BootstrapState> {
  const user = await ensureLocalUser();
  await seedDefaultLockedApps(user.id);

  const [settings, lockedApps, stayModeActive, guestModeActive, notifications, events, passcodeSet, onboardingComplete, paused] =
    await Promise.all([
      loadSettings(user.id),
      getProtectedAppsByUser(user.id),
      isStayModeActive(user.id),
      isGuestModeActive(user.id),
      listNotifications(user.id),
      listSecurityEvents(user.id),
      hasPasscode(),
      isOnboardingComplete(),
      getPauseState(),
    ]);

  return {
    user,
    settings,
    lockedApps,
    stayModeActive,
    guestModeActive,
    notifications: settings.notificationsEnabled ? notifications : [],
    events,
    hasPasscode: passcodeSet,
    onboardingComplete,
    paused,
  };
}
