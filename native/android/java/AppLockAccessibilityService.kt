package com.locknest

import android.accessibilityservice.AccessibilityService
import android.app.KeyguardManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.SharedPreferences
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import android.telecom.TelecomManager
import android.view.accessibility.AccessibilityEvent
import android.widget.Toast

/**
 * Watches which app comes to the front and covers locked ones with
 * LockNest's passcode screen (LockActivity). The rules match LockNest's own (appLockService.checkAppAccess):
 *  - Guest Mode: only the guest's apps open; the rest need the owner's passcode.
 *  - Stay Mode: the phone stays in one app; leaving it needs the passcode.
 *  - Otherwise: locked apps need the passcode.
 * The home screen, keyboard, notification shade, calls and permission pop-ups
 * are never blocked, so the phone can always be used and calls answered.
 */
class AppLockAccessibilityService : AccessibilityService() {

  private var launchers: Set<String> = emptySet()
  private var launchersReadAt = 0L
  private var ime: String? = null
  private var dialer: String? = null
  private var systemReadAt = 0L

  private var lastPromptKey: String? = null
  private var lastPromptAt = 0L
  /** The app on screen now, as far as the blocker knows. */
  private var currentPackage: String? = null

  /**
   * Screen off: whatever was unlocked locks again. Screen back on: if a
   * locked app is still on screen, ask for the passcode before it shows.
   */
  private val screenReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      when (intent.action) {
        Intent.ACTION_SCREEN_OFF -> {
          prefs(context).edit().remove(UNLOCKED_PACKAGE).apply()
          lastPromptKey = null
        }
        Intent.ACTION_USER_PRESENT, Intent.ACTION_SCREEN_ON -> {
          val keyguard = context.getSystemService(KeyguardManager::class.java)
          if (intent.action == Intent.ACTION_SCREEN_ON && keyguard?.isKeyguardLocked == true) return
          currentPackage?.let { check(it) }
        }
      }
    }
  }

  override fun onServiceConnected() {
    super.onServiceConnected()
    running = true
    refreshLaunchers(force = true)
    refreshSystemApps(force = true)
    try {
      registerReceiver(screenReceiver, IntentFilter().apply {
        addAction(Intent.ACTION_SCREEN_OFF)
        addAction(Intent.ACTION_SCREEN_ON)
        addAction(Intent.ACTION_USER_PRESENT)
      })
    } catch (_: Exception) {
    }
    returnToLockNest()
  }

  override fun onUnbind(intent: Intent?): Boolean {
    running = false
    return super.onUnbind(intent)
  }

  override fun onDestroy() {
    running = false
    try {
      unregisterReceiver(screenReceiver)
    } catch (_: Exception) {
    }
    super.onDestroy()
  }

  /** Just switched on from LockNest: take the person straight back to it. */
  private fun returnToLockNest() {
    val prefs = prefs(this)
    val askedAt = prefs.getLong(RETURN_AFTER_ENABLE, 0)
    if (askedAt == 0L) return
    prefs.edit().remove(RETURN_AFTER_ENABLE).apply()
    if (System.currentTimeMillis() - askedAt > RETURN_WINDOW_MS) return
    try {
      Toast.makeText(this, "LockNest app blocking is on", Toast.LENGTH_SHORT).show()
      startActivity(Intent(this, MainActivity::class.java).apply {
        addFlags(
          Intent.FLAG_ACTIVITY_NEW_TASK or
            Intent.FLAG_ACTIVITY_SINGLE_TOP or
            Intent.FLAG_ACTIVITY_REORDER_TO_FRONT,
        )
      })
    } catch (_: Exception) {
    }
  }

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    if (event?.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
    val packageName = event.packageName?.toString() ?: return
    if (isOverlay(packageName)) return
    currentPackage = packageName
    check(packageName)
  }

  /** Asks for the passcode if [packageName] may not be used right now. */
  private fun check(packageName: String) {
    if (packageName == this.packageName) return
    val prefs = prefs(this)
    // Paused from LockNest: nothing is locked until the pause ends.
    if (isPaused(prefs)) return
    refreshLaunchers(force = false)
    refreshSystemApps()

    // Stay Mode: the phone stays in one app. Anything else (home screen,
    // recent apps, another app) brings up LockNest's passcode to leave.
    val stayApp = stayApp(prefs)
    if (stayApp != null) {
      if (packageName == stayApp || isAlwaysAllowed(packageName) || packageName in STAY_HELPERS) return
      prompt(prefs, LockActivity.MODE_STAY, stayApp, attempted = packageName.takeIf { it !in launchers }) {
        putBoolean(PENDING_STAY_EXIT, true)
      }
      return
    }

    // The app the owner just unlocked stays open until they leave it.
    val unlocked = prefs.getString(UNLOCKED_PACKAGE, null)
    if (unlocked != null) {
      if (packageName == unlocked) return
      prefs.edit().remove(UNLOCKED_PACKAGE).apply()
    }

    if (packageName in launchers || isAlwaysAllowed(packageName)) return
    if (!shouldBlock(prefs, packageName)) return

    prompt(prefs, LockActivity.MODE_APP, packageName) {
      putString(PENDING_PACKAGE, packageName)
    }
  }

  /**
   * Shows the passcode screen. LockNest's own native lock screen opens at
   * once; the full app is only used until it has a copy of the passcode check.
   */
  private fun prompt(
    prefs: SharedPreferences,
    mode: String,
    pkg: String,
    attempted: String? = null,
    extra: SharedPreferences.Editor.() -> Unit,
  ) {
    val key = LockActivity.lockKey(mode, pkg)
    // Already on screen for this app: nothing to do.
    if (LockActivity.visibleKey == key) return
    // Apps send several window events as they open; one prompt is enough.
    val now = SystemClock.elapsedRealtime()
    if (key == lastPromptKey && now - lastPromptAt < PROMPT_DEBOUNCE_MS) return
    lastPromptKey = key
    lastPromptAt = now

    val native = LockStore.hasPasscode(this)
    prefs.edit()
      .putLong(LAST_PROMPT, System.currentTimeMillis())
      .putString(LAST_PROMPT_PACKAGE, key)
      // The "pending" notes are only for the app's own passcode screen.
      .also { if (!native) it.extra() }
      .apply()
    try {
      if (native) {
        LockActivity.open(this, mode, pkg, attempted)
      } else {
        startActivity(Intent(this, MainActivity::class.java).apply {
          addFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK or
              Intent.FLAG_ACTIVITY_CLEAR_TOP or
              Intent.FLAG_ACTIVITY_SINGLE_TOP,
          )
        })
      }
    } catch (_: Exception) {
    }
  }

  /** True while LockNest is paused. A timed pause ends here by itself. */
  private fun isPaused(prefs: SharedPreferences): Boolean {
    val until = prefs.getLong(PAUSED_UNTIL, 0L)
    if (until == 0L) return false
    if (until > 0 && System.currentTimeMillis() >= until) {
      prefs.edit().remove(PAUSED_UNTIL).apply()
      return false
    }
    return true
  }

  private fun stayApp(prefs: SharedPreferences): String? {
    if (prefs.getString(ACCESS_MODE, null) != MODE_STAY) return null
    return prefs.getStringSet(ALLOWED_PACKAGES, emptySet()).orEmpty().firstOrNull()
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
      else -> packageName in locked
    }
  }

  /** Windows drawn over the current app: keyboard and the system bars. */
  private fun isOverlay(packageName: String): Boolean {
    if (packageName in SYSTEM_OVERLAYS) return true
    if (ime == null) refreshSystemApps(force = true)
    return ime == packageName
  }

  /** Calls and permission pop-ups must always work. */
  private fun isAlwaysAllowed(packageName: String): Boolean =
    packageName in ALWAYS_ALLOWED || packageName == dialer

  /** The keyboard and phone app, read at most every few seconds. */
  private fun refreshSystemApps(force: Boolean = false) {
    val now = SystemClock.elapsedRealtime()
    if (!force && now - systemReadAt < SYSTEM_REFRESH_MS) return
    systemReadAt = now
    ime = try {
      Settings.Secure.getString(contentResolver, Settings.Secure.DEFAULT_INPUT_METHOD)
        ?.substringBefore('/')
    } catch (_: Exception) {
      null
    }
    dialer = try {
      getSystemService(TelecomManager::class.java)?.defaultDialerPackage
    } catch (_: Exception) {
      null
    }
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
    const val PENDING_STAY_EXIT = "pending_stay_exit"
    const val RETURN_AFTER_ENABLE = "return_after_enable"
    /** When a pause ends (ms), -1 for "until turned back on"; absent when not paused. */
    const val PAUSED_UNTIL = "paused_until"

    /** True while Android has the blocker running (not just switched on). */
    @Volatile
    var running = false
      private set
    private const val RETURN_WINDOW_MS = 10 * 60_000L
    const val MODE_GUEST = "guest"
    const val MODE_STAY = "stay"
    private const val PROMPT_DEBOUNCE_MS = 400L
    private const val SYSTEM_REFRESH_MS = 5_000L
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

    /** System screens an app opens for you (photo and file pickers): allowed in Stay Mode. */
    private val STAY_HELPERS = setOf(
      "com.google.android.documentsui",
      "com.android.documentsui",
      "com.google.android.providers.media.module",
      "com.android.providers.media.module",
      "com.google.android.photopicker",
      "com.android.intentresolver",
    )

    fun prefs(context: Context): SharedPreferences =
      context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
  }
}
