package com.locknest

import android.Manifest
import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.provider.Settings

/**
 * Turns LockNest's app blocker (its Accessibility service) on without the
 * Settings screens. Android only allows this to an app holding
 * WRITE_SECURE_SETTINGS, which a computer grants once with
 * `adb shell pm grant com.locknest android.permission.WRITE_SECURE_SETTINGS`.
 * Without it, the person switches it on in Settings as usual.
 */
object BlockerSwitch {
  private fun component(context: Context) =
    ComponentName(context, AppLockAccessibilityService::class.java)

  fun canSwitch(context: Context): Boolean =
    context.checkSelfPermission(Manifest.permission.WRITE_SECURE_SETTINGS) ==
      PackageManager.PERMISSION_GRANTED

  /** Switched on in Android's settings (it may still have stopped). */
  fun isListed(context: Context): Boolean {
    val enabled = Settings.Secure.getString(
      context.contentResolver,
      Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES,
    ).orEmpty()
    val names = names(context)
    return enabled.split(':').any { entry -> names.any { it.equals(entry, ignoreCase = true) } }
  }

  /** Switched on and actually running, so locked apps really are blocked. */
  fun isWorking(context: Context): Boolean = isListed(context) && AppLockAccessibilityService.running

  /**
   * Switches the blocker on, or restarts it if Android stopped it.
   * Returns false when LockNest is not allowed to.
   */
  fun enable(context: Context): Boolean {
    if (!canSwitch(context)) return false
    return try {
      val resolver = context.contentResolver
      val names = names(context)
      val others = Settings.Secure.getString(resolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES)
        .orEmpty()
        .split(':')
        .filter { entry -> entry.isNotBlank() && names.none { it.equals(entry, ignoreCase = true) } }
      val ours = component(context).flattenToString()
      if (isListed(context)) {
        // Listed but stopped (Android marks it as crashed): take it off and
        // put it back, which makes Android start it again.
        Settings.Secure.putString(resolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES, others.joinToString(":"))
      }
      Settings.Secure.putString(
        resolver,
        Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES,
        (others + ours).joinToString(":"),
      )
      Settings.Secure.putInt(resolver, Settings.Secure.ACCESSIBILITY_ENABLED, 1)
      true
    } catch (_: Exception) {
      false
    }
  }

  private fun names(context: Context): List<String> {
    val c = component(context)
    return listOf(c.flattenToString(), c.flattenToShortString())
  }
}
