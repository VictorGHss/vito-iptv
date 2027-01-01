package br.com.vito.iptv.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PlayerStateMachineTest {

    @Test
    fun transitaCicloDeVidaEConsistenciaDeMuteEVolume() {
        val sm = PlayerStateMachine(maxReconnectAttempts = 3)
        assertEquals("idle", sm.current().state)

        val prep = sm.startPreparing("canal-1")
        assertEquals("preparing", prep.state)
        assertEquals("canal-1", prep.channelId)

        val playing = sm.updatePlayback("playing", 5000L, null)
        assertEquals("playing", playing.state)
        assertEquals(5000L, playing.positionMs)

        val muted = sm.setMuted(true)
        assertTrue(muted.isMuted)

        val volClamped = sm.setVolume(1.8f)
        assertEquals(1.0f, volClamped.volume, 0.001f)

        val reset = sm.resetToIdle()
        assertEquals("idle", reset.state)
        assertNull(reset.channelId)
    }

    @Test
    fun limitaReconexaoComBackoffExponencial() {
        val sm = PlayerStateMachine(maxReconnectAttempts = 3)
        sm.startPreparing("canal-1")

        assertEquals(1000L, sm.nextReconnectDelayMs())
        assertEquals(2000L, sm.nextReconnectDelayMs())
        assertEquals(4000L, sm.nextReconnectDelayMs())
        assertNull(sm.nextReconnectDelayMs())

        // Ao voltar para playing, zera o contador de tentativas
        sm.updatePlayback("playing", 1000L, null)
        assertEquals(1000L, sm.nextReconnectDelayMs())
    }
}
