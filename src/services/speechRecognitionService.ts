import type { ExpoSpeechRecognitionModule as ModuleType } from 'expo-speech-recognition';

/** Callbacks for one listening session. */
export type ListenHandlers = {
  /** Words heard so far, while the person is still speaking. */
  onPartial: (text: string) => void;
  /** The finished sentence. */
  onFinal: (text: string) => void;
  /** A message the person can read. */
  onError: (message: string) => void;
  /** Listening has stopped, for any reason. */
  onEnd: () => void;
};

type Recognizer = typeof ModuleType;

let cached: Recognizer | null | undefined;

/**
 * The native speech module exists only in the LockNest APK (and dev builds).
 * Expo Go does not include it, so load it lazily and fall back to typing.
 */
function recognizer(): Recognizer | null {
  if (cached !== undefined) {
    return cached;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    cached = require('expo-speech-recognition').ExpoSpeechRecognitionModule as Recognizer;
  } catch {
    cached = null;
  }
  return cached;
}

export function canListen(): boolean {
  const module = recognizer();
  if (!module) {
    return false;
  }
  try {
    return module.isRecognitionAvailable();
  } catch {
    return false;
  }
}

function errorMessage(code: string): string {
  switch (code) {
    case 'not-allowed':
      return 'LockNest needs microphone access. Allow it in your phone settings and try again.';
    case 'no-speech':
    case 'speech-timeout':
      return 'I did not hear anything. Tap the microphone and speak.';
    case 'network':
      return 'Speech recognition needs an internet connection on this phone.';
    case 'language-not-supported':
      return 'English speech recognition is not installed on this phone.';
    case 'busy':
      return 'The microphone is busy. Try again in a moment.';
    default:
      return 'I could not hear that. Please try again.';
  }
}

/**
 * Starts listening and returns a function that stops early.
 * Resolves to null when listening could not start (the error handler is called).
 */
export async function startListening(handlers: ListenHandlers): Promise<(() => void) | null> {
  const module = recognizer();
  if (!module) {
    handlers.onError('Speaking commands needs the LockNest app. In Expo Go, type the command instead.');
    return null;
  }

  const permission = await module.requestPermissionsAsync();
  if (!permission.granted) {
    handlers.onError(errorMessage('not-allowed'));
    return null;
  }

  let finished = false;
  const subscriptions = [
    module.addListener('result', event => {
      const text = event.results[0]?.transcript?.trim() ?? '';
      if (!text) return;
      if (event.isFinal) {
        if (!finished) {
          finished = true;
          handlers.onFinal(text);
        }
      } else {
        handlers.onPartial(text);
      }
    }),
    module.addListener('error', event => {
      if (event.error === 'aborted') return;
      finished = true;
      handlers.onError(errorMessage(event.error));
    }),
    module.addListener('end', () => {
      subscriptions.forEach(subscription => subscription.remove());
      handlers.onEnd();
    }),
  ];

  try {
    module.start({
      lang: 'en-US',
      interimResults: true,
      continuous: false,
      maxAlternatives: 1,
    });
  } catch {
    subscriptions.forEach(subscription => subscription.remove());
    handlers.onError(errorMessage('audio-capture'));
    handlers.onEnd();
    return null;
  }

  return () => {
    try {
      module.stop();
    } catch {
      // Already stopped.
    }
  };
}
