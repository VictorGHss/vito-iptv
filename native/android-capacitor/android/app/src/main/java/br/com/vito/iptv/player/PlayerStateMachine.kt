package br.com.vito.iptv.player

/**
 * Máquina de estados pura para governar o ciclo de vida, reconexão limitada e mute do player.
 */
data class PlayerSnapshot(
    val state: String = "idle",
    val channelId: String? = null,
    val positionMs: Long = 0L,
    val durationMs: Long? = null,
    val isMuted: Boolean = false,
    val volume: Float = 1.0f,
)

class PlayerStateMachine(
    val maxReconnectAttempts: Int = 3,
) {
    private var snapshot = PlayerSnapshot()
    private var reconnectAttempts = 0

    @Synchronized
    fun current(): PlayerSnapshot = snapshot

    @Synchronized
    fun startPreparing(channelId: String): PlayerSnapshot {
        reconnectAttempts = 0
        snapshot = snapshot.copy(
            state = "preparing",
            channelId = channelId,
            positionMs = 0L,
            durationMs = null,
        )
        return snapshot
    }

    @Synchronized
    fun updatePlayback(state: String, positionMs: Long, durationMs: Long?): PlayerSnapshot {
        if (state == "playing") {
            reconnectAttempts = 0
        }
        snapshot = snapshot.copy(
            state = state,
            positionMs = positionMs.coerceAtLeast(0L),
            durationMs = durationMs?.takeIf { it >= 0L },
        )
        return snapshot
    }

    @Synchronized
    fun setMuted(muted: Boolean): PlayerSnapshot {
        snapshot = snapshot.copy(isMuted = muted)
        return snapshot
    }

    @Synchronized
    fun setVolume(volume: Float): PlayerSnapshot {
        val clamped = volume.coerceIn(0f, 1f)
        snapshot = snapshot.copy(volume = clamped, isMuted = clamped == 0f)
        return snapshot
    }

    /**
     * Calcula backoff exponencial para reconexão limitada; retorna null quando excede o limite.
     */
    @Synchronized
    fun nextReconnectDelayMs(): Long? {
        if (reconnectAttempts >= maxReconnectAttempts) return null
        val delay = 1000L shl reconnectAttempts // 1s, 2s, 4s
        reconnectAttempts += 1
        return delay
    }

    @Synchronized
    fun markError(): PlayerSnapshot {
        snapshot = snapshot.copy(state = "error")
        return snapshot
    }

    @Synchronized
    fun resetToIdle(): PlayerSnapshot {
        reconnectAttempts = 0
        snapshot = snapshot.copy(
            state = "idle",
            channelId = null,
            positionMs = 0L,
            durationMs = null,
        )
        return snapshot
    }
}
