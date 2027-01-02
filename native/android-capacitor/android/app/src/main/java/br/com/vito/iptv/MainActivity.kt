package br.com.vito.iptv

import android.os.Bundle
import android.view.KeyEvent
import android.view.MotionEvent
import br.com.vito.iptv.plugins.VitoMedia3Plugin
import com.getcapacitor.BridgeActivity

/**
 * Activity principal do Vito IPTV (Capacitor 8).
 * Registra o plugin VitoMedia3, detecta alternância D-pad vs. ponteiro/toque,
 * suspende timers da WebView enquanto o player nativo fullscreen está em primeiro plano
 * e recupera o foco D-pad para a WebView após o retorno do Media3PlayerActivity.
 */
class MainActivity : BridgeActivity() {

    private var lastInputMode: String? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(VitoMedia3Plugin::class.java)
        super.onCreate(savedInstanceState)
    }

    override fun onPause() {
        super.onPause()
        // Reduz consumo de CPU/RAM da WebView quando Media3PlayerActivity assume o primeiro plano
        bridge?.webView?.pauseTimers()
    }

    override fun onResume() {
        super.onResume()
        bridge?.webView?.let { webView ->
            webView.resumeTimers()
            webView.post { webView.requestFocus() }
        }
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.action == KeyEvent.ACTION_DOWN) {
            val action = when (event.keyCode) {
                KeyEvent.KEYCODE_DPAD_UP -> "up"
                KeyEvent.KEYCODE_DPAD_DOWN -> "down"
                KeyEvent.KEYCODE_DPAD_LEFT -> "left"
                KeyEvent.KEYCODE_DPAD_RIGHT -> "right"
                KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER -> "select"
                KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> "playPause"
                KeyEvent.KEYCODE_CHANNEL_UP -> "channelUp"
                KeyEvent.KEYCODE_CHANNEL_DOWN -> "channelDown"
                else -> null
            }
            if (action != null) {
                notifyInputMode("dpad")
                media3Plugin()?.emitRemoteAction(action)
            }
        }
        return super.dispatchKeyEvent(event)
    }

    override fun dispatchTouchEvent(ev: MotionEvent): Boolean {
        if (ev.action == MotionEvent.ACTION_DOWN) {
            notifyInputMode("touch")
        }
        return super.dispatchTouchEvent(ev)
    }

    override fun dispatchGenericMotionEvent(ev: MotionEvent): Boolean {
        if (ev.action == MotionEvent.ACTION_HOVER_MOVE) {
            notifyInputMode("pointer")
        }
        return super.dispatchGenericMotionEvent(ev)
    }

    private fun notifyInputMode(mode: String) {
        if (mode != lastInputMode) {
            lastInputMode = mode
            media3Plugin()?.emitInputModeChanged(mode)
        }
    }

    private fun media3Plugin(): VitoMedia3Plugin? {
        return bridge?.getPlugin("VitoMedia3")?.instance as? VitoMedia3Plugin
    }
}
