import { forwardRef, useImperativeHandle } from 'react';

export type IntruderCameraHandle = {
  capture: () => Promise<string | undefined>;
};

export function deleteIntruderPhoto(_uri: string): void {}

export async function requestIntruderCameraPermission(): Promise<void> {}

/** The browser preview takes no intruder photos. */
export const IntruderCamera = forwardRef<IntruderCameraHandle>(function IntruderCamera(_, ref) {
  useImperativeHandle(ref, () => ({ capture: async () => undefined }), []);
  return null;
});
