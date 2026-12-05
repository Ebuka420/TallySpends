package expo.modules.tallysmsreader

import android.content.Context
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject

class TallySmsReaderModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("TallySmsReader")
    Constants("apiVersion" to 2)

    AsyncFunction("configure") { enabled: Boolean, consentAccepted: Boolean, senders: List<String>, owner: String ->
      synchronized(TallySmsQueue) {
      val context = requireNotNull(appContext.reactContext)
      val normalized = senders.map { it.trim() }.filter { it.isNotEmpty() }.distinctBy { it.lowercase() }.take(30)
      val prefs = context.getSharedPreferences(TallySmsReceiver.PREFS, Context.MODE_PRIVATE)
      val ownerChanged = prefs.getString("owner", "") != owner
      check(prefs.edit().putString("owner", owner).putBoolean("enabled", enabled && consentAccepted && owner.isNotBlank() && normalized.isNotEmpty())
        .putBoolean("consent", consentAccepted).putString("senders", JSONArray(normalized).toString()).commit()) { "Could not save SMS consent" }
      if (ownerChanged || !consentAccepted || !enabled) TallySmsQueue.clear(context)
      }
    }

    AsyncFunction("readPending") { owner: String ->
      synchronized(TallySmsQueue) {
      val context = requireNotNull(appContext.reactContext)
      val prefs = context.getSharedPreferences(TallySmsReceiver.PREFS, Context.MODE_PRIVATE)
      if (owner.isBlank() || prefs.getString("owner", "") != owner || !prefs.getBoolean("enabled", false) || !prefs.getBoolean("consent", false)) emptyList<Map<String, String>>() else {
        val queue = TallySmsQueue.read(context)
        val now = System.currentTimeMillis()
        val output = mutableListOf<Map<String, String>>()
        val retained = JSONArray()
        var expired = 0
        for (index in 0 until queue.length()) {
          val encrypted = queue.getString(index)
          val decrypted = runCatching { JSONObject(TallySmsCrypto.decrypt(encrypted)) }.getOrNull()
          if (decrypted == null) { expired++; continue }
          if (decrypted.optString("owner") != owner || now - decrypted.optLong("queuedAt", 0) > MAX_AGE_MS) { expired++; continue }
          retained.put(encrypted)
          output.add(mapOf("id" to decrypted.optString("id"), "sender" to decrypted.optString("sender"),
            "body" to decrypted.optString("body"), "receivedAt" to decrypted.optString("receivedAt")))
        }
        if (expired > 0) {
          TallySmsQueue.write(context, retained)
          prefs.edit().putInt("dropped", prefs.getInt("dropped", 0) + expired).apply()
        }
        output
      }
      }
    }

    AsyncFunction("acknowledge") { ids: List<String>, owner: String ->
      synchronized(TallySmsQueue) {
      val context = requireNotNull(appContext.reactContext)
      val prefs = context.getSharedPreferences(TallySmsReceiver.PREFS, Context.MODE_PRIVATE)
      check(owner.isNotBlank() && prefs.getString("owner", "") == owner) { "SMS account changed" }
      val ack = ids.toSet()
      val current = TallySmsQueue.read(context)
      val next = JSONArray()
      val now = System.currentTimeMillis()
      for (index in 0 until current.length()) {
        val encrypted = current.optString(index)
        val decoded = runCatching { JSONObject(TallySmsCrypto.decrypt(encrypted)) }.getOrNull() ?: continue
        if (decoded.optString("id") !in ack && now - decoded.optLong("queuedAt", now) <= MAX_AGE_MS) next.put(encrypted)
      }
      TallySmsQueue.write(context, next)
      }
    }

    AsyncFunction("clearPending") {
      synchronized(TallySmsQueue) { TallySmsQueue.clear(requireNotNull(appContext.reactContext)) }
    }

    AsyncFunction("clearOwner") { owner: String ->
      synchronized(TallySmsQueue) {
        val context = requireNotNull(appContext.reactContext)
        val prefs = context.getSharedPreferences(TallySmsReceiver.PREFS, Context.MODE_PRIVATE)
        if (owner.isBlank() || prefs.getString("owner", "") != owner) {
          false
        } else {
          TallySmsQueue.clear(context)
          check(prefs.edit().remove("owner").remove("enabled").remove("consent").remove("senders").commit()) {
            "Could not clear SMS account settings"
          }
          true
        }
      }
    }

    AsyncFunction("pendingCount") {
      synchronized(TallySmsQueue) {
      val context = requireNotNull(appContext.reactContext)
      val prefs = context.getSharedPreferences(TallySmsReceiver.PREFS, Context.MODE_PRIVATE)
      if (!prefs.getBoolean("enabled", false) || !prefs.getBoolean("consent", false)) 0
      else TallySmsQueue.read(context).length()
      }
    }

    AsyncFunction("queueStatus") {
      synchronized(TallySmsQueue) {
      val context = requireNotNull(appContext.reactContext)
      val prefs = context.getSharedPreferences(TallySmsReceiver.PREFS, Context.MODE_PRIVATE)
      mapOf("pending" to TallySmsQueue.read(context).length(), "notQueued" to prefs.getInt("dropped", 0))
      }
    }
  }

  companion object { private const val MAX_AGE_MS = 7L * 24 * 60 * 60 * 1000 }
}
