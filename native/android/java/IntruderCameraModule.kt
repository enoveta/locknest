package com.locknest

import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File

class IntruderCameraModule(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {
  override fun getName(): String = "IntruderCamera"

  @ReactMethod
  fun captureFrontPhoto(promise: Promise) {
    IntruderPhoto.capture(context) { path, error ->
      if (path != null) {
        promise.resolve(path)
      } else {
        promise.reject(error ?: "INTRUDER_CAPTURE_FAILED", "Unable to take intruder photo")
      }
    }
  }

  @ReactMethod
  fun cleanupOldPhotos(keepCount: Double, promise: Promise) {
    try {
      val dir = File(context.filesDir, "intruder")
      val files = dir.listFiles()?.sortedByDescending { it.lastModified() }.orEmpty()
      val keep = keepCount.toInt().coerceAtLeast(0)
      files.drop(keep).forEach { file -> file.delete() }
      promise.resolve(null)
    } catch (error: Exception) {
      promise.reject("INTRUDER_CLEANUP_FAILED", "Unable to clean up intruder photos", error)
    }
  }

  @ReactMethod
  fun deletePhoto(path: String, promise: Promise) {
    try {
      File(path).takeIf { it.exists() }?.delete()
      promise.resolve(null)
    } catch (error: Exception) {
      promise.reject("INTRUDER_DELETE_FAILED", "Unable to delete intruder photo", error)
    }
  }
}
