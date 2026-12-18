import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StatusBar, StyleSheet, Text, View } from 'react-native';

import { initializeDatabase } from './src/database';
import { AppNavigator } from './src/navigation/AppNavigator';
import { LockNestButton } from './src/components/LockNestButton';
import { colors } from './src/theme';

function App() {
  const [databaseReady, setDatabaseReady] = useState(false);
  const [databaseError, setDatabaseError] = useState<string | null>(null);

  const start = useCallback(() => {
    setDatabaseError(null);
    initializeDatabase()
      .then(() => setDatabaseReady(true))
      .catch(error => {
        console.error('LockNest database initialization failed:', error);
        setDatabaseError(error instanceof Error ? error.message : 'Unknown database error');
      });
  }, []);

  useEffect(() => {
    start();
  }, [start]);

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" />
      {databaseReady ? (
        <AppNavigator />
      ) : (
        <View style={styles.center}>
          {databaseError ? (
            <>
              <Text style={styles.title}>LockNest could not start</Text>
              <Text style={styles.detail}>{databaseError}</Text>
              <LockNestButton title="Try again" onPress={start} />
            </>
          ) : (
            <ActivityIndicator size="large" color={colors.primary} />
          )}
        </View>
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 16,
  },
  title: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '700',
  },
  detail: {
    color: colors.textMuted,
    textAlign: 'center',
  },
});

export default App;
