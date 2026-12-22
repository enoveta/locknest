import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { appEmoji } from '../services/appLockService';
import { getAppIconUri, peekAppIconUri } from '../services/installedAppsService';

type Props = {
  packageName?: string;
  /** Used for the emoji stand-in when the real icon is not available. */
  appName?: string;
  size?: number;
  style?: StyleProp<ViewStyle>;
};

/**
 * The app's real icon from the phone. In Expo Go and the browser, or while
 * the icon loads, a matching emoji is shown instead.
 */
export function AppIcon({ packageName, appName, size = 40, style }: Props) {
  const [uri, setUri] = useState<string | null | undefined>(() =>
    packageName ? peekAppIconUri(packageName) : null,
  );

  useEffect(() => {
    if (!packageName) {
      setUri(null);
      return;
    }
    let active = true;
    const known = peekAppIconUri(packageName);
    setUri(known);
    if (known === undefined) {
      void getAppIconUri(packageName).then(found => {
        if (active) setUri(found);
      });
    }
    return () => {
      active = false;
    };
  }, [packageName]);

  const box = { width: size, height: size };
  return (
    <View style={[styles.box, box, style]}>
      {uri ? (
        <Image source={{ uri }} style={box} resizeMode="contain" fadeDuration={0} />
      ) : (
        <Text style={{ fontSize: Math.round(size * 0.55) }}>
          {appEmoji(packageName ?? appName ?? '')}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
