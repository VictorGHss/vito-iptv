package br.com.vito.iptv.player

import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.upstream.DefaultAllocator

/**
 * Parâmetros de buffer calculados para otimização em TV Boxes de 1–2 GB de RAM.
 */
data class BufferProfileConfig(
    val isLowRam: Boolean,
    val minBufferMs: Int,
    val maxBufferMs: Int,
    val bufferForPlaybackMs: Int,
    val bufferForPlaybackAfterRebufferMs: Int,
    val targetBufferBytes: Int,
    val allocatorSegmentBytes: Int,
)

object LowRamBufferProfile {
    // Limite de 1.5 GB para classificar dispositivos restritos mesmo quando isLowRamDevice for false
    private const val LOW_RAM_THRESHOLD_MB = 1536L

    fun resolve(isLowRamFlag: Boolean, totalMemoryMb: Long?): BufferProfileConfig {
        val lowRam = isLowRamFlag || (totalMemoryMb != null && totalMemoryMb in 1..LOW_RAM_THRESHOLD_MB)
        return if (lowRam) {
            BufferProfileConfig(
                isLowRam = true,
                minBufferMs = 10_000,
                maxBufferMs = 20_000,
                bufferForPlaybackMs = 2_000,
                bufferForPlaybackAfterRebufferMs = 4_000,
                targetBufferBytes = 12 * 1024 * 1024, // 12 MiB teto de buffer
                allocatorSegmentBytes = 32 * 1024,     // 32 KiB por segmento
            )
        } else {
            BufferProfileConfig(
                isLowRam = false,
                minBufferMs = 15_000,
                maxBufferMs = 45_000,
                bufferForPlaybackMs = 2_500,
                bufferForPlaybackAfterRebufferMs = 5_000,
                targetBufferBytes = 32 * 1024 * 1024, // 32 MiB
                allocatorSegmentBytes = 64 * 1024,     // 64 KiB por segmento
            )
        }
    }

    @UnstableApi
    fun buildLoadControl(config: BufferProfileConfig): DefaultLoadControl {
        return DefaultLoadControl.Builder()
            .setAllocator(DefaultAllocator(true, config.allocatorSegmentBytes))
            .setBufferDurationsMs(
                config.minBufferMs,
                config.maxBufferMs,
                config.bufferForPlaybackMs,
                config.bufferForPlaybackAfterRebufferMs,
            )
            .setTargetBufferBytes(config.targetBufferBytes)
            .setPrioritizeTimeOverSizeThresholds(false)
            .build()
    }
}
