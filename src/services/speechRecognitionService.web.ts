export type ListenHandlers = {
  onPartial: (text: string) => void;
  onFinal: (text: string) => void;
  onError: (message: string) => void;
  onEnd: () => void;
};

type BrowserRecognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function recognitionClass(): (new () => BrowserRecognition) | null {
  const scope = globalThis as unknown as Record<string, unknown>;
  return (scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null) as
    | (new () => BrowserRecognition)
    | null;
}

export function canListen(): boolean {
  return recognitionClass() !== null;
}

/** Browser preview: uses the browser's own speech recognition when it has one. */
export async function startListening(handlers: ListenHandlers): Promise<(() => void) | null> {
  const Recognition = recognitionClass();
  if (!Recognition) {
    handlers.onError('This browser cannot listen. Type the command instead.');
    return null;
  }
  const recognition = new Recognition();
  recognition.lang = 'en-US';
  recognition.interimResults = true;
  recognition.continuous = false;
  let finished = false;
  recognition.onresult = event => {
    const result = event.results[event.results.length - 1];
    const text = result?.[0]?.transcript?.trim() ?? '';
    if (!text) return;
    if (result.isFinal && !finished) {
      finished = true;
      handlers.onFinal(text);
    } else if (!result.isFinal) {
      handlers.onPartial(text);
    }
  };
  recognition.onerror = event => {
    if (event.error === 'aborted') return;
    handlers.onError(
      event.error === 'not-allowed'
        ? 'Allow microphone access in the browser and try again.'
        : 'I could not hear that. Please try again.',
    );
  };
  recognition.onend = () => handlers.onEnd();
  try {
    recognition.start();
  } catch {
    handlers.onError('The microphone could not start.');
    return null;
  }
  return () => recognition.stop();
}
