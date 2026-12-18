export type BiometricStatus = {
  available: boolean;
  reason?: string;
};

export async function getBiometricStatus(): Promise<BiometricStatus> {
  return {
    available: false,
    reason: 'Biometric unlock works on a phone, not in the browser preview.',
  };
}

export async function authenticateWithBiometrics(): Promise<boolean> {
  return false;
}
