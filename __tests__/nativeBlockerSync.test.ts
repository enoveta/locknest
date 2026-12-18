import {syncNativeBlocker} from '../src/services/nativeBlockerSync';
import * as installed from '../src/services/installedAppsService';
import * as guest from '../src/services/guestModeService';
import * as stay from '../src/services/stayModeService';
import * as repo from '../src/database/repositories/protectedAppRepository';
import * as security from '../src/database/repositories/securityRepository';
import * as staySessions from '../src/database/repositories/staySessionRepository';
import * as pause from '../src/services/pauseState';

jest.mock('../src/services/installedAppsService', () => ({
  isInstalledAppsBridgeAvailable: jest.fn(() => true),
  syncLockedPackages: jest.fn(async () => undefined),
  syncAccessPolicy: jest.fn(async () => undefined),
  setNativeLockConfig: jest.fn(async () => undefined),
  setNativePause: jest.fn(async () => undefined),
  takeNativeLockEvents: jest.fn(async () => []),
  getAppLabel: jest.fn(async () => 'Instagram'),
  isBlockerEnabled: jest.fn(async () => true),
  canEnableBlockerDirectly: jest.fn(async () => false),
  enableBlockerDirectly: jest.fn(async () => true),
}));
jest.mock('../src/services/pauseState', () => ({
  getPauseState: jest.fn(async () => null),
}));
jest.mock('../src/services/authService', () => ({
  getPasscodeVerifier: jest.fn(async () => ({salt: 's', hash: 'h', length: 4})),
}));
jest.mock('../src/services/settingsService', () => ({
  loadSettings: jest.fn(async () => ({biometricEnabled: true, maxFailedAttempts: 3})),
}));
jest.mock('../src/database/repositories/securityRepository', () => ({
  createSecurityEvent: jest.fn(async () => 7),
  createAuthAttempt: jest.fn(async () => 1),
  createIntruderEvidence: jest.fn(async () => 1),
}));
jest.mock('../src/database/repositories/staySessionRepository', () => ({
  getActiveStaySession: jest.fn(async () => ({id: 1})),
  endActiveStaySession: jest.fn(async () => undefined),
}));
jest.mock('../src/services/guestModeService', () => ({
  getGuestSessionInfo: jest.fn(async () => null),
}));
jest.mock('../src/services/stayModeService', () => ({
  getActiveStayAllowedPackages: jest.fn(async () => null),
}));
jest.mock('../src/database/repositories/protectedAppRepository', () => ({
  getProtectedAppsByUser: jest.fn(async () => [
    {package_name: 'com.whatsapp', is_locked: 1},
    {package_name: 'com.android.chrome', is_locked: 0},
  ]),
}));

const mocked = <T extends (...args: never[]) => unknown>(fn: T) => fn as unknown as jest.Mock;

describe('syncNativeBlocker', () => {
  beforeEach(() => jest.clearAllMocks());

  it('sends only locked apps and no mode when both modes are off', async () => {
    await syncNativeBlocker(1);
    expect(installed.syncLockedPackages).toHaveBeenCalledWith(['com.whatsapp']);
    expect(installed.syncAccessPolicy).toHaveBeenCalledWith(null, []);
    expect(installed.setNativePause).toHaveBeenCalledWith(0);
  });

  it('tells the blocker about a pause: its end time, or -1 until turned back on', async () => {
    mocked(pause.getPauseState).mockResolvedValueOnce({until: 123456});
    await syncNativeBlocker(1);
    expect(installed.setNativePause).toHaveBeenCalledWith(123456);
    mocked(pause.getPauseState).mockResolvedValueOnce({until: null});
    await syncNativeBlocker(1);
    expect(installed.setNativePause).toHaveBeenLastCalledWith(-1);
  });

  it('sends Guest Mode with its end time, ahead of Stay Mode', async () => {
    mocked(guest.getGuestSessionInfo).mockResolvedValueOnce({
      allowedPackages: ['com.android.chrome'],
      expiresAt: '2030-01-01T00:00:00.000Z',
    });
    mocked(stay.getActiveStayAllowedPackages).mockResolvedValueOnce(['com.whatsapp']);
    await syncNativeBlocker(1);
    expect(installed.syncAccessPolicy).toHaveBeenCalledWith(
      'guest',
      ['com.android.chrome'],
      Date.parse('2030-01-01T00:00:00.000Z'),
    );
  });

  it('sends Stay Mode apps when only Stay Mode is on', async () => {
    mocked(stay.getActiveStayAllowedPackages).mockResolvedValueOnce(['com.whatsapp']);
    await syncNativeBlocker(1);
    expect(installed.syncAccessPolicy).toHaveBeenCalledWith('stay', ['com.whatsapp']);
  });

  it('does nothing outside the APK', async () => {
    mocked(installed.isInstalledAppsBridgeAvailable).mockReturnValueOnce(false);
    await syncNativeBlocker(1);
    expect(repo.getProtectedAppsByUser).not.toHaveBeenCalled();
  });

  it('gives the native lock screen the passcode check and settings', async () => {
    await syncNativeBlocker(1);
    expect(installed.setNativeLockConfig).toHaveBeenCalledWith({
      salt: 's',
      hash: 'h',
      length: 4,
      biometricEnabled: true,
      maxFailedAttempts: 3,
    });
  });

  it('saves what the native lock screen did, before sending Stay Mode again', async () => {
    mocked(installed.takeNativeLockEvents).mockResolvedValueOnce([
      {type: 'failed', at: 1, packageName: 'com.whatsapp', attempt: 1},
      {type: 'intruder', at: 2, packageName: 'com.whatsapp', attempts: 3, photoPath: '/p.jpg'},
      {type: 'stay_exit', at: 3, packageName: 'com.instagram.android'},
    ]);
    await syncNativeBlocker(1);
    expect(security.createSecurityEvent).toHaveBeenCalledWith(
      1, 'UNLOCK_FAILED', 'com.whatsapp', 'Wrong passcode entered',
    );
    expect(security.createIntruderEvidence).toHaveBeenCalledWith(7, '/p.jpg');
    expect(staySessions.endActiveStaySession).toHaveBeenCalledWith(1);
    expect(security.createSecurityEvent).toHaveBeenCalledWith(
      1, 'STAY_DEACTIVATED', 'com.instagram.android', 'Stay Mode off: left Instagram',
    );
    const ended = mocked(staySessions.endActiveStaySession).mock.invocationCallOrder[0];
    const stayCheck = mocked(stay.getActiveStayAllowedPackages).mock.invocationCallOrder[0];
    expect(ended).toBeLessThan(stayCheck);
  });
});
