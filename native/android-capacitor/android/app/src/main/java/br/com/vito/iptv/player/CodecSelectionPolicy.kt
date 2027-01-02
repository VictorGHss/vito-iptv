package br.com.vito.iptv.player

import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.trackselection.DefaultTrackSelector

/**
 * Decisão pura de seleção de codec, teto de resolução/bitrate e tunneling para Media3.
 * Testável em JVM sem depender de stubs Android.
 */
data class CodecSelectionDecision(
    val maxVideoWidth: Int,
    val maxVideoHeight: Int,
    val maxVideoBitrate: Int,
    val preferredVideoMimeTypes: List<String>,
    val enableDecoderFallback: Boolean = true,
    val tunnelingEnabled: Boolean,
)

object CodecSelectionPolicy {
    const val MIME_AVC = "video/avc"
    const val MIME_HEVC = "video/hevc"
    const val MIME_VP9 = "video/x-vnd.on2.vp9"
    const val MIME_AV1 = "video/av01"
    const val MIN_TUNNELING_API_LEVEL = 28

    fun resolve(
        profile: BufferProfileConfig,
        apiLevel: Int,
        avcHardware: Boolean,
        hevcHardware: Boolean,
        vp9Hardware: Boolean,
        av1Hardware: Boolean,
    ): CodecSelectionDecision {
        val preferredMimeTypes = if (profile.preferHardwareAvc || (!hevcHardware && !av1Hardware)) {
            listOf(MIME_AVC)
        } else {
            buildList {
                if (hevcHardware) add(MIME_HEVC)
                if (vp9Hardware) add(MIME_VP9)
                if (av1Hardware) add(MIME_AV1)
                if (avcHardware || isEmpty()) add(MIME_AVC)
            }
        }

        val tunnelingEnabled = !profile.disableTunneling && apiLevel >= MIN_TUNNELING_API_LEVEL

        return CodecSelectionDecision(
            maxVideoWidth = profile.maxVideoWidth,
            maxVideoHeight = profile.maxVideoHeight,
            maxVideoBitrate = profile.maxVideoBitrate,
            preferredVideoMimeTypes = preferredMimeTypes,
            enableDecoderFallback = true,
            tunnelingEnabled = tunnelingEnabled,
        )
    }

    @UnstableApi
    fun applyToTrackSelector(
        trackSelector: DefaultTrackSelector,
        decision: CodecSelectionDecision,
    ) {
        val builder = trackSelector.buildUponParameters()
            .setMaxVideoSize(decision.maxVideoWidth, decision.maxVideoHeight)
            .setMaxVideoBitrate(decision.maxVideoBitrate)
            .setPreferredVideoMimeTypes(*decision.preferredVideoMimeTypes.toTypedArray())
            .setTunnelingEnabled(decision.tunnelingEnabled)
        trackSelector.setParameters(builder)
    }
}
