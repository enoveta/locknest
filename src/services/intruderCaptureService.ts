import {NativeModules, PermissionsAndroid, Platform} from 'react-native';
import {
  getLatestIntruderEvidence,
  markEvidenceDeletedByPath,
  markOldEvidenceDeleted,
} from '../database/repositories/securityRepository';
import {recordIntruderEvidence} from './securityService';
import {cameraUnavailableMessage} from '../utils/unlockPolicy';
import {deleteIntruderPhoto} from '../components/IntruderCamera';

const KEEP_PHOTOS = 5;

export type IntruderCaptureResult = {
  photoPath?: string;
  cameraError?: string;
};

/** A function that takes a front-camera photo and returns its uri. */
export type PhotoCapturer = () => Promise<string | undefined>;

function nativeIntruderCamera() {
  return Platform.OS === 'android' ? NativeModules.IntruderCamera : null;
}

async function captureWithNativeModule(): Promise<string | undefined> {
  const permission = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.CAMERA,
  );
  if (permission !== PermissionsAndroid.RESULTS.GRANTED) {
    return undefined;
  }
  return nativeIntruderCamera().captureFrontPhoto();
}

/** Takes an intruder photo with the front camera. */
export async function captureIntruderPhoto(
  eventId: number,
  capture?: PhotoCapturer,
): Promise<IntruderCaptureResult> {
  if (Platform.OS === 'web') {
    return {cameraError: 'The browser preview does not take intruder photos.'};
  }

  try {
    // The camera view on the unlock screen gives the best photo (it has had
    // time to adjust to the light); the APK's native module is the fallback.
    let photoPath = await capture?.().catch(() => undefined);
    if (!photoPath && nativeIntruderCamera()) {
      photoPath = await captureWithNativeModule();
    }
    if (!photoPath) {
      return {
        cameraError:
          'No photo was taken. Allow camera access for LockNest to capture intruders.',
      };
    }
    await recordIntruderEvidence(eventId, photoPath);
    await cleanupOldIntruderPhotos();
    return {photoPath};
  } catch {
    return {cameraError: cameraUnavailableMessage()};
  }
}

export async function cleanupOldIntruderPhotos(): Promise<void> {
  try {
    const extraPaths = await markOldEvidenceDeleted(KEEP_PHOTOS);
    const native = nativeIntruderCamera();
    for (const path of extraPaths) {
      if (native?.deletePhoto) {
        await native.deletePhoto(path).catch(() => null);
      } else {
        deleteIntruderPhoto(path);
      }
    }
  } catch {
    // Cleanup is best-effort and must not block the unlock flow.
  }
}

export async function loadLatestIntruderPhoto(
  userId: number,
): Promise<string | undefined> {
  const evidence = await getLatestIntruderEvidence(userId);
  return evidence?.file_path;
}

/** Deletes an intruder photo from the phone and from LockNest's records. */
export async function removeIntruderPhoto(path: string): Promise<void> {
  await markEvidenceDeletedByPath(path);
  const native = nativeIntruderCamera();
  if (native?.deletePhoto) {
    await native.deletePhoto(path.replace(/^file:\/\//, '')).catch(() => null);
  } else {
    deleteIntruderPhoto(path);
  }
}
