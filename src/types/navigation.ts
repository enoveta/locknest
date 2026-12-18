/** stayExit: the passcode that ends Stay Mode and lets the phone leave its app. */
export type PasscodeMode = 'create' | 'unlock' | 'change' | 'app' | 'stayExit';

export type PasscodeParams = {
  mode: PasscodeMode;
  packageName?: string;
  appName?: string;
  emoji?: string;
  /** Opened by the Android blocker because someone opened a locked app. */
  fromBlocker?: boolean;
};

export type RootStackParamList = {
  Splash: undefined;
  Onboarding: undefined;
  /**
   * create: first set-up · unlock: open LockNest · change: new passcode
   * app: unlock one protected app (packageName / appName / emoji given)
   */
  Passcode: PasscodeParams | undefined;
  Dashboard: undefined;
  AppLock: undefined;
  AppLocked: {appName: string; emoji: string; packageName: string; granted?: boolean};
  StayMode: undefined;
  GuestMode: undefined;
  /** listen: start the microphone as soon as the screen opens. */
  VoiceAssistant: {listen?: boolean} | undefined;
  Intruder:
    | {
        photoPath?: string;
        cameraError?: string;
        /** Reached after too many wrong passcodes: the only way on is to try again. */
        lockedOut?: boolean;
        retry?: PasscodeParams;
      }
    | undefined;
  SecurityEvents: undefined;
  Settings: undefined;
  Profile: undefined;
};

export type BottomTabKey = 'home' | 'apps' | 'modes' | 'security' | 'settings';
