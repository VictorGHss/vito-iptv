package br.com.vito.iptv.player

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.KeyEvent
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.datasource.HttpDataSource
import androidx.media3.datasource.ResolvingDataSource
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.trackselection.DefaultTrackSelector
import androidx.media3.ui.PlayerView
import br.com.vito.iptv.R
import br.com.vito.iptv.device.DeviceCapabilitiesDetector
import br.com.vito.iptv.security.StreamSecurityPolicy
import br.com.vito.iptv.security.UrlValidationResult
import java.io.IOException

/**
 * Activity dedicada de reprodução fullscreen com AndroidX Media3 (ExoPlayer + SurfaceView) — R04.
 * Taxonomia de erros unificada com o player web HLS.js (rede, codecs, autenticação, DRM e indisponibilidade).
 */
@UnstableApi
class Media3PlayerActivity : AppCompatActivity(), ActivePlayerController {

    companion object {
        private const val TAG = "VitoMedia3Player"
        private const val EXTRA_CHANNEL_ID = "extra_channel_id"
        private const val EXTRA_TITLE = "extra_title"
        private const val EXTRA_STREAM_URL = "extra_stream_url"
        private const val EXTRA_IS_LIVE = "extra_is_live"
        private const val EXTRA_LOW_MEMORY = "extra_low_memory"
        private const val EXTRA_SOURCE_TYPE = "extra_source_type"

        fun createIntent(
            context: Context,
            channelId: String,
            title: String,
            streamUrl: String,
            isLive: Boolean,
            lowMemoryProfile: Boolean,
            sourceType: String = "builtin_catalog",
        ): Intent {
            return Intent(context, Media3PlayerActivity::class.java).apply {
                putExtra(EXTRA_CHANNEL_ID, channelId)
                putExtra(EXTRA_TITLE, title)
                putExtra(EXTRA_STREAM_URL, streamUrl)
                putExtra(EXTRA_IS_LIVE, isLive)
                putExtra(EXTRA_LOW_MEMORY, lowMemoryProfile)
                putExtra(EXTRA_SOURCE_TYPE, sourceType)
                addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
            }
        }
    }

    private lateinit var playerView: PlayerView
    private lateinit var topOverlayBar: LinearLayout
    private lateinit var titleText: TextView
    private lateinit var statusBanner: TextView
    private lateinit var btnTracks: Button
    private lateinit var btnMute: Button

    private var exoPlayer: ExoPlayer? = null
    private var trackSelector: DefaultTrackSelector? = null
    private val mainHandler = Handler(Looper.getMainLooper())
    private var pendingReconnect: Runnable? = null

    private var channelId: String = ""
    private var title: String = ""
    private var streamUrl: String = ""
    private var isLive: Boolean = true
    private var forceLowMemory: Boolean = false
    private var sourceType: String = "builtin_catalog"
    private var closeReasonEmitted: Boolean = false
    private var pendingCloseReason: String = "user-back"

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        setContentView(R.layout.activity_media3_player)

        playerView = findViewById(R.id.media3_player_view)
        topOverlayBar = findViewById(R.id.top_overlay_bar)
        titleText = findViewById(R.id.player_title_text)
        statusBanner = findViewById(R.id.status_banner)
        btnTracks = findViewById(R.id.btn_tracks)
        btnMute = findViewById(R.id.btn_mute)

        channelId = intent.getStringExtra(EXTRA_CHANNEL_ID).orEmpty()
        title = intent.getStringExtra(EXTRA_TITLE).orEmpty()
        streamUrl = intent.getStringExtra(EXTRA_STREAM_URL).orEmpty()
        isLive = intent.getBooleanExtra(EXTRA_IS_LIVE, true)
        forceLowMemory = intent.getBooleanExtra(EXTRA_LOW_MEMORY, false)
        sourceType = intent.getStringExtra(EXTRA_SOURCE_TYPE)?.takeIf { it.isNotBlank() } ?: "builtin_catalog"

        titleText.text = title.ifBlank { channelId }

        playerView.setControllerVisibilityListener(
            PlayerView.ControllerVisibilityListener { visibility ->
                topOverlayBar.visibility = visibility
            }
        )

        btnTracks.setOnClickListener { openTrackSelectionDialog() }
        btnMute.setOnClickListener {
            val nextMuted = !PlayerSessionBus.stateMachine.current().isMuted
            applyMute(nextMuted)
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (playerView.isControllerFullyVisible) {
                    playerView.hideController()
                } else {
                    stopPlayback("user-back")
                }
            }
        })

        PlayerSessionBus.attachController(this)
    }

    override fun onStart() {
        super.onStart()
        initializePlayer()
    }

    override fun onStop() {
        super.onStop()
        cancelReconnect()
        releasePlayer()
    }

    override fun onDestroy() {
        cancelReconnect()
        releasePlayer()
        PlayerSessionBus.detachController(this)
        if (!closeReasonEmitted) {
            closeReasonEmitted = true
            PlayerSessionBus.emitClosed(pendingCloseReason, channelId.ifBlank { null })
        }
        super.onDestroy()
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.action == KeyEvent.ACTION_DOWN) {
            when (event.keyCode) {
                KeyEvent.KEYCODE_DPAD_CENTER,
                KeyEvent.KEYCODE_ENTER -> {
                    if (!playerView.isControllerFullyVisible) {
                        playerView.showController()
                        return true
                    }
                }
                KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> {
                    val p = exoPlayer
                    if (p != null) {
                        if (p.isPlaying) pausePlayback() else resumePlayback()
                        return true
                    }
                }
                KeyEvent.KEYCODE_VOLUME_MUTE -> {
                    applyMute(!PlayerSessionBus.stateMachine.current().isMuted)
                    return true
                }
            }
        }
        return super.dispatchKeyEvent(event)
    }

    private fun initializePlayer() {
        if (exoPlayer != null) return

        val initialValidation = PlayerSessionBus.securityPolicy.validateInitialUrl(channelId, streamUrl, sourceType)
        if (initialValidation is UrlValidationResult.Rejected) {
            handleFatalError(initialValidation.code.name, initialValidation.reason)
            return
        }

        val isLowRam = forceLowMemory || DeviceCapabilitiesDetector.isLowRamDevice(this)
        val totalMb = DeviceCapabilitiesDetector.totalMemoryMb(this)
        val bufferConfig = LowRamBufferProfile.resolve(isLowRam, totalMb)
        val loadControl = LowRamBufferProfile.buildLoadControl(bufferConfig)

        val selector = DefaultTrackSelector(this).apply {
            val builder = buildUponParameters()
                .setPreferredAudioLanguage("pt")
            if (bufferConfig.isLowRam) {
                builder.setMaxVideoSize(1920, 1080)
            }
            setParameters(builder)
        }
        trackSelector = selector

        val baseHttpFactory = DefaultHttpDataSource.Factory()
            .setUserAgent("VitoIPTV-Android/0.4")
            .setConnectTimeoutMs(10_000)
            .setReadTimeoutMs(15_000)
            .setAllowCrossProtocolRedirects(false)

        val secureDataSourceFactory = ResolvingDataSource.Factory(
            baseHttpFactory,
            object : ResolvingDataSource.Resolver {
                override fun resolveDataSpec(dataSpec: DataSpec): DataSpec {
                    val target = dataSpec.uri.toString()
                    when (val res = PlayerSessionBus.securityPolicy.validateRedirectOrSubordinateUrl(channelId, target, sourceType)) {
                        is UrlValidationResult.Allowed -> return dataSpec
                        is UrlValidationResult.Rejected -> {
                            Log.w(TAG, "URL bloqueada [${res.code}]: ${StreamSecurityPolicy.sanitizeForLog(target)}")
                            throw IOException("SECURITY_POLICY_BLOCKED:${res.code.name}:${res.reason}")
                        }
                    }
                }
            },
        )

        val mediaSourceFactory = DefaultMediaSourceFactory(this)
            .setDataSourceFactory(secureDataSourceFactory)

        val renderersFactory = DefaultRenderersFactory(this)
            .setExtensionRendererMode(DefaultRenderersFactory.EXTENSION_RENDERER_MODE_OFF)
            .setEnableDecoderFallback(true)

        val audioAttributes = AudioAttributes.Builder()
            .setUsage(C.USAGE_MEDIA)
            .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
            .build()

        val player = ExoPlayer.Builder(this, renderersFactory)
            .setMediaSourceFactory(mediaSourceFactory)
            .setTrackSelector(selector)
            .setLoadControl(loadControl)
            .setAudioAttributes(audioAttributes, true)
            .setHandleAudioBecomingNoisy(true)
            .build()

        val snapshot = PlayerSessionBus.stateMachine.startPreparing(channelId)
        player.volume = if (snapshot.isMuted) 0f else snapshot.volume
        updateMuteButtonLabel(snapshot.isMuted)
        PlayerSessionBus.emitState(snapshot)

        player.addListener(playerListener)
        playerView.player = player
        exoPlayer = player

        val mediaItem = MediaItem.Builder()
            .setMediaId(channelId)
            .setUri(streamUrl)
            .build()

        player.setMediaItem(mediaItem)
        player.prepare()
        player.playWhenReady = true
        Log.i(TAG, "Iniciando reprodução: channel=$channelId source=$sourceType url=${StreamSecurityPolicy.sanitizeForLog(streamUrl)} lowRam=${bufferConfig.isLowRam}")
    }

    private val playerListener = object : Player.Listener {
        override fun onPlaybackStateChanged(playbackState: Int) {
            val p = exoPlayer ?: return
            val mappedState = when (playbackState) {
                Player.STATE_IDLE -> "idle"
                Player.STATE_BUFFERING -> "buffering"
                Player.STATE_READY -> if (p.playWhenReady) "playing" else "paused"
                Player.STATE_ENDED -> "ended"
                else -> "idle"
            }
            val duration = p.duration.takeIf { it != C.TIME_UNSET }
            val snap = PlayerSessionBus.stateMachine.updatePlayback(mappedState, p.currentPosition, duration)
            PlayerSessionBus.emitState(snap)

            if (playbackState == Player.STATE_READY) {
                statusBanner.visibility = View.GONE
            } else if (playbackState == Player.STATE_ENDED && !isLive) {
                stopPlayback("ended")
            }
        }

        override fun onIsPlayingChanged(isPlaying: Boolean) {
            val p = exoPlayer ?: return
            if (p.playbackState == Player.STATE_READY) {
                val mappedState = if (isPlaying) "playing" else "paused"
                val duration = p.duration.takeIf { it != C.TIME_UNSET }
                val snap = PlayerSessionBus.stateMachine.updatePlayback(mappedState, p.currentPosition, duration)
                PlayerSessionBus.emitState(snap)
            }
        }

        override fun onPlayerError(error: PlaybackException) {
            val causeMsg = error.cause?.message.orEmpty()
            if (causeMsg.startsWith("SECURITY_POLICY_BLOCKED:")) {
                val parts = causeMsg.split(":", limit = 3)
                val code = parts.getOrNull(1) ?: "REDIRECT_BLOCKED"
                val msg = parts.getOrNull(2) ?: "Origem bloqueada pela política de segurança."
                handleFatalError(code, msg)
                return
            }

            // Classificação específica para HTTP 401/403 (autenticação) vs 404/410/5xx (indisponibilidade)
            val httpCause = error.cause as? HttpDataSource.InvalidResponseCodeException
            if (httpCause != null) {
                val status = httpCause.responseCode
                if (status == 401 || status == 403) {
                    handleFatalError(
                        "AUTH_REQUIRED",
                        "Acesso negado pelo servidor (HTTP $status). Autenticação ou assinatura necessária.",
                    )
                    return
                }
                if (status == 404 || status == 410 || status >= 500) {
                    handleFatalError(
                        "SOURCE_UNAVAILABLE",
                        "Transmissão indisponível no servidor de origem (HTTP $status).",
                    )
                    return
                }
            }

            // Classificação específica para DRM (Media3 6000..6999)
            if (error.errorCode in 6000..6999) {
                handleFatalError(
                    "DRM_PROTECTED",
                    "Transmissão protegida por DRM. O Vito IPTV não contorna mecanismos de proteção.",
                )
                return
            }

            val isTransientNetwork = error.errorCode in listOf(
                PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED,
                PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT,
                PlaybackException.ERROR_CODE_IO_UNSPECIFIED,
            )

            if (isTransientNetwork) {
                val delayMs = PlayerSessionBus.stateMachine.nextReconnectDelayMs()
                if (delayMs != null) {
                    statusBanner.text = "Reconectando transmissão..."
                    statusBanner.visibility = View.VISIBLE
                    PlayerSessionBus.emitError(
                        "NETWORK_TIMEOUT",
                        "Falha temporária de rede; tentando reconexão automática.",
                        true,
                        channelId,
                    )
                    cancelReconnect()
                    val task = Runnable {
                        exoPlayer?.let { p ->
                            p.prepare()
                            p.playWhenReady = true
                        }
                    }
                    pendingReconnect = task
                    mainHandler.postDelayed(task, delayMs)
                    return
                }
            }

            val (code, message) = when (error.errorCode) {
                PlaybackException.ERROR_CODE_DECODER_INIT_FAILED,
                PlaybackException.ERROR_CODE_DECODING_FAILED,
                PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED ->
                    "CODEC_UNSUPPORTED" to "Codec de áudio ou vídeo incompatível com este aparelho."
                PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT ->
                    "NETWORK_TIMEOUT" to "Tempo limite esgotado ao conectar à transmissão."
                PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED ->
                    "NETWORK_ERROR" to "Falha de conexão de rede ao carregar a transmissão."
                PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS,
                PlaybackException.ERROR_CODE_IO_FILE_NOT_FOUND ->
                    "SOURCE_UNAVAILABLE" to "Transmissão indisponível no servidor de origem."
                else ->
                    "UNKNOWN" to "Falha na reprodução (${error.errorCodeName})."
            }
            handleFatalError(code, message)
        }
    }

    private fun handleFatalError(code: String, message: String) {
        cancelReconnect()
        val snap = PlayerSessionBus.stateMachine.markError()
        PlayerSessionBus.emitState(snap)
        PlayerSessionBus.emitError(code, message, false, channelId)
        statusBanner.text = message
        statusBanner.visibility = View.VISIBLE
        mainHandler.postDelayed({
            if (!isFinishing) {
                stopPlayback("error")
            }
        }, 1800L)
    }

    private fun openTrackSelectionDialog() {
        val p = exoPlayer ?: return
        val selector = trackSelector ?: return
        val options = mutableListOf<Pair<String, () -> Unit>>()

        options.add("Qualidade e faixas automáticas" to {
            selector.setParameters(
                selector.buildUponParameters()
                    .clearOverridesOfType(C.TRACK_TYPE_AUDIO)
                    .clearOverridesOfType(C.TRACK_TYPE_TEXT)
            )
        })

        for (group in p.currentTracks.groups) {
            if (group.type != C.TRACK_TYPE_AUDIO && group.type != C.TRACK_TYPE_TEXT) continue
            val prefix = if (group.type == C.TRACK_TYPE_AUDIO) "Áudio" else "Legenda"
            for (i in 0 until group.length) {
                if (!group.isTrackSupported(i)) continue
                val format = group.getTrackFormat(i)
                val lang = format.language ?: "indefinido"
                val label = format.label ?: lang
                val selectedMark = if (group.isTrackSelected(i)) " (ativo)" else ""
                options.add("$prefix: $label$selectedMark" to {
                    selector.setParameters(
                        selector.buildUponParameters()
                            .setOverrideForType(TrackSelectionOverride(group.mediaTrackGroup, i))
                    )
                })
            }
        }

        val labels = options.map { it.first }.toTypedArray()
        AlertDialog.Builder(this)
            .setTitle("Faixas disponíveis")
            .setItems(labels) { _, which -> options[which].second.invoke() }
            .setNegativeButton("Fechar", null)
            .show()
    }

    private fun cancelReconnect() {
        pendingReconnect?.let { mainHandler.removeCallbacks(it) }
        pendingReconnect = null
    }

    private fun releasePlayer() {
        exoPlayer?.let { p ->
            p.removeListener(playerListener)
            playerView.player = null
            p.release()
        }
        exoPlayer = null
        trackSelector = null
    }

    private fun updateMuteButtonLabel(muted: Boolean) {
        btnMute.text = if (muted) "Ativar som" else "Mudo"
    }

    override fun pausePlayback() {
        runOnUiThread { exoPlayer?.pause() }
    }

    override fun resumePlayback() {
        runOnUiThread { exoPlayer?.play() }
    }

    override fun stopPlayback(reason: String) {
        runOnUiThread {
            pendingCloseReason = reason
            cancelReconnect()
            releasePlayer()
            if (!closeReasonEmitted) {
                closeReasonEmitted = true
                PlayerSessionBus.emitClosed(reason, channelId.ifBlank { null })
            }
            if (!isFinishing) {
                finish()
            }
        }
    }

    override fun applyMute(muted: Boolean) {
        runOnUiThread {
            val snap = PlayerSessionBus.stateMachine.setMuted(muted)
            exoPlayer?.volume = if (muted) 0f else snap.volume
            updateMuteButtonLabel(muted)
            PlayerSessionBus.emitState(snap)
        }
    }

    override fun applyVolume(volume: Float) {
        runOnUiThread {
            val snap = PlayerSessionBus.stateMachine.setVolume(volume)
            exoPlayer?.volume = snap.volume
            updateMuteButtonLabel(snap.isMuted)
            PlayerSessionBus.emitState(snap)
        }
    }
}
