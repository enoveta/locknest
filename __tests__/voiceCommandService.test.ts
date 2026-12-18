jest.mock('../src/services/settingsService', () => ({
  loadSettings: jest.fn(async () => ({voiceEnabled: true})),
}));
jest.mock('../src/services/stayModeService', () => ({
  activateStayMode: jest.fn(async (_id: number, packageName: string, appName: string) => ({
    packageName,
    appName,
  })),
  getLastStayApp: jest.fn(async () => null),
  deactivateStayMode: jest.fn(async () => true),
  isStayModeActive: jest.fn(async () => true),
}));
jest.mock('../src/services/guestModeService', () => ({
  activateGuestMode: jest.fn(async () => undefined),
  deactivateGuestMode: jest.fn(async () => false),
  isGuestModeActive: jest.fn(async () => false),
}));
jest.mock('../src/services/appLockService', () => ({
  lockApp: jest.fn(async () => undefined),
  unlockApp: jest.fn(async () => undefined),
  unlockAllApps: jest.fn(async () => 5),
  listProtectedApps: jest.fn(async () => [{is_locked: 1}, {is_locked: 1}, {is_locked: 0}]),
}));

jest.mock('../src/services/pauseService', () => ({
  pauseLockNest: jest.fn(async () => ({until: null})),
  resumeLockNest: jest.fn(async () => true),
  pauseUntilText: jest.fn(() => 'until you turn it back on'),
}));

import * as pauseService from '../src/services/pauseService';
import {executeVoiceCommand} from '../src/services/voiceCommandService';
import * as stay from '../src/services/stayModeService';
import * as guest from '../src/services/guestModeService';
import * as appLock from '../src/services/appLockService';

const mockActivateStay = stay.activateStayMode as jest.Mock;
const mockDeactivateStay = stay.deactivateStayMode as jest.Mock;
const mockDeactivateGuest = guest.deactivateGuestMode as jest.Mock;
const mockLockApp = appLock.lockApp as jest.Mock;
const mockUnlockApp = appLock.unlockApp as jest.Mock;

describe('voice commands', () => {
  beforeEach(() => jest.clearAllMocks());

  it('turns Stay Mode on for a named app, and off', async () => {
    const on = await executeVoiceCommand(1, 'Stay in Instagram');
    expect(mockActivateStay).toHaveBeenCalledWith(1, 'com.instagram.android', 'Instagram');
    expect(on.openPackage).toBe('com.instagram.android');
    const off = await executeVoiceCommand(1, 'Turn off Stay Mode');
    expect(mockDeactivateStay).toHaveBeenCalled();
    expect(off.message).toBe('Stay Mode is now off.');
  });

  it('asks which app when Stay Mode has none yet', async () => {
    mockActivateStay.mockClear();
    const result = await executeVoiceCommand(1, 'Turn on Stay Mode');
    expect(mockActivateStay).not.toHaveBeenCalled();
    expect(result.ok).toBe(false);
    expect(result.navigateTo).toBe('StayMode');
  });

  it('reports when Guest Mode was already off', async () => {
    const result = await executeVoiceCommand(1, 'Disable Guest Mode');
    expect(mockDeactivateGuest).toHaveBeenCalled();
    expect(result.message).toBe('Guest Mode was already off.');
  });

  it('locks and unlocks a named app', async () => {
    await executeVoiceCommand(1, 'Lock WhatsApp');
    expect(mockLockApp).toHaveBeenCalledWith(1, 'com.whatsapp', 'WhatsApp');
    await executeVoiceCommand(1, 'unlock youtube');
    expect(mockUnlockApp).toHaveBeenCalledWith(1, 'com.google.android.youtube');
    expect(mockLockApp).toHaveBeenCalledTimes(1);
  });

  it('answers a status question', async () => {
    const result = await executeVoiceCommand(1, 'What is my security status?');
    expect(result.message).toBe('2 apps are locked. Stay Mode is on. Guest Mode is off.');
  });

  it('unlocks every app, pauses and resumes LockNest', async () => {
    const all = await executeVoiceCommand(1, 'Unlock all apps');
    expect(appLock.unlockAllApps).toHaveBeenCalledWith(1);
    expect(mockUnlockApp).not.toHaveBeenCalled();
    expect(all.message).toBe('5 apps are now unlocked.');
    await executeVoiceCommand(1, 'Pause LockNest');
    expect(pauseService.pauseLockNest).toHaveBeenCalledWith(1, null);
    const back = await executeVoiceCommand(1, 'Turn LockNest back on');
    expect(pauseService.resumeLockNest).toHaveBeenCalledWith(1);
    expect(back.message).toBe('LockNest is on again.');
  });

  it('asks which app when none is named', async () => {
    const result = await executeVoiceCommand(1, 'lock');
    expect(result.ok).toBe(false);
  });
});
