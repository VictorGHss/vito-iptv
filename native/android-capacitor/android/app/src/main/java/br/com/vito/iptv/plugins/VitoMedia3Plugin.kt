package br.com.vito.iptv.plugins

import android.os.Build
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import br.com.vito.iptv.device.DeviceCapabilitiesDetector
import br.com.vito.iptv.player.Media3PlayerActivity
import br.com.vito.iptv.player.PlayerSessionBus
import br.com.vito.iptv.player.PlayerSessionListener
import br.com.vito.iptv.player.PlayerSnapshot
import br.com.vito.iptv.security.ApprovedOriginRule
import br.com.vito.iptv.security.UrlValidationResult
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * Ponte nativa Capacitor 8 <-> AndroidX Media3 (`VitoMedia3`) — R08.
 * Suporta catálogo integrado autorizado, playlists particulares HTTPS locais e streams de addons.
 */
@CapacitorPlugin(name = "VitoMedia3")
class VitoMedia3Plugin : Plugin(), PlayerSessionListener {

    override fun load() {
        super.load()
        PlayerSessionBus.setListener(this)
    }

    override fun handleOnDestroy() {
        PlayerSessionBus.setListener(null)
        super.handleOnDestroy()
    }

    @PluginMethod
    fun isSupported(call: PluginCall) {
        val ctx = context
        val ret = JSObject().apply {
            put("supported", true)
            put("isTv", DeviceCapabilitiesDetector.isTelevisionUiMode(ctx) || DeviceCapabilitiesDetector.isManualTvModeEnabled(ctx))
            put("isLowRam", DeviceCapabilitiesDetector.isLowRamDevice(ctx))
            put("androidApiLevel", Build.VERSION.SDK_INT)
        }
        call.resolve(ret)
    }

    @PluginMethod
    fun getDeviceCapabilities(call: PluginCall) {
        call.resolve(DeviceCapabilitiesDetector.collectAsJson(context))
    }

    @PluginMethod
    fun setManualTvMode(call: PluginCall) {
        val enabled = call.getBoolean("enabled") ?: false
        DeviceCapabilitiesDetector.setManualTvMode(context, enabled)
        call.resolve(DeviceCapabilitiesDetector.collectAsJson(context))
    }

    @PluginMethod
    fun setApprovedCatalog(call: PluginCall) {
        val channelsArray = call.getArray("channels")
        if (channelsArray == null) {
            call.reject("Lista 'channels' obrigatória.", "INVALID_CATALOG")
            return
        }

        val rules = mutableListOf<ApprovedOriginRule>()
        for (i in 0 until channelsArray.length()) {
            val obj = channelsArray.optJSONObject(i) ?: continue
            val channelId = obj.optString("channelId", "").trim()
            val originsJson = obj.optJSONArray("allowedOrigins") ?: continue
            val origins = mutableSetOf<String>()
            for (j in 0 until originsJson.length()) {
                val origin = originsJson.optString(j, "").trim()
                if (origin.isNotEmpty()) origins.add(origin)
            }
            val prefixes = mutableSetOf<String>()
            val prefixesJson = obj.optJSONArray("allowedPathPrefixes")
            if (prefixesJson != null) {
                for (j in 0 until prefixesJson.length()) {
                    val p = prefixesJson.optString(j, "").trim()
                    if (p.isNotEmpty()) prefixes.add(p)
                }
            }
            if (channelId.isNotEmpty() && origins.isNotEmpty()) {
                rules.add(ApprovedOriginRule(channelId, origins, prefixes))
            }
        }

        val registered = PlayerSessionBus.securityPolicy.replaceCatalog(rules)
        call.resolve(JSObject().put("count", registered))
    }

    @OptIn(UnstableApi::class)
    @PluginMethod
    fun play(call: PluginCall) {
        val channelId = call.getString("channelId").orEmpty().trim()
        val title = call.getString("title").orEmpty().trim()
        val streamUrl = call.getString("streamUrl").orEmpty().trim()
        val isLive = call.getBoolean("isLive") ?: true
        val lowMemoryProfile = call.getBoolean("lowMemoryProfile") ?: false
        val sourceType = call.getString("sourceType")?.trim().takeUnless { it.isNullOrEmpty() } ?: "builtin_catalog"
        val startPositionMs = (
            call.getLong("startPositionMs")
                ?: call.getDouble("startPositionMs")?.takeIf { it.isFinite() }?.toLong()
                ?: 0L
            ).coerceAtLeast(0L)
        val mimeType = call.getString("mimeType")?.trim()?.takeIf { it.isNotEmpty() }
        val mediaKind = call.getString("mediaKind")?.trim()?.takeIf { it.isNotEmpty() }

        when (val check = PlayerSessionBus.securityPolicy.validateInitialUrl(channelId, streamUrl, sourceType)) {
            is UrlValidationResult.Rejected -> {
                onError(check.code.name, check.reason, false, channelId.ifBlank { null })
                call.reject(check.reason, check.code.name)
                return
            }
            is UrlValidationResult.Allowed -> {
                PlayerSessionBus.controller()?.stopPlayback("replaced")

                val intent = Media3PlayerActivity.createIntent(
                    context = context,
                    channelId = channelId,
                    title = title.ifBlank { channelId },
                    streamUrl = check.normalizedUrl,
                    isLive = isLive,
                    lowMemoryProfile = lowMemoryProfile,
                    sourceType = sourceType,
                    startPositionMs = startPositionMs,
                    mimeType = mimeType,
                    mediaKind = mediaKind,
                )
                activity?.runOnUiThread {
                    activity.startActivity(intent)
                }
                call.resolve()
            }
        }
    }

    @PluginMethod
    fun pause(call: PluginCall) {
        PlayerSessionBus.controller()?.pausePlayback()
        call.resolve()
    }

    @PluginMethod
    fun resume(call: PluginCall) {
        PlayerSessionBus.controller()?.resumePlayback()
        call.resolve()
    }

    @PluginMethod
    fun stop(call: PluginCall) {
        val ctrl = PlayerSessionBus.controller()
        if (ctrl != null) {
            ctrl.stopPlayback("stopped")
        } else {
            val prevChannel = PlayerSessionBus.stateMachine.current().channelId
            PlayerSessionBus.emitClosed("stopped", prevChannel)
        }
        call.resolve()
    }

    @PluginMethod
    fun seek(call: PluginCall) {
        val rawPositionMs = call.getLong("positionMs")
            ?: call.getDouble("positionMs")?.takeIf { it.isFinite() }?.toLong()
        if (rawPositionMs == null) {
            call.reject("Parâmetro 'positionMs' obrigatório e numérico.", "INVALID_POSITION")
            return
        }
        val positionMs = rawPositionMs.coerceAtLeast(0L)
        val ctrl = PlayerSessionBus.controller()
        if (ctrl != null) {
            ctrl.seekTo(positionMs)
        } else {
            val current = PlayerSessionBus.stateMachine.current()
            val snap = PlayerSessionBus.stateMachine.updatePlayback(
                current.state,
                positionMs,
                current.durationMs,
            )
            onStateChanged(snap)
        }
        call.resolve()
    }

    @PluginMethod
    fun setMuted(call: PluginCall) {
        val muted = call.getBoolean("muted") ?: false
        val ctrl = PlayerSessionBus.controller()
        if (ctrl != null) {
            ctrl.applyMute(muted)
        } else {
            val snap = PlayerSessionBus.stateMachine.setMuted(muted)
            onStateChanged(snap)
        }
        call.resolve()
    }

    @PluginMethod
    fun setVolume(call: PluginCall) {
        val volume = (call.getDouble("volume") ?: 1.0).toFloat()
        val ctrl = PlayerSessionBus.controller()
        if (ctrl != null) {
            ctrl.applyVolume(volume)
        } else {
            val snap = PlayerSessionBus.stateMachine.setVolume(volume)
            onStateChanged(snap)
        }
        call.resolve()
    }

    @PluginMethod
    fun getState(call: PluginCall) {
        call.resolve(snapshotToJs(PlayerSessionBus.stateMachine.current()))
    }

    fun emitRemoteAction(action: String) {
        notifyListeners("remoteAction", JSObject().put("action", action))
    }

    fun emitInputModeChanged(mode: String) {
        notifyListeners("inputModeChanged", JSObject().put("mode", mode))
    }

    override fun onStateChanged(snapshot: PlayerSnapshot) {
        notifyListeners("stateChanged", snapshotToJs(snapshot))
    }

    override fun onError(code: String, message: String, recoverable: Boolean, channelId: String?) {
        val payload = JSObject().apply {
            put("code", code)
            put("message", message)
            put("recoverable", recoverable)
            put("channelId", channelId)
        }
        notifyListeners("error", payload)
    }

    override fun onClosed(reason: String, channelId: String?) {
        val payload = JSObject().apply {
            put("reason", reason)
            put("channelId", channelId)
        }
        notifyListeners("closed", payload)
    }

    override fun onRemoteAction(action: String) {
        emitRemoteAction(action)
    }

    private fun snapshotToJs(s: PlayerSnapshot): JSObject {
        return JSObject().apply {
            put("state", s.state)
            put("channelId", s.channelId)
            put("positionMs", s.positionMs)
            if (s.durationMs != null) put("durationMs", s.durationMs) else put("durationMs", JSObject.NULL)
            put("isMuted", s.isMuted)
            put("volume", s.volume.toDouble())
        }
    }
}
