package com.locknest

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.ImageFormat
import android.hardware.camera2.CameraCaptureSession
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraDevice
import android.hardware.camera2.CameraManager
import android.media.ImageReader
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import androidx.core.content.ContextCompat
import java.io.File
import java.io.FileOutputStream

/**
 * Takes one front-camera photo without showing anything on screen.
 * The camera runs for a moment first so the photo is not black.
 * The result (a file path, or null) is delivered on a background thread.
 */
object IntruderPhoto {
  private const val WARM_UP_MS = 700L
  private const val GIVE_UP_MS = 6_000L

  fun capture(context: Context, done: (path: String?, error: String?) -> Unit) {
    val app = context.applicationContext
    if (ContextCompat.checkSelfPermission(app, Manifest.permission.CAMERA) !=
        PackageManager.PERMISSION_GRANTED) {
      done(null, "CAMERA_PERMISSION_REQUIRED")
      return
    }

    val cameraManager = app.getSystemService(CameraManager::class.java)
    val cameraId = try {
      cameraManager.cameraIdList.firstOrNull { id ->
        cameraManager.getCameraCharacteristics(id)
          .get(CameraCharacteristics.LENS_FACING) == CameraCharacteristics.LENS_FACING_FRONT
      }
    } catch (_: Exception) {
      null
    }
    if (cameraId == null) {
      done(null, "NO_FRONT_CAMERA")
      return
    }

    val thread = HandlerThread("locknest-intruder-camera").apply { start() }
    val handler = Handler(thread.looper)
    val reader = ImageReader.newInstance(640, 480, ImageFormat.JPEG, 2)
    val dir = File(app.filesDir, "intruder").apply { mkdirs() }
    val photo = File(dir, "intruder-${System.currentTimeMillis()}.jpg")
    var camera: CameraDevice? = null
    var session: CameraCaptureSession? = null
    var finished = false
    val startedAt = SystemClock.elapsedRealtime()

    fun finish(path: String?, error: String?) {
      if (finished) return
      finished = true
      try { session?.close() } catch (_: Exception) {}
      try { camera?.close() } catch (_: Exception) {}
      try { reader.close() } catch (_: Exception) {}
      thread.quitSafely()
      done(path, error)
    }

    handler.postDelayed({ finish(null, "INTRUDER_CAPTURE_TIMEOUT") }, GIVE_UP_MS)

    reader.setOnImageAvailableListener({ imageReader ->
      val image = try { imageReader.acquireLatestImage() } catch (_: Exception) { null }
      if (image == null) return@setOnImageAvailableListener
      try {
        if (finished || SystemClock.elapsedRealtime() - startedAt < WARM_UP_MS) return@setOnImageAvailableListener
        FileOutputStream(photo).use { stream ->
          val buffer = image.planes[0].buffer
          val bytes = ByteArray(buffer.remaining())
          buffer.get(bytes)
          stream.write(bytes)
        }
        finish(photo.absolutePath, null)
      } catch (_: Exception) {
        finish(null, "INTRUDER_CAPTURE_FAILED")
      } finally {
        image.close()
      }
    }, handler)

    try {
      cameraManager.openCamera(cameraId, object : CameraDevice.StateCallback() {
        override fun onOpened(device: CameraDevice) {
          camera = device
          try {
            @Suppress("DEPRECATION")
            device.createCaptureSession(
              listOf(reader.surface),
              object : CameraCaptureSession.StateCallback() {
                override fun onConfigured(configured: CameraCaptureSession) {
                  session = configured
                  try {
                    val request = device.createCaptureRequest(CameraDevice.TEMPLATE_STILL_CAPTURE).apply {
                      addTarget(reader.surface)
                    }.build()
                    // Keep taking frames so exposure settles; the listener keeps
                    // the first one after the warm-up.
                    configured.setRepeatingRequest(request, null, handler)
                  } catch (_: Exception) {
                    finish(null, "INTRUDER_CAPTURE_FAILED")
                  }
                }

                override fun onConfigureFailed(failed: CameraCaptureSession) {
                  finish(null, "INTRUDER_CAPTURE_FAILED")
                }
              },
              handler,
            )
          } catch (_: Exception) {
            finish(null, "INTRUDER_CAPTURE_FAILED")
          }
        }

        override fun onDisconnected(device: CameraDevice) {
          device.close()
          finish(null, "INTRUDER_CAMERA_DISCONNECTED")
        }

        override fun onError(device: CameraDevice, error: Int) {
          device.close()
          finish(null, "INTRUDER_CAMERA_ERROR")
        }
      }, handler)
    } catch (_: SecurityException) {
      finish(null, "CAMERA_PERMISSION_REQUIRED")
    } catch (_: Exception) {
      finish(null, "INTRUDER_CAPTURE_FAILED")
    }
  }
}
