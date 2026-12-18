import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../types/navigation';
import { LockNestCard } from '../../components/LockNestCard';
import { LockNestHeader } from '../../components/LockNestHeader';
import { LockNestButton } from '../../components/LockNestButton';
import { Screen } from '../../components/Screen';
import { colors } from '../../theme';
import { EXAMPLE_VOICE_COMMANDS, executeVoiceCommand } from '../../services/voiceCommandService';
import { ensureLocalUser } from '../../services/userService';
import { loadSettings } from '../../services/settingsService';
import { speak, stopSpeaking } from '../../services/speechService';
import { canListen, startListening } from '../../services/speechRecognitionService';
import { isInstalledAppsBridgeAvailable, openLockedPackage } from '../../services/installedAppsService';

type Phase = 'idle' | 'listening' | 'processing' | 'success' | 'error';

const PHASE_LABEL: Record<Phase, string> = {
  idle: 'Ready',
  listening: 'Listening…',
  processing: 'Working…',
  success: 'Done',
  error: 'Try again',
};

type Props = NativeStackScreenProps<RootStackParamList, 'VoiceAssistant'>;

export function VoiceAssistantScreen({ navigation, route }: Props) {
  const micAvailable = canListen();
  const [phase, setPhase] = useState<Phase>('idle');
  const [message, setMessage] = useState(
    micAvailable
      ? 'Tap the microphone and say a command.'
      : 'Type a command, or tap the microphone on your keyboard and say it.',
  );
  const [command, setCommand] = useState('');
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [readAloud, setReadAloud] = useState(true);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const runRef = useRef<(raw: string) => Promise<void>>(async () => undefined);
  const autoListen = route.params?.listen === true;

  const stopListening = useCallback(() => {
    stopRef.current?.();
    stopRef.current = null;
  }, []);

  // Never keep the microphone on after leaving the screen.
  useEffect(() => stopListening, [stopListening]);

  const listen = useCallback(async () => {
    if (stopRef.current) {
      stopListening();
      return;
    }
    if (!voiceEnabled) {
      setPhase('error');
      setMessage('The voice assistant is turned off. Turn it on in Settings.');
      return;
    }
    if (!micAvailable) {
      inputRef.current?.focus();
      return;
    }
    stopSpeaking();
    setPhase('listening');
    setMessage('Say a command, e.g. “Turn on Stay Mode”.');
    let heard = false;
    stopRef.current = await startListening({
      onPartial: text => setMessage(`“${text}”`),
      onFinal: text => {
        heard = true;
        stopRef.current = null;
        void runRef.current(text);
      },
      onError: text => {
        heard = true;
        stopRef.current = null;
        setPhase('error');
        setMessage(text);
      },
      onEnd: () => {
        stopRef.current = null;
        if (!heard) {
          setPhase('idle');
          setMessage('Tap the microphone and say a command.');
        }
      },
    });
  }, [micAvailable, stopListening, voiceEnabled]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      ensureLocalUser()
        .then(user => loadSettings(user.id))
        .then(settings => {
          if (!active) return;
          setVoiceEnabled(settings.voiceEnabled);
          if (!settings.voiceEnabled) {
            setPhase('error');
            setMessage('The voice assistant is turned off. Turn it on in Settings.');
          } else if (autoListen && micAvailable) {
            navigation.setParams({ listen: false });
            void listen();
          }
        })
        .catch(() => undefined);
      return () => {
        active = false;
        stopListening();
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [autoListen]),
  );

  const run = async (raw: string) => {
    if (!voiceEnabled) {
      setPhase('error');
      setMessage('The voice assistant is turned off. Turn it on in Settings.');
      return;
    }
    if (!raw.trim()) {
      inputRef.current?.focus();
      return;
    }
    setPhase('processing');
    setMessage(`“${raw.trim()}”`);
    try {
      const user = await ensureLocalUser();
      const result = await executeVoiceCommand(user.id, raw);
      setPhase(result.ok ? 'success' : 'error');
      setMessage(result.message);
      setCommand('');
      if (readAloud) {
        speak(result.message);
      }
      if (result.openPackage && isInstalledAppsBridgeAvailable()) {
        const pkg = result.openPackage;
        setTimeout(() => void openLockedPackage(pkg).catch(() => undefined), 900);
      } else if (result.navigateTo) {
        const target = result.navigateTo;
        setTimeout(() => navigation.navigate(target), 900);
      }
    } catch (error) {
      console.warn('Voice command failed:', error);
      setPhase('error');
      setMessage('That command failed. Please try again.');
    }
  };
  runRef.current = run;

  return (
    <Screen scroll>
      <LockNestHeader title="Voice Assistant" subtitle="Control LockNest with words" onBack={() => navigation.goBack()} />

      <LockNestCard variant="accent" style={styles.hero}>
        <Text style={[styles.phase, phase === 'error' ? styles.phaseError : phase === 'success' ? styles.phaseOk : null]}>
          {PHASE_LABEL[phase]}
        </Text>
        <Text style={styles.message}>{message}</Text>
        <Pressable
          accessibilityLabel={phase === 'listening' ? 'Stop listening' : 'Speak a command'}
          onPress={() => void listen()}
          style={({ pressed }) => [
            styles.micButton,
            phase === 'listening' ? styles.micListening : null,
            pressed ? styles.pressed : null,
          ]}>
          <Text style={styles.micText}>{phase === 'listening' ? '⏹️' : '🎙️'}</Text>
        </Pressable>
        <Text style={styles.micHint}>
          {phase === 'listening' ? 'Tap to stop' : micAvailable ? 'Tap and speak' : 'Tap to type'}
        </Text>
      </LockNestCard>

      {voiceEnabled ? (
        <View style={styles.inputRow}>
          <TextInput
            ref={inputRef}
            value={command}
            onChangeText={setCommand}
            placeholder="e.g. Turn on Guest Mode"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
            returnKeyType="send"
            onSubmitEditing={() => run(command)}
          />
          <LockNestButton title="Send" onPress={() => run(command)} style={styles.send} />
        </View>
      ) : (
        <LockNestButton title="Open Settings" onPress={() => navigation.navigate('Settings')} style={styles.settingsButton} />
      )}

      <Pressable onPress={() => setReadAloud(value => !value)} style={styles.readAloud}>
        <Text style={styles.readAloudText}>{readAloud ? '🔊 Replies are read aloud' : '🔇 Replies are silent'}</Text>
      </Pressable>

      <LockNestCard>
        <Text style={styles.label}>Try a command</Text>
        {EXAMPLE_VOICE_COMMANDS.map(example => (
          <Pressable
            key={example.action}
            onPress={() => run(example.label)}
            style={({ pressed }) => [styles.commandRow, pressed ? styles.pressed : null]}>
            <Text style={styles.commandText}>{example.label}</Text>
            <Text style={styles.commandArrow}>›</Text>
          </Pressable>
        ))}
      </LockNestCard>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: {
    alignItems: 'center',
    marginBottom: 16,
  },
  phase: {
    color: colors.primarySoft,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  phaseOk: {
    color: colors.green,
  },
  phaseError: {
    color: colors.amber,
  },
  message: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 10,
    marginBottom: 16,
    lineHeight: 24,
  },
  micButton: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micListening: {
    backgroundColor: colors.red,
  },
  micText: {
    fontSize: 32,
  },
  micHint: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 8,
  },
  inputRow: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    marginBottom: 10,
  },
  input: {
    flex: 1,
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: colors.text,
    fontSize: 15,
  },
  send: {
    paddingHorizontal: 18,
  },
  settingsButton: {
    marginBottom: 10,
  },
  readAloud: {
    alignSelf: 'flex-start',
    marginBottom: 14,
    paddingVertical: 4,
  },
  readAloudText: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '600',
  },
  label: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  commandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  pressed: {
    opacity: 0.7,
  },
  commandText: {
    flex: 1,
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
  },
  commandArrow: {
    color: colors.textMuted,
    fontSize: 20,
  },
});
