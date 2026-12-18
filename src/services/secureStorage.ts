import * as SecureStore from 'expo-secure-store';

// expo-secure-store keeps values in the Android Keystore / iOS Keychain and
// works in Expo Go as well as in the LockNest APK.
const PASSCODE_SERVICE = 'com.locknest.passcode';
const DEVICE_SERVICE = 'com.locknest.device';
const ONBOARDING_SERVICE = 'com.locknest.onboarding';

export async function setSecureValue(
  service: string,
  _username: string,
  value: string,
): Promise<void> {
  await SecureStore.setItemAsync(service, value);
}

export async function getSecureValue(service: string): Promise<string | null> {
  return SecureStore.getItemAsync(service);
}

export async function deleteSecureValue(service: string): Promise<void> {
  await SecureStore.deleteItemAsync(service);
}

export const secureKeys = {
  PASSCODE_SERVICE,
  DEVICE_SERVICE,
  ONBOARDING_SERVICE,
};
