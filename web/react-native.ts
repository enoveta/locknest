// Web stand-in for 'react-native': everything from react-native-web, plus
// stubs for the Android-only APIs the app imports.
export * from 'react-native-web';

export const PermissionsAndroid = {
  PERMISSIONS: {CAMERA: 'android.permission.CAMERA'},
  RESULTS: {GRANTED: 'granted', DENIED: 'denied', NEVER_ASK_AGAIN: 'never_ask_again'},
  async request(): Promise<string> {
    return 'denied';
  },
  async check(): Promise<boolean> {
    return false;
  },
};
