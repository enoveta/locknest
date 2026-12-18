/**
 * @format
 */

jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: async () => ({
    getAllAsync: jest.fn(async () => [{user_version: 0}]),
    execAsync: jest.fn(async () => undefined),
    runAsync: jest.fn(async () => ({lastInsertRowId: 1, changes: 1})),
  }),
}));

jest.mock('@react-navigation/native', () => ({
  NavigationContainer: ({children}: {children: React.ReactNode}) => children,
  DarkTheme: {colors: {}},
  useFocusEffect: jest.fn(),
  createNavigationContainerRef: () => ({
    isReady: () => false,
    reset: jest.fn(),
    getCurrentRoute: () => undefined,
  }),
}));

jest.mock('@react-navigation/native-stack', () => ({
  createNativeStackNavigator: () => ({
    Navigator: ({children}: {children: React.ReactNode}) => children,
    Screen: ({children}: {children: React.ReactNode}) => children,
  }),
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: ({children}: {children: React.ReactNode}) => children,
  SafeAreaView: ({children}: {children: React.ReactNode}) => children,
}));

jest.mock('expo-secure-store', () => ({
  setItemAsync: jest.fn(),
  getItemAsync: jest.fn(async () => null),
  deleteItemAsync: jest.fn(),
}));

jest.mock('../src/components/IntruderCamera', () => ({
  IntruderCamera: () => null,
  deleteIntruderPhoto: jest.fn(),
  requestIntruderCameraPermission: jest.fn(async () => undefined),
}));

jest.mock('../src/services/biometricService', () => ({
  getBiometricStatus: jest.fn(async () => ({available: false})),
  authenticateWithBiometrics: jest.fn(async () => false),
}));

jest.mock('../src/services/speechService', () => ({speak: jest.fn()}));

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import App from '../App';

test('renders correctly', async () => {
  await ReactTestRenderer.act(() => {
    ReactTestRenderer.create(<App />);
  });
});
