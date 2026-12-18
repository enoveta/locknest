package com.locknest

import android.accessibilityservice.AccessibilityService
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.os.Build
import android.provider.Settings
import android.telecom.TelecomManager
import android.view.accessibility.AccessibilityEvent

/**
 * Watches which app comes to the front and sends locked ones to LockNest's
 * passcode screen. The rules match LockNest's own (appLockService.checkAppAccess):
 *  - Guest Mode: only the guest's apps open; the rest need the owner's passcode.
 *  - Stay Mode: Stay apps open freely; other locked apps need the passcode.
 *  - Otherwise: locked apps need the passcode.
 * The home screen, keyboard, notification shade, calls and permission pop-ups
 * are never blocked, so the phone can always be used and calls answered.
 */
class AppLockAccessibilityService : AccessibilityService() {

  private var launchers: Set<String> = emptySet()
  private var launchersReadAt = 0L

  override fun onServiceConnected() {
    super.onServiceConnected()
    refreshLaunchers(force = true)
  }

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    if (event?.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
    val packageName = event.packageName?.toString() ?: return
    if (packageName == this.packageName) return
    if (isOverlay(packageName)) return

    val prefs = prefs(this)

    // The app the owner just unlocked stays open until they leave it.
    val unlocked = prefs.getString(UNLOCKED_PACKAGE, null)
    if (unlocked != null) {
      if (packageName == unlocked) return
      prefs.edit().remove(UNLOCKED_PACKAGE).apply()
    }

    refreshLaunchers(force = false)
    if (packageName in launchers || isAlwaysAllowed(packageName)) return

    if (!shouldBlock(prefs, packageName)) return

    // Ignore repeated events for the same app while its prompt is opening.
    val now = System.currentTimeMillis()
    val lastPackage = prefs.getString(LAST_PROMPT_PACKAGE, null)
    val lastPrompt = prefs.getLong(LAST_PROMPT, 0)
    if (lastPackage == packageName && now - lastPrompt < PROMPT_COOLDOWN_MS) return

    prefs.edit()
      .putLong(LAST_PROMPT, now)
      .putString(LAST_PROMPT_PACKAGE, packageName)
      .putString(PENDING_PACKAGE, packageName)
      .apply()
    startActivity(Intent(this, MainActivity::class.java).apply {
      addFlags(
        Intent.FLAG_ACTIVITY_NEW_TASK or
          Intent.FLAG_ACTIVITY_CLEAR_TOP or
          Intent.FLAG_ACTIVITY_SINGLE_TOP,
      )
      putExtra(EXTRA_LOCKED_PACKAGE, packageName)
    })
  }

  override fun onInterrupt() = Unit

  private fun shouldBlock(prefs: SharedPreferences, packageName: String): Boolean {
    val locked = prefs.getStringSet(LOCKED_PACKAGES, emptySet()).orEmpty()
    val allowed = prefs.getStringSet(ALLOWED_PACKAGES, emptySet()).orEmpty()
    var mode = prefs.getString(ACCESS_MODE, null)
    val endsAt = prefs.getLong(ACCESS_EXPIRES_AT, 0)
    if (mode == MODE_GUEST && endsAt > 0 && System.currentTimeMillis() >= endsAt) {
      // Guest time is up: back to normal locks, even if LockNest is closed.
      prefs.edit().remove(ACCESS_MODE).remove(ALLOWED_PACKAGES).remove(ACCESS_EXPIRES_AT).apply()
      mode = null
    }
    return when (mode) {
      MODE_GUEST -> packageName !in allowed
      MODE_STAY -> packageName in locked && packageName !in allowed
      else -> packageName in locked
    }
  }

  /** Windows drawn over the current app: keyboard and the system bars. */
  private fun isOverlay(packageName: String): Boolean {
    if (packageName in SYSTEM_OVERLAYS) return true
    val ime = Settings.Secure.getString(contentResolver, Settings.Secure.DEFAULT_INPUT_METHOD)
    return ime != null && ime.substringBefore('/') == packageName
  }

  /** Calls and permission pop-ups must always work. */
  private fun isAlwaysAllowed(packageName: String): Boolean {
    if (packageName in ALWAYS_ALLOWED) return true
    val dialer = try {
      getSystemService(TelecomManager::class.java)?.defaultDialerPackage
    } catch (_: Exception) {
      null
    }
    return dialer != null && dialer == packageName
  }

  private fun refreshLaunchers(force: Boolean) {
    val now = System.currentTimeMillis()
    if (!force && now - launchersReadAt < LAUNCHER_REFRESH_MS) return
    launchersReadAt = now
    launchers = try {
      val home = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
      val matches = if (Build.VERSION.SDK_INT >= 33) {
        packageManager.queryIntentActivities(
          home,
          android.content.pm.PackageManager.ResolveInfoFlags.of(0),
        )
      } else {
        @Suppress("DEPRECATION")
        packageManager.queryIntentActivities(home, 0)
      }
      matches.mapNotNull { it.activityInfo?.packageName }.toSet()
    } catch (_: Exception) {
      emptySet()
    }
  }

  companion object {
    const val PREFS = "locknest.app_lock"
    const val LOCKED_PACKAGES = "locked_packages"
    const val LAST_PROMPT = "last_prompt"
    const val LAST_PROMPT_PACKAGE = "last_prompt_package"
    const val PENDING_PACKAGE = "pending_package"
    const val UNLOCKED_PACKAGE = "unlocked_package"
    const val ACCESS_MODE = "access_mode"
    const val ALLOWED_PACKAGES = "access_allowed_packages"
    const val ACCESS_EXPIRES_AT = "access_expires_at"
    const val EXTRA_LOCKED_PACKAGE = "locked_package"
    const val MODE_GUEST = "guest"
    const val MODE_STAY = "stay"
    private const val PROMPT_COOLDOWN_MS = 1_500L
    private const val LAUNCHER_REFRESH_MS = 60_000L

    private val SYSTEM_OVERLAYS = setOf(
      "com.android.systemui",
      "android",
    )

    private val ALWAYS_ALLOWED = setOf(
      "com.android.incallui",
      "com.android.server.telecom",
      "com.android.phone",
      "com.android.emergency",
      "com.google.android.permissioncontroller",
      "com.android.permissioncontroller",
    )

    fun prefs(context: Context): SharedPreferences =
      context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
  }
}
