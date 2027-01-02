package br.com.vito.iptv.player

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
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
import androidx.media3.common.MimeTypes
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
import java.net.URI
import java.util.Locale
import org.json.JSONArray

/**
 * Activity dedicada de reprodução fullscreen com AndroidX Media3 (ExoPlayer + SurfaceView) — R08/R09.
 * Taxonomia de erros unificada com o player web, suporte a legendas validadas por política HTTPS/anti-SSRF,
 * política de codecs por RAM, retomada VOD, telemetria periódica de posição e controles D-pad para TV Boxes.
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
        private const val EXTRA_START_POSITION_MS = "extra_start_position_ms"
        private const val EXTRA_MIME_TYPE = "extra_mime_type"
        private const val EXTRA_MEDIA_KIND = "extra_media_kind"
        const val EXTRA_SUBTITLE_URLS = "extra_subtitle_urls"

        private const val POSITION_UPDATE_INTERVAL_MS = 3_000L
        private const val DPAD_SEEK_STEP_MS = 10_000L
        private const val TRANSIENT_BANNER_DURATION_MS = 1_500L
        private const val ERROR_AUTO_CLOSE_DELAY_MS = 1_800L

        fun createIntent(
            context: Context,
            channelId: String,
            title: String,
            streamUrl: String,
            isLive: Boolean,
            lowMemoryProfile: Boolean,
            sourceType: String = "builtin_catalog",
            startPositionMs: Long = 0L,
            mimeType: String? = null,
            mediaKind: String? = null,
            subtitleUrlsJson: String? = null,
        ): Intent {
            return Intent(context, Media3PlayerActivity::class.java).apply {
                putExtra(EXTRA_CHANNEL_ID, channelId)
                putExtra(EXTRA_TITLE, title)
                putExtra(EXTRA_STREAM_URL, streamUrl)
                putExtra(EXTRA_IS_LIVE, isLive)
                putExtra(EXTRA_LOW_MEMORY, lowMemoryProfile)
                putExtra(EXTRA_SOURCE_TYPE, sourceType)
                putExtra(EXTRA_START_POSITION_MS, startPositionMs.coerceAtLeast(0L))
                if (!mimeType.isNullOrBlank()) putExtra(EXTRA_MIME_TYPE, mimeType)
                if (!mediaKind.isNullOrBlank()) putExtra(EXTRA_MEDIA_KIND, mediaKind)
                if (!subtitleUrlsJson.isNullOrBlank()) putExtra(EXTRA_SUBTITLE_URLS, subtitleUrlsJson)
                addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
            }
        }

        internal fun resolveMimeType(streamUrl: String, explicitMimeType: String?): String? {
            when (explicitMimeType?.trim()?.lowercase(Locale.US)) {
                "application/x-mpegurl", "application/vnd.apple.mpegurl" -> return MimeTypes.APPLICATION_M3U8
                "video/mp4", "application/mp4" -> return MimeTypes.VIDEO_MP4
                "video/webm" -> return MimeTypes.VIDEO_WEBM
                "video/mp2t" -> return MimeTypes.VIDEO_MP2T
            }

            val path = try {
                URI(streamUrl.trim()).rawPath?.lowercase(Locale.US)
            } catch (_: Exception) {
                streamUrl.substringBefore('?').substringBefore('#').lowercase(Locale.US)
            }.orEmpty()

            return when {
                path.endsWith(".m3u8") -> MimeTypes.APPLICATION_M3U8
                path.endsWith(".mp4") || path.endsWith(".m4v") -> MimeTypes.VIDEO_MP4
                path.endsWith(".webm") -> MimeTypes.VIDEO_WEBM
                path.endsWith(".ts") -> MimeTypes.VIDEO_MP2T
                else -> null
            }
        }

        internal fun resolveSubtitleMimeType(subtitleUrl: String): String {
            val path = try {
                URI(subtitleUrl.trim()).rawPath?.lowercase(Locale.US)
            } catch (_: Exception) {
                subtitleUrl.substringBefore('?').substringBefore('#').lowercase(Locale.US)
            }.orEmpty()

            return when {
                path.endsWith(".srt") -> MimeTypes.APPLICATION_SUBRIP
                path.endsWith(".ttml") || path.endsWith(".xml") || path.endsWith(".dfxp") -> MimeTypes.APPLICATION_TTML
                path.endsWith(".ssa") || path.endsWith(".ass") -> MimeTypes.TEXT_SSA
                else -> MimeTypes.TEXT_VTT
            }
        }

        internal fun buildSubtitleConfigurations(
            rawJson: String?,
            channelId: String,
            sourceType: String,
            securityPolicy: StreamSecurityPolicy,
        ): List<MediaItem.SubtitleConfiguration> {
            if (rawJson.isNullOrBlank()) return emptyList()
            val array = try {
                JSONArray(rawJson)
            } catch (_: Exception) {
                Log.w(TAG, "Lista de legendas inválida (JSON malformado) ignorada para canal=$channelId")
                return emptyList()
            }

            val configs = mutableListOf<MediaItem.SubtitleConfiguration>()
            for (i in 0 until array.length()) {
                val obj = array.optJSONObject(i) ?: continue
                val url = obj.optString("url", "").trim()
                if (url.isEmpty()) continue
                when (val check = securityPolicy.validateRedirectOrSubordinateUrl(channelId, url, sourceType)) {
                    is UrlValidationResult.Rejected -> {
                        Log.w(
                            TAG,
                            "Legenda bloqueada [${check.code}]: ${StreamSecurityPolicy.sanitizeForLog(url)}",
                        )
                    }
                    is UrlValidationResult.Allowed -> {
                        val builder = MediaItem.SubtitleConfiguration.Builder(Uri.parse(check.normalizedUrl))
                            .setMimeType(resolveSubtitleMimeType(check.normalizedUrl))
                        val id = obj.optString("id", "").trim()
                        if (id.isNotEmpty()) builder.setId(id)
                        val lang = obj.optString("lang", "").trim()
                        if (lang.isNotEmpty()) builder.setLanguage(lang)
                        val label = obj.optString("label", "").trim()
                        if (label.isNotEmpty()) builder.setLabel(label)
                        configs.add(builder.build())
                    }
                }
            }
            return configs
        }

        private fun findHttpCause(error: Throwable): HttpDataSource.InvalidResponseCodeException? {
            var current: Throwable? = error
            var depth = 0
            while (current != null && depth < 5) {
                if (current is HttpDataSource.InvalidResponseCodeException) {
                    return current
                }
                current = current.cause
                depth += 1
            }
            return null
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
    private var pendingBannerHide: Runnable? = null
    private var pendingErrorClose: Runnable? = null

    private var channelId: String = ""
    private var title: String = ""
    private var streamUrl: String = ""
    private var isLive: Boolean = true
    private var forceLowMemory: Boolean = false
    private var sourceType: String = "builtin_catalog"
    private var startPositionMs: Long = 0L
    private var mimeTypeHint: String? = null
    private var mediaKind: String? = null
    private var subtitleUrlsJson: String? = null
    private var pendingInitialSeekApplied: Boolean = false
    private var fatalErrorActive: Boolean = false
    private var closeReasonEmitted: Boolean = false
    private var pendingCloseReason: String = "user-back"

    private val positionUpdateRunnable = object : Runnable {
        override fun run() {
            val p = exoPlayer ?: return
            if (p.isPlaying) {
                emitCurrentPlaybackSnapshot("playing", p)
                mainHandler.postDelayed(this, POSITION_UPDATE_INTERVAL_MS)
            }
        }
    }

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
        startPositionMs = intent.getLongExtra(EXTRA_START_POSITION_MS, 0L).coerceAtLeast(0L)
        mimeTypeHint = intent.getStringExtra(EXTRA_MIME_TYPE)?.takeIf { it.isNotBlank() }
        mediaKind = intent.getStringExtra(EXTRA_MEDIA_KIND)?.takeIf { it.isNotBlank() }
        subtitleUrlsJson = intent.getStringExtra(EXTRA_SUBTITLE_URLS)?.takeIf { it.isNotBlank() }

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
        cancelPendingRunnables()
        releasePlayer()
    }

    override fun onDestroy() {
        cancelPendingRunnables()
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
                KeyEvent.KEYCODE_DPAD_LEFT -> {
                    if (!isLive && !playerView.isControllerFullyVisible) {
                        seekRelative(-DPAD_SEEK_STEP_MS)
                        return true
                    }
                }
                KeyEvent.KEYCODE_DPAD_RIGHT -> {
                    if (!isLive && !playerView.isControllerFullyVisible) {
                        seekRelative(DPAD_SEEK_STEP_MS)
                        return true
                    }
                }
                KeyEvent.KEYCODE_DPAD_CENTER,
                KeyEvent.KEYCODE_ENTER -> {
                    if (!playerView.isControllerFullyVisible) {
                        if (event.repeatCount == 0) {
                            togglePlayPauseWithFeedback()
                        }
                        return true
                    }
                }
                KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> {
                    if (event.repeatCount == 0) {
                        togglePlayPauseWithFeedback()
                        return true
                    }
                }
                KeyEvent.KEYCODE_CHANNEL_UP -> {
                    if (event.repeatCount == 0) {
                        PlayerSessionBus.emitRemoteAction("channelUp")
                        return true
                    }
                }
                KeyEvent.KEYCODE_CHANNEL_DOWN -> {
                    if (event.repeatCount == 0) {
                        PlayerSessionBus.emitRemoteAction("channelDown")
                        return true
                    }
                }
                KeyEvent.KEYCODE_VOLUME_MUTE -> {
                    if (event.repeatCount == 0) {
                        applyMute(!PlayerSessionBus.stateMachine.current().isMuted)
                        return true
                    }
                }
            }
        }
        return super.dispatchKeyEvent(event)
    }

    private fun initializePlayer() {
        if (exoPlayer != null) return
        fatalErrorActive = false

        val initialValidation = PlayerSessionBus.securityPolicy.validateInitialUrl(channelId, streamUrl, sourceType)
        if (initialValidation is UrlValidationResult.Rejected) {
            handleFatalError(initialValidation.code.name, initialValidation.reason)
            return
        }

        // Usa a flag bruta do sistema para preservar a diferenciação 1 GB (<= 1536 MB) vs 2 GB (1537..2048 MB)
        val systemLowRamFlag = forceLowMemory || DeviceCapabilitiesDetector.isLowRamSystemFlag(this)
        val totalMb = DeviceCapabilitiesDetector.totalMemoryMb(this)
        val bufferConfig = LowRamBufferProfile.resolve(systemLowRamFlag, totalMb)
        val loadControl = LowRamBufferProfile.buildLoadControl(bufferConfig)
        val hardwareFlags = DeviceCapabilitiesDetector.detectHardwareDecoderFlags()
        val codecDecision = CodecSelectionPolicy.resolve(
            profile = bufferConfig,
            apiLevel = Build.VERSION.SDK_INT,
            avcHardware = hardwareFlags.avcH264,
            hevcHardware = hardwareFlags.hevcH265,
            vp9Hardware = hardwareFlags.vp9,
            av1Hardware = hardwareFlags.av1,
        )

        val selector = DefaultTrackSelector(this).apply {
            setParameters(buildUponParameters().setPreferredAudioLanguage("pt"))
        }
        CodecSelectionPolicy.applyToTrackSelector(selector, codecDecision)
        trackSelector = selector

        val baseHttpFactory = DefaultHttpDataSource.Factory()
            .setUserAgent("VitoIPTV-Android/0.8")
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
            .setEnableDecoderFallback(codecDecision.enableDecoderFallback)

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

        val resolvedMimeType = resolveMimeType(streamUrl, mimeTypeHint)
        val mediaItemBuilder = MediaItem.Builder()
            .setMediaId(channelId)
            .setUri(streamUrl)
        if (resolvedMimeType != null) {
            mediaItemBuilder.setMimeType(resolvedMimeType)
        }
        val subtitleConfigs = buildSubtitleConfigurations(
            rawJson = subtitleUrlsJson,
            channelId = channelId,
            sourceType = sourceType,
            securityPolicy = PlayerSessionBus.securityPolicy,
        )
        if (subtitleConfigs.isNotEmpty()) {
            mediaItemBuilder.setSubtitleConfigurations(subtitleConfigs)
        }
        val mediaItem = mediaItemBuilder.build()

        player.setMediaItem(mediaItem)
        player.prepare()
        if (!isLive && startPositionMs > 0L && !pendingInitialSeekApplied) {
            pendingInitialSeekApplied = true
            player.seekTo(startPositionMs)
        }
        player.playWhenReady = true
        Log.i(
            TAG,
            "Iniciando reprodução: channel=$channelId kind=${mediaKind ?: if (isLive) "live" else "vod"} " +
                "source=$sourceType mime=${resolvedMimeType ?: "auto"} subs=${subtitleConfigs.size} lowRam=${bufferConfig.isLowRam} " +
                "maxRes=${codecDecision.maxVideoWidth}x${codecDecision.maxVideoHeight} " +
                "codecs=${codecDecision.preferredVideoMimeTypes.joinToString(",")} " +
                "tunneling=${codecDecision.tunnelingEnabled} url=${StreamSecurityPolicy.sanitizeForLog(streamUrl)}",
        )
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
            emitCurrentPlaybackSnapshot(mappedState, p)

            if (playbackState == Player.STATE_READY) {
                if (!fatalErrorActive && pendingBannerHide == null) {
                    statusBanner.visibility = View.GONE
                }
                if (p.isPlaying) {
                    startPositionUpdates()
                } else {
                    stopPositionUpdates()
                }
            } else {
                stopPositionUpdates()
                if (playbackState == Player.STATE_ENDED && !isLive) {
                    stopPlayback("ended")
                }
            }
        }

        override fun onIsPlayingChanged(isPlaying: Boolean) {
            val p = exoPlayer ?: return
            if (p.playbackState == Player.STATE_READY) {
                val mappedState = if (isPlaying) "playing" else "paused"
                emitCurrentPlaybackSnapshot(mappedState, p)
            }
            if (isPlaying) {
                startPositionUpdates()
            } else {
                stopPositionUpdates()
            }
        }

        override fun onPlayerError(error: PlaybackException) {
            stopPositionUpdates()
            val causeMsg = error.cause?.message.orEmpty()
            if (causeMsg.startsWith("SECURITY_POLICY_BLOCKED:")) {
                val parts = causeMsg.split(":", limit = 3)
                val code = parts.getOrNull(1) ?: "REDIRECT_BLOCKED"
                val msg = parts.getOrNull(2) ?: "Origem bloqueada pela política de segurança."
                handleFatalError(code, msg)
                return
            }

            // Classificação unificada R09 via PlaybackErrorClassifier (401, 403 genérico/geo/auth, 451, 404/410/5xx)
            val httpCause = findHttpCause(error)
            if (httpCause != null) {
                val bodySnippet = try {
                    httpCause.responseBody
                        .takeIf { it.isNotEmpty() }
                        ?.let { bytes -> String(bytes, 0, minOf(bytes.size, 2048), Charsets.UTF_8) }
                } catch (_: Throwable) {
                    null
                }
                val classified = PlaybackErrorClassifier.classifyHttpError(
                    statusCode = httpCause.responseCode,
                    headers = httpCause.headerFields,
                    responseBodySnippet = bodySnippet,
                    detailMessage = httpCause.responseMessage ?: httpCause.message,
                )
                if (classified.rawReason != null) {
                    Log.w(
                        TAG,
                        "Erro HTTP classificado [${classified.code}] status=${classified.httpStatus}: ${classified.rawReason}",
                    )
                }
                handleFatalError(classified.code, classified.message, classified.recoverable)
                return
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
                    cancelBannerHide()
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
                PlaybackException.ERROR_CODE_PARSING_CONTAINER_MALFORMED,
                PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED,
                PlaybackException.ERROR_CODE_PARSING_MANIFEST_MALFORMED,
                PlaybackException.ERROR_CODE_PARSING_MANIFEST_UNSUPPORTED ->
                    "FORMAT_UNSUPPORTED" to "Formato ou manifesto da transmissão incompatível com este aparelho."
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
            handleFatalError(
                code = code,
                message = message,
                recoverable = code == "NETWORK_TIMEOUT" || code == "NETWORK_ERROR" || code == "SOURCE_UNAVAILABLE",
            )
        }
    }

    private fun handleFatalError(code: String, message: String, recoverable: Boolean = false) {
        fatalErrorActive = true
        cancelReconnect()
        stopPositionUpdates()
        cancelBannerHide()
        cancelErrorClose()
        val snap = PlayerSessionBus.stateMachine.markError()
        PlayerSessionBus.emitState(snap)
        PlayerSessionBus.emitError(code, message, recoverable, channelId)
        statusBanner.text = message
        statusBanner.visibility = View.VISIBLE
        val closeTask = Runnable {
            pendingErrorClose = null
            if (!isFinishing && !isDestroyed) {
                stopPlayback("error")
            }
        }
        pendingErrorClose = closeTask
        mainHandler.postDelayed(closeTask, ERROR_AUTO_CLOSE_DELAY_MS)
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

    private fun togglePlayPauseWithFeedback() {
        val p = exoPlayer ?: return
        if (p.isPlaying) {
            pausePlayback()
            showTransientBanner("Pausado")
        } else {
            resumePlayback()
            showTransientBanner("Reproduzindo")
        }
    }

    private fun seekRelative(deltaMs: Long) {
        val p = exoPlayer ?: return
        val targetMs = clampSeekPosition(p, p.currentPosition + deltaMs)
        p.seekTo(targetMs)
        emitPlaybackSnapshotAtPosition(currentMappedState(p), p, targetMs)
        val deltaSec = deltaMs / 1000L
        val prefix = if (deltaSec >= 0L) "+${deltaSec}s" else "${deltaSec}s"
        showTransientBanner("$prefix • ${formatTimeMs(targetMs)}")
    }

    private fun clampSeekPosition(player: ExoPlayer, targetMs: Long): Long {
        val duration = player.duration.takeIf { it != C.TIME_UNSET && it > 0L }
        return if (duration != null) targetMs.coerceIn(0L, duration) else targetMs.coerceAtLeast(0L)
    }

    private fun currentMappedState(player: ExoPlayer): String {
        return when (player.playbackState) {
            Player.STATE_IDLE -> "idle"
            Player.STATE_BUFFERING -> "buffering"
            Player.STATE_READY -> if (player.playWhenReady) "playing" else "paused"
            Player.STATE_ENDED -> "ended"
            else -> "idle"
        }
    }

    private fun emitCurrentPlaybackSnapshot(mappedState: String, player: ExoPlayer) {
        emitPlaybackSnapshotAtPosition(mappedState, player, player.currentPosition.coerceAtLeast(0L))
    }

    private fun emitPlaybackSnapshotAtPosition(mappedState: String, player: ExoPlayer, positionMs: Long) {
        val duration = player.duration.takeIf { it != C.TIME_UNSET && it >= 0L }
        val snap = PlayerSessionBus.stateMachine.updatePlayback(mappedState, positionMs, duration)
        PlayerSessionBus.emitState(snap)
    }

    private fun showTransientBanner(message: String) {
        if (fatalErrorActive) return
        cancelBannerHide()
        statusBanner.text = message
        statusBanner.visibility = View.VISIBLE
        val hideTask = Runnable {
            pendingBannerHide = null
            if (!fatalErrorActive) {
                statusBanner.visibility = View.GONE
            }
        }
        pendingBannerHide = hideTask
        mainHandler.postDelayed(hideTask, TRANSIENT_BANNER_DURATION_MS)
    }

    private fun formatTimeMs(ms: Long): String {
        val totalSeconds = (ms / 1000L).coerceAtLeast(0L)
        val hours = totalSeconds / 3600L
        val minutes = (totalSeconds % 3600L) / 60L
        val seconds = totalSeconds % 60L
        return if (hours > 0L) {
            String.format(Locale.US, "%d:%02d:%02d", hours, minutes, seconds)
        } else {
            String.format(Locale.US, "%02d:%02d", minutes, seconds)
        }
    }

    private fun startPositionUpdates() {
        stopPositionUpdates()
        mainHandler.postDelayed(positionUpdateRunnable, POSITION_UPDATE_INTERVAL_MS)
    }

    private fun stopPositionUpdates() {
        mainHandler.removeCallbacks(positionUpdateRunnable)
    }

    private fun cancelReconnect() {
        pendingReconnect?.let { mainHandler.removeCallbacks(it) }
        pendingReconnect = null
    }

    private fun cancelBannerHide() {
        pendingBannerHide?.let { mainHandler.removeCallbacks(it) }
        pendingBannerHide = null
    }

    private fun cancelErrorClose() {
        pendingErrorClose?.let { mainHandler.removeCallbacks(it) }
        pendingErrorClose = null
    }

    private fun cancelPendingRunnables() {
        stopPositionUpdates()
        cancelReconnect()
        cancelBannerHide()
        cancelErrorClose()
    }

    private fun releasePlayer() {
        exoPlayer?.let { p ->
            if (!isLive && p.currentPosition > 0L) {
                startPositionMs = p.currentPosition
                pendingInitialSeekApplied = false
            }
            p.removeListener(playerListener)
            p.stop()
            p.clearMediaItems()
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
        runOnUiThread {
            val p = exoPlayer ?: return@runOnUiThread
            p.pause()
            stopPositionUpdates()
            emitCurrentPlaybackSnapshot("paused", p)
        }
    }

    override fun resumePlayback() {
        runOnUiThread {
            val p = exoPlayer ?: return@runOnUiThread
            p.play()
            if (p.isPlaying) {
                emitCurrentPlaybackSnapshot("playing", p)
                startPositionUpdates()
            }
        }
    }

    override fun seekTo(positionMs: Long) {
        runOnUiThread {
            val p = exoPlayer ?: return@runOnUiThread
            val clamped = clampSeekPosition(p, positionMs)
            p.seekTo(clamped)
            emitPlaybackSnapshotAtPosition(currentMappedState(p), p, clamped)
        }
    }

    override fun stopPlayback(reason: String) {
        runOnUiThread {
            pendingCloseReason = reason
            cancelPendingRunnables()
            val p = exoPlayer
            if (p != null && reason != "ended" && reason != "error") {
                emitCurrentPlaybackSnapshot("paused", p)
            }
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
