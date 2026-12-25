package ai.exocortex.brain

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * ExocortexNativeBridge (Android 14+ / Google AICore Gemini Nano)
 *
 * Bridges three zero-bloat native capabilities to the Exocortex WebView:
 *   1. Google AICore On-Device Gemini Nano (0 MB inside APK — provided by Android AICore system service)
 *   2. Offline NotificationManager local alerts (On This Day, Open Promises, Habit Drift)
 *   3. App-private SQLite vault path for local FTS5 + float32 memory storage
 */
@CapacitorPlugin(name = "ExocortexNativeBridge")
class ExocortexNativeBridge : Plugin() {

    companion object {
        private const val CHANNEL_ID = "exocortex_cognitive_nudges"
        private const val CHANNEL_NAME = "Exocortex Memory Nudges"
    }

    private fun resolveSqlitePath(): String {
        return context.getDatabasePath("exocortex-brain.sqlite").absolutePath
    }

    /**
     * Checks whether Android AICore / ML Kit GenAI Prompt API is present on the device
     * without hard-failing older Android builds.
     */
    private fun isGeminiNanoAvailable(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            return false
        }
        return try {
            val pm = context.packageManager
            pm.getPackageInfo("com.google.android.aicore", 0) != null
        } catch (_: Exception) {
            false
        }
    }

    @PluginMethod
    fun getCapabilities(call: PluginCall) {
        val nanoAvailable = isGeminiNanoAvailable()
        val result = JSObject()
        result.put("platform", "android")
        result.put("osAiAvailable", nanoAvailable)
        result.put("osAiBackend", if (nanoAvailable) "android_gemini_nano" else "deterministic_composer")
        result.put("osVersion", "Android ${Build.VERSION.RELEASE} (SDK ${Build.VERSION.SDK_INT})")
        result.put("vaultPath", resolveSqlitePath())
        result.put("supportsLocalNotifications", true)
        call.resolve(result)
    }

    @PluginMethod
    fun getVaultPath(call: PluginCall) {
        val result = JSObject()
        result.put("vaultPath", resolveSqlitePath())
        call.resolve(result)
    }

    @PluginMethod
    fun generateConstrainedText(call: PluginCall) {
        val systemPrompt = call.getString("systemPrompt") ?: ""
        val userPrompt = call.getString("userPrompt") ?: ""
        if (userPrompt.isBlank()) {
            call.reject("userPrompt is required")
            return
        }

        if (!isGeminiNanoAvailable()) {
            call.reject("Google AICore / Gemini Nano unavailable on this device; use deterministic composer.")
            return
        }

        val startMs = System.currentTimeMillis()
        try {
            // Reflection bridge to ML Kit GenAI / AICore SDK when compiled into Android Studio project:
            // com.google.mlkit.genai.prompt.Generation.getClient()
            val genClass = Class.forName("com.google.mlkit.genai.prompt.Generation")
            val getClient = genClass.getMethod("getClient")
            val client = getClient.invoke(null)
            val fullPrompt = "$systemPrompt\n\n$userPrompt"
            val generateMethod = client.javaClass.getMethod("generateContent", String::class.java)
            val task = generateMethod.invoke(client, fullPrompt)
            val awaitClass = Class.forName("com.google.android.gms.tasks.Tasks")
            val awaitMethod = awaitClass.getMethod("await", Class.forName("com.google.android.gms.tasks.Task"))
            val response = awaitMethod.invoke(null, task)
            val text = response?.javaClass?.getMethod("getText")?.invoke(response)?.toString() ?: ""

            val result = JSObject()
            result.put("text", text)
            result.put("backend", "android_gemini_nano")
            result.put("latencyMs", System.currentTimeMillis() - startMs)
            call.resolve(result)
        } catch (ex: Exception) {
            call.reject("AICore invocation fell back to deterministic composer: ${ex.message}")
        }
    }

    @PluginMethod
    fun scheduleLocalNotification(call: PluginCall) {
        val id = call.getInt("id") ?: (10000..99999).random()
        val title = call.getString("title") ?: "Exocortex"
        val body = call.getString("body") ?: ""

        ensureNotificationChannel()

        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)
            .build()

        try {
            NotificationManagerCompat.from(context).notify(id, notification)
            val res = JSObject()
            res.put("scheduled", true)
            call.resolve(res)
        } catch (se: SecurityException) {
            val res = JSObject()
            res.put("scheduled", false)
            res.put("reason", "POST_NOTIFICATIONS permission not granted")
            call.resolve(res)
        }
    }

    private fun ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                CHANNEL_NAME,
                NotificationManager.IMPORTANCE_DEFAULT
            ).apply {
                description = "Offline memory echoes, open loop reminders, and habit drift nudges"
            }
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            manager.createNotificationChannel(channel)
        }
    }
}
