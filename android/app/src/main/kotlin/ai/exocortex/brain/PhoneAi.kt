package ai.exocortex.brain

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.mlkit.genai.common.FeatureStatus
import com.google.mlkit.genai.common.GenAiException
import com.google.mlkit.genai.prompt.Generation
import com.google.mlkit.genai.prompt.TextPart
import com.google.mlkit.genai.prompt.generateContentRequest
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.launch

/** Lets Ask read memories with Gemini Nano, the model that comes with some phones. Nothing leaves the device. */
@CapacitorPlugin(name = "PhoneAi")
class PhoneAi : Plugin() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val model by lazy { Generation.getClient() }
    private var fetching = false

    @PluginMethod
    fun state(call: PluginCall) {
        scope.launch {
            val state = try {
                when (model.checkStatus()) {
                    FeatureStatus.AVAILABLE -> "ready"
                    FeatureStatus.DOWNLOADING -> "preparing"
                    FeatureStatus.DOWNLOADABLE -> "preparing".also { fetch() }
                    else -> "missing"
                }
            } catch (_: GenAiException) {
                "missing"
            }
            call.resolve(JSObject().put("state", state))
        }
    }

    /** Android fetches its own shared copy of the model; it is not part of this app. */
    private fun fetch() {
        if (fetching) return
        fetching = true
        scope.launch {
            model.download().catch { }.collect { }
            fetching = false
        }
    }

    @PluginMethod
    fun read(call: PluginCall) {
        val system = call.getString("system")
        val user = call.getString("user")
        if (system == null || user == null) return call.reject("A question is needed.")
        scope.launch {
            try {
                val request = generateContentRequest(TextPart("$system\n\n$user")) { temperature = 0f }
                val reply = model.generateContent(request).candidates.first().text
                call.resolve(JSObject().put("reply", reply))
            } catch (error: GenAiException) {
                val code = if (error.errorCode == GenAiException.ErrorCode.REQUEST_TOO_LARGE) "TOO_LONG" else null
                call.reject("The phone's AI did not answer: ${error.message}", code)
            } catch (error: NoSuchElementException) {
                call.reject("The phone's AI sent nothing back.", error)
            }
        }
    }

    override fun handleOnDestroy() {
        scope.cancel()
        super.handleOnDestroy()
    }
}
