package br.com.vito.iptv.player

import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.upstream.DefaultAllocator

/**
 * Parâmetros de buffer, vídeo e decodificação calculados por faixa de RAM
 * para otimização em TV Boxes de 1 GB, 2 GB e dispositivos com mais memória.
 */
data class BufferProfileConfig(
    val isLowRam: Boolean,
    val minBufferMs: Int,
    val maxBufferMs: Int,
    val bufferForPlaybackMs: Int,
    val bufferForPlaybackAfterRebufferMs: Int,
    val targetBufferBytes: Int,
    val allocatorSegmentBytes: Int,
    val maxVideoWidth: Int,
    val maxVideoHeight: Int,
    val maxVideoBitrate: Int,
    val preferHardwareAvc: Boolean,
    val disableTunneling: Boolean,
)

object LowRamBufferProfile {
    // <= 1536 MB (1 GB class) ou flag isLowRamDevice do sistema recebe perfil ultra-conservador (720p)
    const val ULTRA_LOW_RAM_THRESHOLD_MB = 1536L

    // 1537..2048 MB (2 GB class) também recebe otimizações low-RAM, com teto 1080p
    const val LOW_RAM_THRESHOLD_MB = 2048L

    fun resolve(isLowRamFlag: Boolean, totalMemoryMb: Long?): BufferProfileConfig {
        val isUltraLow = isLowRamFlag || (totalMemoryMb != null && totalMemoryMb in 1..ULTRA_LOW_RAM_THRESHOLD_MB)
        val isTwoGbLowRam = !isUltraLow && (totalMemoryMb != null && totalMemoryMb in (ULTRA_LOW_RAM_THRESHOLD_MB + 1)..LOW_RAM_THRESHOLD_MB)

        return when {
            isUltraLow -> BufferProfileConfig(
                isLowRam = true,
                minBufferMs = 10_000,
                maxBufferMs = 20_000,
                bufferForPlaybackMs = 2_000,
                bufferForPlaybackAfterRebufferMs = 4_000,
                targetBufferBytes = 12 * 1024 * 1024, // 12 MiB teto de buffer
                allocatorSegmentBytes = 32 * 1024,     // 32 KiB por segmento
                maxVideoWidth = 1280,
                maxVideoHeight = 720,
                maxVideoBitrate = 4_500_000,
                preferHardwareAvc = true,
                disableTunneling = true,
            )
            isTwoGbLowRam -> BufferProfileConfig(
                isLowRam = true,
                minBufferMs = 12_000,
                maxBufferMs = 24_000,
                bufferForPlaybackMs = 2_500,
                bufferForPlaybackAfterRebufferMs = 4_500,
                targetBufferBytes = 16 * 1024 * 1024, // 16 MiB teto de buffer
                allocatorSegmentBytes = 32 * 1024,     // 32 KiB por segmento
                maxVideoWidth = 1920,
                maxVideoHeight = 1080,
                maxVideoBitrate = 8_000_000,
                preferHardwareAvc = true,
                disableTunneling = true,
            )
            else -> BufferProfileConfig(
                isLowRam = false,
                minBufferMs = 15_000,
                maxBufferMs = 45_000,
                bufferForPlaybackMs = 2_500,
                bufferForPlaybackAfterRebufferMs = 5_000,
                targetBufferBytes = 32 * 1024 * 1024, // 32 MiB
                allocatorSegmentBytes = 64 * 1024,     // 64 KiB por segmento
                maxVideoWidth = Int.MAX_VALUE,
                maxVideoHeight = Int.MAX_VALUE,
                maxVideoBitrate = Int.MAX_VALUE,
                preferHardwareAvc = false,
                disableTunneling = false,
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
