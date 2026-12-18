import * as Speech from 'expo-speech';

/** Reads the assistant's reply aloud. */
export function speak(text: string): void {
  Speech.stop();
  Speech.speak(text, { rate: 1.0 });
}

/** Stops any reply being read aloud, e.g. before listening. */
export function stopSpeaking(): void {
  Speech.stop();
}
