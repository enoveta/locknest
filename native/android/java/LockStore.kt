package com.locknest

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest

/**
 * What the native lock screen needs without starting the React Native app:
 * a copy of the passcode check (salt and hash, never the passcode itself),
 * a few settings, and a list of things that happened (unlocks, wrong
 * passcodes, intruder photos, Stay Mode ended) that the app later saves in
 * its own database and security log.
 */
object LockStore {
  const val PIN_SALT = "pin_salt"
  const val PIN_HASH = "pin_hash"
  const val PIN_LENGTH = "pin_length"
  const val BIOMETRIC = "biometric_enabled"
  const val MAX_ATTEMPTS = "max_failed_attempts"
  const val FAILED_COUNT = "failed_count"
  const val LOCKED_OUT_UNTIL = "locked_out_until"
  const val STAY_APP_NAME = "stay_app_name"
  private const val EVENTS = "native_events"
  private const val SALT_PREFIX = "locknest.pin.v1"
  private const val MAX_EVENTS = 200

  fun prefs(context: Context): SharedPreferences = AppLockAccessibilityService.prefs(context)

  fun hasPasscode(context: Context): Boolean {
    val prefs = prefs(context)
    return prefs.getString(PIN_SALT, null) != null && prefs.getString(PIN_HASH, null) != null
  }

  /** Same check as the app's authService: sha256("locknest.pin.v1:salt:pin"). */
  fun verify(context: Context, pin: String): Boolean {
    val prefs = prefs(context)
    val salt = prefs.getString(PIN_SALT, null) ?: return false
    val hash = prefs.getString(PIN_HASH, null) ?: return false
    return sha256("$SALT_PREFIX:$salt:$pin").equals(hash, ignoreCase = true)
  }

  fun pinLength(context: Context): Int = prefs(context).getInt(PIN_LENGTH, 0)

  fun maxAttempts(context: Context): Int = prefs(context).getInt(MAX_ATTEMPTS, 3).coerceAtLeast(1)

  fun addEvent(context: Context, type: String, packageName: String?, extra: JSONObject.() -> Unit = {}) {
    synchronized(this) {
      val prefs = prefs(context)
      val list = try {
        JSONArray(prefs.getString(EVENTS, "[]"))
      } catch (_: Exception) {
        JSONArray()
      }
      val event = JSONObject()
        .put("type", type)
        .put("at", System.currentTimeMillis())
      if (packageName != null) event.put("packageName", packageName)
      event.extra()
      list.put(event)
      val trimmed = if (list.length() > MAX_EVENTS) {
        JSONArray().also { out ->
          for (i in list.length() - MAX_EVENTS until list.length()) out.put(list.get(i))
        }
      } else list
      prefs.edit().putString(EVENTS, trimmed.toString()).apply()
    }
  }

  /** Returns the events as JSON and clears them. */
  fun takeEvents(context: Context): String {
    synchronized(this) {
      val prefs = prefs(context)
      val value = prefs.getString(EVENTS, "[]") ?: "[]"
      prefs.edit().remove(EVENTS).apply()
      return value
    }
  }

  private fun sha256(text: String): String {
    val bytes = MessageDigest.getInstance("SHA-256").digest(text.toByteArray(Charsets.UTF_8))
    val out = StringBuilder(bytes.size * 2)
    for (b in bytes) {
      val v = b.toInt() and 0xff
      out.append("0123456789abcdef"[v shr 4]).append("0123456789abcdef"[v and 0x0f])
    }
    return out.toString()
  }
}
