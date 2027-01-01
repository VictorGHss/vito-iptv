package br.com.vito.iptv.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LowRamBufferProfileTest {

    @Test
    fun ativaPerfilConservadorParaTvBoxCom1GbRam() {
        val cfg = LowRamBufferProfile.resolve(isLowRamFlag = false, totalMemoryMb = 1024L)
        assertTrue(cfg.isLowRam)
        assertEquals(10_000, cfg.minBufferMs)
        assertEquals(20_000, cfg.maxBufferMs)
        assertEquals(12 * 1024 * 1024, cfg.targetBufferBytes)
    }

    @Test
    fun ativaPerfilConservadorQuandoFlagIsLowRamEstiverAtiva() {
        val cfg = LowRamBufferProfile.resolve(isLowRamFlag = true, totalMemoryMb = 2048L)
        assertTrue(cfg.isLowRam)
        assertEquals(32 * 1024, cfg.allocatorSegmentBytes)
    }

    @Test
    fun usaPerfilPadraoParaDispositivosCom4GbRam() {
        val cfg = LowRamBufferProfile.resolve(isLowRamFlag = false, totalMemoryMb = 4096L)
        assertFalse(cfg.isLowRam)
        assertEquals(45_000, cfg.maxBufferMs)
        assertEquals(32 * 1024 * 1024, cfg.targetBufferBytes)
    }
}
