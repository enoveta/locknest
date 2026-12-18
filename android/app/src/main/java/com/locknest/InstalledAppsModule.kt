package com.locknest

import android.content.ComponentName
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.WritableNativeArray
import com.facebook.react.bridge.WritableNativeMap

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

  @ReactMethod
  fun isBlockerEnabled(promise: Promise) {
    try {
      val enabled = Settings.Secure.getString(
        reactApplicationContext.contentResolver,
        Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES,
      ).orEmpty()
      val component = ComponentName(reactApplicationContext, AppLockAccessibilityService::class.java)
      val names = listOf(component.flattenToString(), component.flattenToShortString())
      val on = enabled.split(':').any { entry -> names.any { it.equals(entry, ignoreCase = true) } }
      promise.resolve(on)
    } catch (error: Exception) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun openAccessibilitySettings() {
    reactApplicationContext.startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).apply {
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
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

  private fun ReadableArray.toStringSet(): Set<String> = buildSet {
    for (index in 0 until size()) {
      getString(index)?.let(::add)
    }
  }
}
