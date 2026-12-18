package com.locknest

import android.animation.ObjectAnimator
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.ColorStateList
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.hardware.biometrics.BiometricManager
import android.hardware.biometrics.BiometricPrompt
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.Space
import android.widget.TextView
import android.window.OnBackInvokedDispatcher

/**
 * LockNest's passcode screen for locked apps and for leaving Stay Mode.
 * It is plain Android (no React Native), so it opens at once even on slow
 * phones, and it never brings the LockNest app itself to the front.
 */
class LockActivity : Activity() {

  private var mode = MODE_APP
  private var target: String? = null
  private var attempted: String? = null
  private var targetLabel = ""
  private val typed = StringBuilder()
  private var pinLength = 0
  private var biometricShowing = false
  private var biometricCancel: CancellationSignal? = null

  private lateinit var icon: ImageView
  private lateinit var title: TextView
  private lateinit var subtitle: TextView
  private lateinit var dots: LinearLayout
  private lateinit var message: TextView
  private lateinit var keypad: LinearLayout
  private lateinit var unlockButton: TextView
  private lateinit var secondary: TextView
  private var bioKey: TextView? = null
  private val handler = Handler(Looper.getMainLooper())
  private val tick = object : Runnable {
    override fun run() {
      refreshLockout()
    }
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    if (!LockStore.hasPasscode(this)) {
      // No passcode copy yet (LockNest not opened since the update): use the app.
      startActivity(Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      finish()
      return
    }
    window.statusBarColor = BG
    window.navigationBarColor = BG
    setContentView(buildLayout())
    if (Build.VERSION.SDK_INT >= 33) {
      onBackInvokedDispatcher.registerOnBackInvokedCallback(
        OnBackInvokedDispatcher.PRIORITY_DEFAULT,
      ) { cancel() }
    }
    readIntent(intent, fresh = true)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    readIntent(intent, fresh = true)
  }

  override fun onResume() {
    super.onResume()
    visibleKey = lockKey(mode, target)
    refreshLockout()
  }

  override fun onPause() {
    super.onPause()
    visibleKey = null
    handler.removeCallbacks(tick)
  }

  override fun onUserLeaveHint() {
    super.onUserLeaveHint()
    // Home pressed on an app's lock: nothing to keep. (In Stay Mode the
    // blocker brings this screen straight back.)
    if (mode == MODE_APP) finishQuietly()
  }

  @Deprecated("Back on Android 12 and older")
  override fun onBackPressed() {
    cancel()
  }

  // ---- state -------------------------------------------------------------

  private fun readIntent(intent: Intent, fresh: Boolean) {
    val newMode = intent.getStringExtra(EXTRA_MODE) ?: MODE_APP
    val newTarget = intent.getStringExtra(EXTRA_PACKAGE)
    val changed = newMode != mode || newTarget != target
    mode = newMode
    target = newTarget
    attempted = intent.getStringExtra(EXTRA_ATTEMPTED)
    if (changed) {
      typed.clear()
      message.text = ""
    }
    pinLength = LockStore.pinLength(this)
    targetLabel = label(target)
    icon.setImageDrawable(appIcon(target))
    if (mode == MODE_STAY) {
      title.text = "Leave Stay Mode"
      subtitle.text = "The phone is staying in $targetLabel. Enter your passcode to leave it."
      secondary.text = "Back to $targetLabel"
    } else {
      title.text = "Unlock $targetLabel"
      subtitle.text = "Enter your passcode"
      secondary.text = "Cancel"
    }
    unlockButton.visibility = if (pinLength in MIN_PIN..MAX_PIN) View.GONE else View.VISIBLE
    val bio = biometricAvailable()
    bioKey?.visibility = if (bio) View.VISIBLE else View.INVISIBLE
    updateDots()
    refreshLockout()
    // Fingerprint straight away for a locked app; in Stay Mode only on request,
    // so "Back to app" stays one tap away.
    if (fresh && changed && bio && mode == MODE_APP) {
      handler.postDelayed({ showBiometric() }, 150)
    }
  }

  private fun onDigit(digit: Char) {
    if (lockedOut()) return
    if (typed.length >= MAX_PIN) return
    typed.append(digit)
    message.text = ""
    updateDots()
    if (pinLength in MIN_PIN..MAX_PIN && typed.length == pinLength) {
      // Let the last dot draw, then check.
      handler.post { submit() }
    }
  }

  private fun onDelete() {
    if (typed.isNotEmpty()) {
      typed.deleteCharAt(typed.length - 1)
      updateDots()
    }
  }

  private fun submit() {
    if (lockedOut()) return
    val pin = typed.toString()
    if (pin.length < MIN_PIN) {
      message.text = "Enter at least $MIN_PIN digits"
      return
    }
    if (LockStore.verify(this, pin)) succeed() else fail()
  }

  private fun fail() {
    val prefs = LockStore.prefs(this)
    val count = prefs.getInt(LockStore.FAILED_COUNT, 0) + 1
    val max = LockStore.maxAttempts(this)
    typed.clear()
    updateDots()
    shake()
    LockStore.addEvent(this, "failed", target) { put("attempt", count) }

    if (count >= max) {
      prefs.edit()
        .putInt(LockStore.FAILED_COUNT, 0)
        .putLong(LockStore.LOCKED_OUT_UNTIL, System.currentTimeMillis() + LOCKOUT_MS)
        .apply()
      val pkg = target
      val app = applicationContext
      IntruderPhoto.capture(app) { path, error ->
        LockStore.addEvent(app, "intruder", pkg) {
          put("attempts", count)
          if (path != null) put("photoPath", path)
          if (error != null) put("error", error)
        }
      }
      refreshLockout()
    } else {
      prefs.edit().putInt(LockStore.FAILED_COUNT, count).apply()
      val left = max - count
      message.text = "Wrong passcode. $left ${if (left == 1) "try" else "tries"} left."
    }
  }

  private fun succeed() {
    biometricCancel?.cancel()
    val prefs = LockStore.prefs(this)
    prefs.edit().putInt(LockStore.FAILED_COUNT, 0).remove(LockStore.LOCKED_OUT_UNTIL).apply()
    typed.clear()
    updateDots()

    if (mode == MODE_STAY) {
      prefs.edit()
        .remove(AppLockAccessibilityService.ACCESS_MODE)
        .remove(AppLockAccessibilityService.ALLOWED_PACKAGES)
        .remove(AppLockAccessibilityService.ACCESS_EXPIRES_AT)
        .remove(AppLockAccessibilityService.PENDING_STAY_EXIT)
        .apply()
      LockStore.addEvent(this, "stay_exit", target)
      // Go where the person was heading when the lock appeared.
      val next = attempted
      if (next == null || !openApp(next, markUnlocked = false)) goHome()
    } else {
      val pkg = target
      if (pkg != null) {
        LockStore.addEvent(this, "unlock", pkg)
        openApp(pkg, markUnlocked = true)
      }
    }
    finishQuietly()
  }

  private fun cancel() {
    biometricCancel?.cancel()
    if (mode == MODE_STAY) {
      val pkg = target
      if (pkg == null || !openApp(pkg, markUnlocked = false)) goHome()
    } else {
      LockStore.prefs(this).edit().remove(AppLockAccessibilityService.PENDING_PACKAGE).apply()
      goHome()
    }
    finishQuietly()
  }

  private fun lockedOut(): Boolean =
    LockStore.prefs(this).getLong(LockStore.LOCKED_OUT_UNTIL, 0) > System.currentTimeMillis()

  private fun refreshLockout() {
    handler.removeCallbacks(tick)
    val until = LockStore.prefs(this).getLong(LockStore.LOCKED_OUT_UNTIL, 0)
    val left = until - System.currentTimeMillis()
    if (left > 0) {
      val seconds = (left + 999) / 1000
      message.text = "Too many wrong tries. A photo was taken. Try again in $seconds s."
      keypad.alpha = 0.35f
      unlockButton.alpha = 0.35f
      handler.postDelayed(tick, 1000)
    } else {
      if (message.text.startsWith("Too many")) message.text = ""
      keypad.alpha = 1f
      unlockButton.alpha = 1f
    }
  }

  // ---- fingerprint / face ------------------------------------------------

  private fun biometricAvailable(): Boolean {
    if (!LockStore.prefs(this).getBoolean(LockStore.BIOMETRIC, false)) return false
    if (Build.VERSION.SDK_INT < 28) return false
    return try {
      when {
        Build.VERSION.SDK_INT >= 30 -> getSystemService(BiometricManager::class.java)
          ?.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK) ==
          BiometricManager.BIOMETRIC_SUCCESS
        Build.VERSION.SDK_INT >= 29 -> legacyCanAuthenticate()
        else -> packageManager.hasSystemFeature(PackageManager.FEATURE_FINGERPRINT)
      }
    } catch (_: Exception) {
      false
    }
  }

  @Suppress("DEPRECATION")
  private fun legacyCanAuthenticate(): Boolean =
    getSystemService(BiometricManager::class.java)?.canAuthenticate() ==
      BiometricManager.BIOMETRIC_SUCCESS

  private fun showBiometric() {
    if (Build.VERSION.SDK_INT < 28 || biometricShowing || lockedOut() || isFinishing) return
    try {
      val cancel = CancellationSignal()
      biometricCancel = cancel
      biometricShowing = true
      val builder = BiometricPrompt.Builder(this)
        .setTitle(if (mode == MODE_STAY) "Leave Stay Mode" else "Unlock $targetLabel")
        .setNegativeButton("Use passcode", mainExecutor) { _, _ -> biometricShowing = false }
      builder.build().authenticate(
        cancel,
        mainExecutor,
        object : BiometricPrompt.AuthenticationCallback() {
          override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult?) {
            biometricShowing = false
            succeed()
          }

          override fun onAuthenticationError(errorCode: Int, errString: CharSequence?) {
            biometricShowing = false
          }
        },
      )
    } catch (_: Exception) {
      biometricShowing = false
    }
  }

  // ---- navigation --------------------------------------------------------

  private fun openApp(pkg: String, markUnlocked: Boolean): Boolean {
    val launch = try {
      packageManager.getLaunchIntentForPackage(pkg)
    } catch (_: Exception) {
      null
    } ?: return false
    if (markUnlocked) {
      LockStore.prefs(this).edit()
        .putString(AppLockAccessibilityService.UNLOCKED_PACKAGE, pkg)
        .remove(AppLockAccessibilityService.PENDING_PACKAGE)
        .apply()
    }
    // Same flags as the home screen: brings the app back as it was.
    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
    return try {
      startActivity(launch)
      true
    } catch (_: Exception) {
      false
    }
  }

  private fun goHome() {
    try {
      startActivity(
        Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
      )
    } catch (_: Exception) {
    }
  }

  private fun finishQuietly() {
    visibleKey = null
    finish()
    @Suppress("DEPRECATION")
    overridePendingTransition(0, 0)
  }

  // ---- views -------------------------------------------------------------

  private fun buildLayout(): View {
    val root = FrameLayout(this).apply { setBackgroundColor(BG) }
    val column = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
      setPadding(dp(24), dp(16), dp(24), dp(16))
    }
    root.addView(column, FrameLayout.LayoutParams(MATCH, MATCH))

    column.addView(Space(this), LinearLayout.LayoutParams(MATCH, 0, 1f))

    icon = ImageView(this).apply { scaleType = ImageView.ScaleType.FIT_CENTER }
    column.addView(icon, LinearLayout.LayoutParams(dp(60), dp(60)))

    title = TextView(this).apply {
      setTextColor(TEXT)
      textSize = 24f
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
    }
    column.addView(title, wrap().apply { topMargin = dp(14) })

    subtitle = TextView(this).apply {
      setTextColor(MUTED)
      textSize = 14f
      gravity = Gravity.CENTER
    }
    column.addView(subtitle, LinearLayout.LayoutParams(MATCH, WRAP).apply { topMargin = dp(6) })

    dots = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER
    }
    column.addView(dots, LinearLayout.LayoutParams(MATCH, dp(24)).apply { topMargin = dp(26) })

    message = TextView(this).apply {
      setTextColor(RED)
      textSize = 13f
      gravity = Gravity.CENTER
      minHeight = dp(36)
    }
    column.addView(message, LinearLayout.LayoutParams(MATCH, WRAP).apply { topMargin = dp(6) })

    keypad = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
    }
    val rows = listOf("123", "456", "789")
    for (row in rows) {
      val line = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
      for (c in row) line.addView(key(c.toString(), 26f) { onDigit(c) })
      keypad.addView(line)
    }
    val last = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
    val bio = key("◉", 22f, filled = false) { showBiometric() }.also {
      it.contentDescription = "Use fingerprint"
      it.setTextColor(PRIMARY)
    }
    bioKey = bio
    last.addView(bio)
    last.addView(key("0", 26f) { onDigit('0') })
    last.addView(key("⌫", 22f, filled = false) { onDelete() }.also {
      it.contentDescription = "Delete"
      it.setOnLongClickListener {
        typed.clear()
        updateDots()
        true
      }
    })
    keypad.addView(last)
    column.addView(keypad, wrap().apply { topMargin = dp(4) })

    unlockButton = TextView(this).apply {
      text = "Unlock"
      setTextColor(BG)
      textSize = 16f
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      background = ripple(rounded(PRIMARY, dp(14).toFloat()))
      setOnClickListener { submit() }
    }
    column.addView(unlockButton, LinearLayout.LayoutParams(MATCH, dp(52)).apply { topMargin = dp(14) })

    secondary = TextView(this).apply {
      setTextColor(PRIMARY)
      textSize = 15f
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      setPadding(dp(16), dp(12), dp(16), dp(12))
      background = ripple(null)
      setOnClickListener { cancel() }
    }
    column.addView(secondary, wrap().apply { topMargin = dp(8) })

    column.addView(Space(this), LinearLayout.LayoutParams(MATCH, 0, 1f))
    return root
  }

  private fun key(text: String, size: Float, filled: Boolean = true, onClick: () -> Unit): TextView =
    TextView(this).apply {
      this.text = text
      setTextColor(TEXT)
      textSize = size
      gravity = Gravity.CENTER
      typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
      val shape = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(if (filled) KEY else 0)
      }
      background = RippleDrawable(ColorStateList.valueOf(RIPPLE), shape, GradientDrawable().apply {
        this.shape = GradientDrawable.OVAL
        setColor(0xFFFFFFFF.toInt())
      })
      isClickable = true
      setOnClickListener {
        it.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY)
        onClick()
      }
      layoutParams = LinearLayout.LayoutParams(dp(70), dp(70)).apply {
        setMargins(dp(14), dp(6), dp(14), dp(6))
      }
    }

  private fun updateDots() {
    val count = if (pinLength in MIN_PIN..MAX_PIN) pinLength else maxOf(6, typed.length)
    dots.removeAllViews()
    for (i in 0 until count) {
      val dot = View(this).apply {
        background = GradientDrawable().apply {
          shape = GradientDrawable.OVAL
          if (i < typed.length) setColor(PRIMARY) else setColor(DOT_EMPTY)
        }
      }
      dots.addView(dot, LinearLayout.LayoutParams(dp(13), dp(13)).apply {
        setMargins(dp(8), 0, dp(8), 0)
      })
    }
  }

  private fun shake() {
    dots.performHapticFeedback(
      if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.REJECT else HapticFeedbackConstants.LONG_PRESS,
    )
    ObjectAnimator.ofFloat(dots, View.TRANSLATION_X, 0f, 22f, -22f, 16f, -16f, 8f, -8f, 0f)
      .setDuration(360)
      .start()
  }

  private fun label(pkg: String?): String {
    if (pkg == null) return "app"
    return try {
      val info = packageManager.getApplicationInfo(pkg, 0)
      packageManager.getApplicationLabel(info).toString()
    } catch (_: Exception) {
      LockStore.prefs(this).getString(LockStore.STAY_APP_NAME, null) ?: "app"
    }
  }

  private fun appIcon(pkg: String?): Drawable? = try {
    if (pkg != null) packageManager.getApplicationIcon(pkg) else applicationInfo.loadIcon(packageManager)
  } catch (_: Exception) {
    applicationInfo.loadIcon(packageManager)
  }

  private fun rounded(color: Int, radius: Float) = GradientDrawable().apply {
    setColor(color)
    cornerRadius = radius
  }

  private fun ripple(content: Drawable?) = RippleDrawable(
    ColorStateList.valueOf(RIPPLE),
    content,
    content ?: rounded(0xFFFFFFFF.toInt(), dp(12).toFloat()),
  )

  private fun dp(value: Int): Int = (value * resources.displayMetrics.density + 0.5f).toInt()

  private fun wrap() = LinearLayout.LayoutParams(WRAP, WRAP)

  companion object {
    const val EXTRA_MODE = "mode"
    const val EXTRA_PACKAGE = "package"
    const val EXTRA_ATTEMPTED = "attempted"
    const val MODE_APP = "app"
    const val MODE_STAY = "stay"
    private const val MIN_PIN = 4
    private const val MAX_PIN = 8
    private const val LOCKOUT_MS = 30_000L

    private const val BG = 0xFF07111D.toInt()
    private const val KEY = 0xFF16273F.toInt()
    private const val TEXT = 0xFFEDF6FF.toInt()
    private const val MUTED = 0xFF8AA4BD.toInt()
    private const val PRIMARY = 0xFF4DA3FF.toInt()
    private const val RED = 0xFFFF5D73.toInt()
    private const val DOT_EMPTY = 0xFF2A3B52.toInt()
    private const val RIPPLE = 0x554DA3FF
    private const val MATCH = ViewGroup.LayoutParams.MATCH_PARENT
    private const val WRAP = ViewGroup.LayoutParams.WRAP_CONTENT

    /** "mode:package" of the lock now on screen, or null. */
    @Volatile
    var visibleKey: String? = null
      private set

    fun lockKey(mode: String, pkg: String?) = "$mode:$pkg"

    fun open(context: Context, mode: String, pkg: String, attempted: String? = null) {
      context.startActivity(
        Intent(context, LockActivity::class.java)
          .putExtra(EXTRA_MODE, mode)
          .putExtra(EXTRA_PACKAGE, pkg)
          .putExtra(EXTRA_ATTEMPTED, attempted)
          .addFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK or
              Intent.FLAG_ACTIVITY_NO_ANIMATION or
              Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS,
          ),
      )
    }
  }
}
