package com.locknest

import android.content.ComponentName
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.net.Uri
import android.provider.Settings
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.WritableNativeArray
import com.facebook.react.bridge.WritableNativeMap
import java.io.File
import java.io.FileOutputStream

/** LockNest's bridge to Android: the app list and the app blocker's settings. */
class InstalledAppsModule(context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {
  override fun getName(): String = "InstalledApps"

  @ReactMethod
  fun listLaunchableApps(promise: Promise) {
    try {
      val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
      val manager = reactApplicationContext.packageManager
      val apps = manager
        .queryIntentActivities(intent, 0)
        .mapNotNull { resolveInfo ->
          val packageName = resolveInfo.activityInfo?.packageName ?: return@mapNotNull null
          if (packageName == reactApplicationContext.packageName) return@mapNotNull null
          packageName to resolveInfo.loadLabel(manager).toString()
        }
        .distinctBy { it.first }
        .sortedBy { it.second.lowercase() }

      val result = WritableNativeArray()
      apps.forEach { (packageName, label) ->
        result.pushMap(WritableNativeMap().apply {
          putString("packageName", packageName)
          putString("appName", label)
        })
      }
      promise.resolve(result)
    } catch (error: Exception) {
      promise.reject("INSTALLED_APPS_ERROR", "Unable to read installed apps", error)
    }
  }

  /**
   * The app's real launcher icon as a small PNG file (file:// URI), or null.
   * Icons are saved once in the cache and redrawn only after the app updates.
   */
  @ReactMethod
  fun getAppIcon(packageName: String, promise: Promise) {
    try {
      val manager = reactApplicationContext.packageManager
      val updatedAt = try {
        manager.getPackageInfo(packageName, 0).lastUpdateTime
      } catch (_: Exception) {
        promise.resolve(null)
        return
      }
      val dir = File(reactApplicationContext.cacheDir, "app-icons").apply { mkdirs() }
      val file = File(dir, "$packageName-$updatedAt.png")
      if (!file.exists()) {
        dir.listFiles { f -> f.name.startsWith("$packageName-") }?.forEach { it.delete() }
        val drawable = manager.getApplicationIcon(packageName)
        val bitmap = Bitmap.createBitmap(ICON_PX, ICON_PX, Bitmap.Config.ARGB_8888)
        drawable.setBounds(0, 0, ICON_PX, ICON_PX)
        drawable.draw(Canvas(bitmap))
        FileOutputStream(file).use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
        bitmap.recycle()
      }
      promise.resolve(Uri.fromFile(file).toString())
    } catch (error: Exception) {
      promise.resolve(null)
    }
  }

  /** One app's name, much faster than listing every app. */
  @ReactMethod
  fun getAppLabel(packageName: String, promise: Promise) {
    try {
      val manager = reactApplicationContext.packageManager
      val info = manager.getApplicationInfo(packageName, 0)
      promise.resolve(manager.getApplicationLabel(info).toString())
    } catch (error: Exception) {
      promise.resolve(null)
    }
  }

  @ReactMethod
  fun setLockedPackages(packages: ReadableArray, promise: Promise) {
    prefs().edit()
      .putStringSet(AppLockAccessibilityService.LOCKED_PACKAGES, packages.toStringSet())
      .apply()
    promise.resolve(null)
  }

  /** mode: "guest", "stay" or null. expiresAt: when Guest Mode ends (ms), 0 for never. */
  @ReactMethod
  fun setAccessPolicy(mode: String?, packages: ReadableArray, expiresAt: Double, promise: Promise) {
    prefs().edit()
      .putString(AppLockAccessibilityService.ACCESS_MODE, mode)
      .putStringSet(AppLockAccessibilityService.ALLOWED_PACKAGES, packages.toStringSet())
      .putLong(AppLockAccessibilityService.ACCESS_EXPIRES_AT, expiresAt.toLong())
      .apply()
    promise.resolve(null)
  }

  /**
   * Gives the native lock screen what it needs to check the passcode without
   * the app: the salt and hash (never the passcode), its length, and settings.
   */
  @ReactMethod
  fun setLockConfig(
    salt: String?,
    hash: String?,
    length: Double,
    biometricEnabled: Boolean,
    maxFailedAttempts: Double,
    promise: Promise,
  ) {
    val editor = prefs().edit()
    if (salt != null && hash != null) {
      editor.putString(LockStore.PIN_SALT, salt).putString(LockStore.PIN_HASH, hash)
    } else {
      editor.remove(LockStore.PIN_SALT).remove(LockStore.PIN_HASH)
    }
    editor
      .putInt(LockStore.PIN_LENGTH, length.toInt())
      .putBoolean(LockStore.BIOMETRIC, biometricEnabled)
      .putInt(LockStore.MAX_ATTEMPTS, maxFailedAttempts.toInt())
      .apply()
    promise.resolve(null)
  }

  /** What the native lock screen did since last asked (JSON list), then forgets it. */
  @ReactMethod
  fun takeLockEvents(promise: Promise) {
    promise.resolve(LockStore.takeEvents(reactApplicationContext))
  }

  /** untilMs: when the pause ends (ms), -1 for "until turned back on", 0 to resume. */
  @ReactMethod
  fun setPausedUntil(untilMs: Double, promise: Promise) {
    val until = untilMs.toLong()
    prefs().edit().apply {
      if (until == 0L) remove(AppLockAccessibilityService.PAUSED_UNTIL)
      else putLong(AppLockAccessibilityService.PAUSED_UNTIL, until)
      remove(AppLockAccessibilityService.UNLOCKED_PACKAGE)
    }.apply()
    promise.resolve(null)
  }

  /** The Stay Mode / Guest Mode the blocker is enforcing now ("stay", "guest" or null). */
  @ReactMethod
  fun getAccessMode(promise: Promise) {
    promise.resolve(prefs().getString(AppLockAccessibilityService.ACCESS_MODE, null))
  }

  /** True only when the blocker is switched on AND running. */
  @ReactMethod
  fun isBlockerEnabled(promise: Promise) {
    promise.resolve(
      try {
        BlockerSwitch.isWorking(reactApplicationContext)
      } catch (_: Exception) {
        false
      },
    )
  }

  /** Whether LockNest may switch the blocker on itself (no Settings needed). */
  @ReactMethod
  fun canEnableBlockerDirectly(promise: Promise) {
    promise.resolve(BlockerSwitch.canSwitch(reactApplicationContext))
  }

  /** Switches the blocker on (or restarts it) without Settings. */
  @ReactMethod
  fun enableBlockerDirectly(promise: Promise) {
    promise.resolve(BlockerSwitch.enable(reactApplicationContext))
  }

  @ReactMethod
  fun openAccessibilitySettings() {
    val context = reactApplicationContext
    val component = ComponentName(context, AppLockAccessibilityService::class.java).flattenToString()
    prefs().edit()
      .putLong(AppLockAccessibilityService.RETURN_AFTER_ENABLE, System.currentTimeMillis())
      .apply()
    if (android.os.Build.VERSION.SDK_INT >= 33) {
      try {
        context.startActivity(Intent("android.settings.ACCESSIBILITY_DETAILS_SETTINGS").apply {
          putExtra(Intent.EXTRA_COMPONENT_NAME, component)
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_HISTORY)
        })
        return
      } catch (_: Exception) {
        // Fall back to the list below.
      }
    }
    val highlight = android.os.Bundle().apply { putString(":settings:fragment_args_key", component) }
    context.startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).apply {
      putExtra(":settings:fragment_args_key", component)
      putExtra(":settings:show_fragment_args", highlight)
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_HISTORY)
    })
  }

  @ReactMethod
  fun openAppDetailsSettings() {
    reactApplicationContext.startActivity(
      Intent(
        Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
        Uri.parse("package:${reactApplicationContext.packageName}"),
      ).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) },
    )
  }

  @ReactMethod
  fun goHome() {
    reactApplicationContext.startActivity(
      Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      },
    )
  }

  @ReactMethod
  fun openLockedPackage(packageName: String, promise: Promise) {
    try {
      val launchIntent = reactApplicationContext.packageManager
        .getLaunchIntentForPackage(packageName)
      if (launchIntent == null) {
        promise.reject("APP_LAUNCH_FAILED", "Unable to open the unlocked app")
        return
      }
      prefs().edit()
        .putString(AppLockAccessibilityService.UNLOCKED_PACKAGE, packageName)
        .remove(AppLockAccessibilityService.PENDING_PACKAGE)
        .apply()
      launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      reactApplicationContext.startActivity(launchIntent)
      promise.resolve(null)
    } catch (error: Exception) {
      promise.reject("APP_LAUNCH_FAILED", "Unable to open the unlocked app", error)
    }
  }

  @ReactMethod
  fun markPackageUnlocked(packageName: String, promise: Promise) {
    prefs().edit()
      .putString(AppLockAccessibilityService.UNLOCKED_PACKAGE, packageName)
      .apply()
    promise.resolve(null)
  }

  @ReactMethod
  fun getPendingLockedPackage(promise: Promise) {
    promise.resolve(prefs().getString(AppLockAccessibilityService.PENDING_PACKAGE, null))
  }

  @ReactMethod
  fun clearPendingLockedPackage() {
    prefs().edit().remove(AppLockAccessibilityService.PENDING_PACKAGE).apply()
  }

  private fun prefs() = AppLockAccessibilityService.prefs(reactApplicationContext)

  private companion object {
    /** Icon size in pixels: sharp at 48dp on high-density screens. */
    const val ICON_PX = 144
  }

  private fun ReadableArray.toStringSet(): Set<String> = buildSet {
    for (index in 0 until size()) {
      getString(index)?.let(::add)
    }
  }
}
