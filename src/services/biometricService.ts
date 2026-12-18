import * as LocalAuthentication from 'expo-local-authentication';

export type BiometricStatus = {
  available: boolean;
  reason?: string;
};

export async function getBiometricStatus(): Promise<BiometricStatus> {
  try {
    if (!(await LocalAuthentication.hasHardwareAsync())) {
      return { available: false, reason: 'This phone has no fingerprint or face sensor.' };
    }
    if (!(await LocalAuthentication.isEnrolledAsync())) {
      return {
        available: false,
        reason: 'No fingerprint or face is set up on this phone. Add one in the phone settings first.',
      };
    }
    return { available: true };
  } catch {
    return { available: false, reason: 'Biometric unlock is not available on this device.' };
  }
}

export async function authenticateWithBiometrics(): Promise<boolean> {
  const result = await LocalAuthentication.authenticateAsync({
    promptMessage: 'Unlock LockNest',
    cancelLabel: 'Use passcode',
    disableDeviceFallback: true,
  });
  return result.success;
}
