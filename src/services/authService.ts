import {sha256} from '../utils/hash';
import {
  getSecureValue,
  setSecureValue,
  deleteSecureValue,
  secureKeys,
} from './secureStorage';

const SALT_PREFIX = 'locknest.pin.v1';

function hashPasscode(passcode: string, salt: string): string {
  return sha256(`${SALT_PREFIX}:${salt}:${passcode}`);
}

function createSalt(): string {
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`;
}

export async function hasPasscode(): Promise<boolean> {
  const stored = await getSecureValue(secureKeys.PASSCODE_SERVICE);
  return Boolean(stored);
}

export async function savePasscode(passcode: string): Promise<void> {
  const salt = createSalt();
  const hash = hashPasscode(passcode, salt);
  await setSecureValue(
    secureKeys.PASSCODE_SERVICE,
    'passcode',
    JSON.stringify({salt, hash, length: passcode.length}),
  );
}

/**
 * How many digits the passcode has, so the keypad can unlock as soon as the
 * last digit is typed. Null for passcodes saved before this was recorded.
 */
export async function getPasscodeLength(): Promise<number | null> {
  const stored = await getSecureValue(secureKeys.PASSCODE_SERVICE);
  if (!stored) return null;
  try {
    const parsed = JSON.parse(stored) as {length?: number};
    return typeof parsed.length === 'number' ? parsed.length : null;
  } catch {
    return null;
  }
}

export async function verifyPasscode(passcode: string): Promise<boolean> {
  const stored = await getSecureValue(secureKeys.PASSCODE_SERVICE);
  if (!stored) {
    return false;
  }

  try {
    const parsed = JSON.parse(stored) as {salt: string; hash: string; length?: number};
    const ok = hashPasscode(passcode, parsed.salt) === parsed.hash;
    if (ok && typeof parsed.length !== 'number') {
      // Older saves lack the length that lets the keypad unlock straight away.
      await setSecureValue(
        secureKeys.PASSCODE_SERVICE,
        'passcode',
        JSON.stringify({...parsed, length: passcode.length}),
      ).catch(() => undefined);
    }
    return ok;
  } catch {
    return false;
  }
}

export async function clearPasscode(): Promise<void> {
  await deleteSecureValue(secureKeys.PASSCODE_SERVICE);
}

export async function isOnboardingComplete(): Promise<boolean> {
  const value = await getSecureValue(secureKeys.ONBOARDING_SERVICE);
  return value === '1';
}

export async function markOnboardingComplete(): Promise<void> {
  await setSecureValue(secureKeys.ONBOARDING_SERVICE, 'onboarding', '1');
}

/**
 * The saved passcode check (salt and hash, never the passcode) for the
 * Android lock screen, which checks the passcode without the app.
 */
export async function getPasscodeVerifier(): Promise<{
  salt: string;
  hash: string;
  length: number | null;
} | null> {
  const stored = await getSecureValue(secureKeys.PASSCODE_SERVICE);
  if (!stored) return null;
  try {
    const parsed = JSON.parse(stored) as {salt?: string; hash?: string; length?: number};
    if (!parsed.salt || !parsed.hash) return null;
    return {
      salt: parsed.salt,
      hash: parsed.hash,
      length: typeof parsed.length === 'number' ? parsed.length : null,
    };
  } catch {
    return null;
  }
}
