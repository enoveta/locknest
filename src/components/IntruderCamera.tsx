import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Camera, CameraView, useCameraPermissions } from 'expo-camera';
import { Directory, File, Paths } from 'expo-file-system';

export type IntruderCameraHandle = {
  /** Takes a front-camera photo and returns its saved file uri, if any. */
  capture: () => Promise<string | undefined>;
};

const PHOTO_FOLDER = 'intruders';

function photoFolder(): Directory {
  const folder = new Directory(Paths.document, PHOTO_FOLDER);
  if (!folder.exists) {
    folder.create({ intermediates: true });
  }
  return folder;
}

/** Asks for camera access once, ahead of the first unlock. Never throws. */
export async function requestIntruderCameraPermission(): Promise<void> {
  try {
    const current = await Camera.getCameraPermissionsAsync();
    if (!current.granted && current.canAskAgain) {
      await Camera.requestCameraPermissionsAsync();
    }
  } catch {
    // The intruder photo is optional; LockNest works without it.
  }
}

/** Removes a stored intruder photo. Missing files are ignored. */
export function deleteIntruderPhoto(uri: string): void {
  try {
    const file = new File(uri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Best effort only.
  }
}

/**
 * A small front-camera view kept on the unlock screen so a photo can be
 * taken after too many wrong passcodes. Renders nothing without permission.
 */
export const IntruderCamera = forwardRef<IntruderCameraHandle>(function IntruderCamera(_, ref) {
  const cameraRef = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) {
      void requestPermission();
    }
  }, [permission, requestPermission]);

  useImperativeHandle(ref, () => ({
    capture: async () => {
      if (!permission?.granted || !ready || !cameraRef.current) {
        return undefined;
      }
      const picture = await cameraRef.current.takePictureAsync({
        quality: 0.5,
        skipProcessing: true,
        shutterSound: false,
      });
      if (!picture?.uri) {
        return undefined;
      }
      try {
        const saved = new File(photoFolder(), `intruder-${Date.now()}.jpg`);
        new File(picture.uri).move(saved);
        return saved.uri;
      } catch {
        return picture.uri;
      }
    },
  }), [permission?.granted, ready]);

  if (!permission?.granted) {
    return null;
  }

  return (
    <View style={styles.wrap} pointerEvents="none">
      <CameraView
        ref={cameraRef}
        style={styles.camera}
        facing="front"
        animateShutter={false}
        onCameraReady={() => setReady(true)}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    top: 24,
    right: 24,
    width: 44,
    height: 44,
    borderRadius: 22,
    overflow: 'hidden',
    opacity: 0.35,
  },
  camera: {
    flex: 1,
  },
});
