import {findCatalogAppFuzzy} from '../constants/apps';
import {loadSettings} from './settingsService';
import type {VoiceCommandResult} from '../types';
import {
  activateStayMode,
  deactivateStayMode,
  getLastStayApp,
  isStayModeActive,
} from './stayModeService';
import {
  activateGuestMode,
  deactivateGuestMode,
  isGuestModeActive,
} from './guestModeService';
import {lockApp, listProtectedApps, unlockAllApps, unlockApp} from './appLockService';
import {pauseLockNest, pauseUntilText, resumeLockNest} from './pauseService';

export const EXAMPLE_VOICE_COMMANDS = [
  {label: 'Turn on Stay Mode', action: 'stay_on'},
  {label: 'Turn off Stay Mode', action: 'stay_off'},
  {label: 'Enable Guest Mode', action: 'guest_on'},
  {label: 'Disable Guest Mode', action: 'guest_off'},
  {label: 'Lock WhatsApp', action: 'lock_app'},
  {label: 'Unlock YouTube', action: 'unlock_app'},
  {label: 'Unlock all apps', action: 'unlock_all'},
  {label: 'Pause LockNest', action: 'pause'},
  {label: 'Turn LockNest back on', action: 'resume'},
  {label: 'What is my security status?', action: 'status'},
  {label: 'Show security events', action: 'events'},
];

const OFF_WORDS = ['off', 'disable', 'deactivate', 'stop', 'end', 'exit', 'cancel'];

function normalize(text: string): string {
  return text.toLowerCase().replace(/[^\w\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function hasWord(text: string, word: string): boolean {
  return ` ${text} `.includes(` ${word} `);
}

function wantsOff(text: string): boolean {
  return OFF_WORDS.some(word => hasWord(text, word));
}

/**
 * Understands short typed or spoken commands by matching keywords, then
 * carries them out. Returns a reply and, when useful, a screen to open.
 */
export async function executeVoiceCommand(
  userId: number,
  raw: string,
): Promise<VoiceCommandResult> {
  const settings = await loadSettings(userId);
  if (!settings.voiceEnabled) {
    return {ok: false, message: 'Voice assistant is turned off in Settings.'};
  }

  const text = normalize(raw);
  if (!text) {
    return {ok: false, message: 'I did not catch that. Please try again.'};
  }

  if (hasWord(text, 'pause') || hasWord(text, 'mute')) {
    const state = await pauseLockNest(userId, null);
    return {ok: true, message: `LockNest is paused ${pauseUntilText(state)}. No app will ask for the passcode.`};
  }

  if (
    hasWord(text, 'resume') ||
    hasWord(text, 'unpause') ||
    hasWord(text, 'unmute') ||
    (hasWord(text, 'locknest') && (text.includes('back on') || text.includes('turn on')))
  ) {
    const changed = await resumeLockNest(userId);
    return {ok: true, message: changed ? 'LockNest is on again.' : 'LockNest was already on.'};
  }

  if (hasWord(text, 'unlock') && (hasWord(text, 'all') || hasWord(text, 'every') || hasWord(text, 'everything'))) {
    const count = await unlockAllApps(userId);
    return {
      ok: true,
      message: count === 0 ? 'No app was locked.' : `${count} ${count === 1 ? 'app is' : 'apps are'} now unlocked.`,
      navigateTo: 'AppLock',
    };
  }

  if (hasWord(text, 'stay')) {
    if (wantsOff(text)) {
      const changed = await deactivateStayMode(userId);
      return {
        ok: true,
        message: changed ? 'Stay Mode is now off.' : 'Stay Mode was already off.',
        navigateTo: 'StayMode',
      };
    }
    // "Stay in Instagram" names the app; otherwise use the last one.
    const named = findCatalogAppFuzzy(text);
    const target = named
      ? {packageName: named.packageName, appName: named.name}
      : await getLastStayApp(userId);
    if (!target) {
      return {
        ok: false,
        message: 'Which app should the phone stay in? Choose it on the Stay Mode screen.',
        navigateTo: 'StayMode',
      };
    }
    const info = await activateStayMode(userId, target.packageName, target.appName);
    return {
      ok: true,
      message: `Stay Mode is on. The phone stays in ${info.appName} until the passcode is entered.`,
      navigateTo: 'StayMode',
      openPackage: info.packageName,
    };
  }

  if (hasWord(text, 'guest')) {
    if (wantsOff(text)) {
      const changed = await deactivateGuestMode(userId);
      return {
        ok: true,
        message: changed ? 'Guest Mode is now off.' : 'Guest Mode was already off.',
        navigateTo: 'GuestMode',
      };
    }
    await activateGuestMode(userId);
    return {ok: true, message: 'Guest Mode is on for 4 hours.', navigateTo: 'GuestMode'};
  }

  if (text.includes('event') || text.includes('activity') || text.includes('history')) {
    return {ok: true, message: 'Opening Security Events.', navigateTo: 'SecurityEvents'};
  }

  if (hasWord(text, 'settings') || hasWord(text, 'setting')) {
    return {ok: true, message: 'Opening Settings.', navigateTo: 'Settings'};
  }

  if (text.includes('status') || text.includes('how secure') || text.includes('am i safe')) {
    const [stay, guest, apps] = await Promise.all([
      isStayModeActive(userId),
      isGuestModeActive(userId),
      listProtectedApps(userId),
    ]);
    const locked = apps.filter(app => app.is_locked === 1).length;
    return {
      ok: true,
      message: `${locked} ${locked === 1 ? 'app is' : 'apps are'} locked. Stay Mode is ${
        stay ? 'on' : 'off'
      }. Guest Mode is ${guest ? 'on' : 'off'}.`,
    };
  }

  if (hasWord(text, 'unlock')) {
    const app = findCatalogAppFuzzy(text);
    if (!app) {
      return {ok: false, message: 'Which app? Try "Unlock YouTube".'};
    }
    await unlockApp(userId, app.packageName);
    return {ok: true, message: `${app.name} is now unlocked.`, navigateTo: 'AppLock'};
  }

  if (hasWord(text, 'lock') || hasWord(text, 'protect')) {
    const app = findCatalogAppFuzzy(text);
    if (!app) {
      return {ok: false, message: 'Which app? Try "Lock WhatsApp".'};
    }
    await lockApp(userId, app.packageName, app.name);
    return {ok: true, message: `${app.name} is now locked.`, navigateTo: 'AppLock'};
  }

  if (text.includes('protected') || text.includes('locked apps') || hasWord(text, 'apps')) {
    return {ok: true, message: 'Showing your protected apps.', navigateTo: 'AppLock'};
  }

  return {ok: false, message: 'Command not recognised. Try one of the examples below.'};
}
