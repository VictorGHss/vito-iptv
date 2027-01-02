package br.com.vito.iptv.player

import br.com.vito.iptv.BuildConfig
import br.com.vito.iptv.security.StreamSecurityPolicy
import java.lang.ref.WeakReference

interface PlayerSessionListener {
    fun onStateChanged(snapshot: PlayerSnapshot)
    fun onError(code: String, message: String, recoverable: Boolean, channelId: String?)
    fun onClosed(reason: String, channelId: String?)
    fun onRemoteAction(action: String)
}

interface ActivePlayerController {
    fun pausePlayback()
    fun resumePlayback()
    fun stopPlayback(reason: String)
    fun seekTo(positionMs: Long)
    fun applyMute(muted: Boolean)
    fun applyVolume(volume: Float)
}

/**
 * Barramento único em memória entre VitoMedia3Plugin e Media3PlayerActivity.
 * Garante instância única de player e evita listeners duplicados ou vazamento de Activity.
 */
object PlayerSessionBus {
    val securityPolicy = StreamSecurityPolicy(allowDebugLoopback = BuildConfig.DEBUG)
    val stateMachine = PlayerStateMachine(maxReconnectAttempts = 3)

    @Volatile
    private var listener: PlayerSessionListener? = null

    @Volatile
    private var controllerRef: WeakReference<ActivePlayerController>? = null

    fun setListener(newListener: PlayerSessionListener?) {
        listener = newListener
    }

    fun attachController(controller: ActivePlayerController) {
        val previous = controllerRef?.get()
        if (previous != null && previous !== controller) {
            previous.stopPlayback("replaced")
        }
        controllerRef = WeakReference(controller)
    }

    fun detachController(controller: ActivePlayerController) {
        if (controllerRef?.get() === controller) {
            controllerRef = null
        }
    }

    fun controller(): ActivePlayerController? = controllerRef?.get()

    fun emitState(snapshot: PlayerSnapshot) {
        listener?.onStateChanged(snapshot)
    }

    fun emitError(code: String, message: String, recoverable: Boolean, channelId: String?) {
        listener?.onError(code, message, recoverable, channelId)
    }

    fun emitClosed(reason: String, channelId: String?) {
        stateMachine.resetToIdle()
        listener?.onClosed(reason, channelId)
    }

    fun emitRemoteAction(action: String) {
        listener?.onRemoteAction(action)
    }
}
