import {deleteSecureValue, getSecureValue, setSecureValue} from './secureStorage';

const PAUSE_KEY = 'com.locknest.pause';

/**
 * Whether LockNest is paused. `until` is when it switches back on by itself
 * (ms since 1970), or null for "until I turn it back on".
 */
export type PauseState = {until: number | null};

/** The current pause, or null when LockNest is working. An ended pause is cleared. */
export async function getPauseState(): Promise<PauseState | null> {
  const raw = await getSecureValue(PAUSE_KEY).catch(() => null);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as PauseState;
    const until = typeof parsed.until === 'number' ? parsed.until : null;
    if (until !== null && until <= Date.now()) {
      await clearPauseState();
      return null;
    }
    return {until};
  } catch {
    await clearPauseState();
    return null;
  }
}

export async function setPauseState(state: PauseState): Promise<void> {
  await setSecureValue(PAUSE_KEY, 'locknest', JSON.stringify(state));
}

export async function clearPauseState(): Promise<void> {
  await deleteSecureValue(PAUSE_KEY).catch(() => undefined);
}
