import {createSecurityEvent} from '../database/repositories/securityRepository';
import {EVENT_TYPES} from '../constants/events';
import {clearPauseState, getPauseState, setPauseState, type PauseState} from './pauseState';
import {deactivateStayMode} from './stayModeService';
import {deactivateGuestMode} from './guestModeService';
import {syncNativeBlocker} from './nativeBlockerSync';

export type {PauseState};
export {getPauseState};

/** How long a pause can last, as offered on the Dashboard. null = until turned back on. */
export const PAUSE_CHOICES: Array<{label: string; minutes: number | null}> = [
  {label: '15 minutes', minutes: 15},
  {label: '1 hour', minutes: 60},
  {label: '8 hours', minutes: 8 * 60},
  {label: 'Until I turn it back on', minutes: null},
];

/**
 * Pauses LockNest: no app asks for the passcode, and Stay Mode and Guest Mode
 * end. The list of locked apps is kept, so resuming brings every lock back.
 */
export async function pauseLockNest(userId: number, minutes: number | null): Promise<PauseState> {
  const state: PauseState = {until: minutes === null ? null : Date.now() + minutes * 60_000};
  await setPauseState(state);
  await deactivateStayMode(userId);
  await deactivateGuestMode(userId);
  await createSecurityEvent(
    userId,
    EVENT_TYPES.LOCKNEST_PAUSED,
    undefined,
    minutes === null ? 'Paused until turned back on' : `Paused for ${pauseLabel(minutes)}`,
  );
  await syncNativeBlocker(userId);
  return state;
}

/** Turns LockNest back on: every locked app asks for the passcode again. */
export async function resumeLockNest(userId: number): Promise<boolean> {
  const wasPaused = (await getPauseState()) !== null;
  await clearPauseState();
  if (wasPaused) {
    await createSecurityEvent(userId, EVENT_TYPES.LOCKNEST_RESUMED, undefined, 'All locks are on again');
  }
  await syncNativeBlocker(userId);
  return wasPaused;
}

function pauseLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} minutes`;
  const hours = minutes / 60;
  return hours === 1 ? '1 hour' : `${hours} hours`;
}

/** "until 14:30", "until tomorrow 08:00" or "until you turn it back on". */
export function pauseUntilText(state: PauseState): string {
  if (state.until === null) return 'until you turn it back on';
  const end = new Date(state.until);
  const time = `${String(end.getHours()).padStart(2, '0')}:${String(end.getMinutes()).padStart(2, '0')}`;
  const sameDay = end.toDateString() === new Date().toDateString();
  return sameDay ? `until ${time}` : `until tomorrow ${time}`;
}
