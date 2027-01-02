package br.com.vito.iptv.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LowRamBufferProfileTest {

    @Test
    fun ativaPerfilUltraConservadorParaTvBoxCom1GbRam() {
        val cfg = LowRamBufferProfile.resolve(isLowRamFlag = false, totalMemoryMb = 1024L)
        assertTrue(cfg.isLowRam)
        assertEquals(10_000, cfg.minBufferMs)
        assertEquals(20_000, cfg.maxBufferMs)
        assertEquals(2_000, cfg.bufferForPlaybackMs)
        assertEquals(4_000, cfg.bufferForPlaybackAfterRebufferMs)
        assertEquals(12 * 1024 * 1024, cfg.targetBufferBytes)
        assertEquals(32 * 1024, cfg.allocatorSegmentBytes)
        assertEquals(1280, cfg.maxVideoWidth)
        assertEquals(720, cfg.maxVideoHeight)
        assertEquals(4_500_000, cfg.maxVideoBitrate)
        assertTrue(cfg.preferHardwareAvc)
        assertTrue(cfg.disableTunneling)
    }

    @Test
    fun ativaPerfilUltraConservadorNoLimite1536Mb() {
        val cfg = LowRamBufferProfile.resolve(isLowRamFlag = false, totalMemoryMb = 1536L)
        assertTrue(cfg.isLowRam)
        assertEquals(1280, cfg.maxVideoWidth)
        assertEquals(720, cfg.maxVideoHeight)
        assertEquals(12 * 1024 * 1024, cfg.targetBufferBytes)
        assertEquals(4_500_000, cfg.maxVideoBitrate)
    }

    @Test
    fun ativaPerfilUltraConservadorQuandoFlagIsLowRamEstiverAtiva() {
        val cfg = LowRamBufferProfile.resolve(isLowRamFlag = true, totalMemoryMb = 2048L)
        assertTrue(cfg.isLowRam)
        assertEquals(32 * 1024, cfg.allocatorSegmentBytes)
        assertEquals(12 * 1024 * 1024, cfg.targetBufferBytes)
        assertEquals(1280, cfg.maxVideoWidth)
        assertEquals(720, cfg.maxVideoHeight)
        assertEquals(4_500_000, cfg.maxVideoBitrate)
        assertTrue(cfg.preferHardwareAvc)
        assertTrue(cfg.disableTunneling)
    }

    @Test
    fun ativaPerfilLowRam1080pParaTvBoxCom2GbRam() {
        for (memMb in listOf(1537L, 2048L)) {
            val cfg = LowRamBufferProfile.resolve(isLowRamFlag = false, totalMemoryMb = memMb)
            assertTrue(cfg.isLowRam)
            assertEquals(12_000, cfg.minBufferMs)
            assertEquals(24_000, cfg.maxBufferMs)
            assertEquals(2_500, cfg.bufferForPlaybackMs)
            assertEquals(4_500, cfg.bufferForPlaybackAfterRebufferMs)
            assertEquals(16 * 1024 * 1024, cfg.targetBufferBytes)
            assertEquals(32 * 1024, cfg.allocatorSegmentBytes)
            assertEquals(1920, cfg.maxVideoWidth)
            assertEquals(1080, cfg.maxVideoHeight)
            assertEquals(8_000_000, cfg.maxVideoBitrate)
            assertTrue(cfg.preferHardwareAvc)
            assertTrue(cfg.disableTunneling)
        }
    }

    @Test
    fun usaPerfilPadraoParaDispositivosCom4GbRamOuAcimaDe2Gb() {
        for (memMb in listOf(2049L, 4096L)) {
            val cfg = LowRamBufferProfile.resolve(isLowRamFlag = false, totalMemoryMb = memMb)
            assertFalse(cfg.isLowRam)
            assertEquals(15_000, cfg.minBufferMs)
            assertEquals(45_000, cfg.maxBufferMs)
            assertEquals(2_500, cfg.bufferForPlaybackMs)
            assertEquals(5_000, cfg.bufferForPlaybackAfterRebufferMs)
            assertEquals(32 * 1024 * 1024, cfg.targetBufferBytes)
            assertEquals(64 * 1024, cfg.allocatorSegmentBytes)
            assertEquals(Int.MAX_VALUE, cfg.maxVideoWidth)
            assertEquals(Int.MAX_VALUE, cfg.maxVideoHeight)
            assertEquals(Int.MAX_VALUE, cfg.maxVideoBitrate)
            assertFalse(cfg.preferHardwareAvc)
            assertFalse(cfg.disableTunneling)
        }
    }

    @Test
    fun usaPerfilPadraoQuandoMemoriaTotalForDesconhecida() {
        for (memMb in listOf<Long?>(null, 0L)) {
            val cfg = LowRamBufferProfile.resolve(isLowRamFlag = false, totalMemoryMb = memMb)
            assertFalse(cfg.isLowRam)
            assertEquals(45_000, cfg.maxBufferMs)
            assertEquals(32 * 1024 * 1024, cfg.targetBufferBytes)
            assertEquals(64 * 1024, cfg.allocatorSegmentBytes)
            assertEquals(Int.MAX_VALUE, cfg.maxVideoHeight)
            assertFalse(cfg.disableTunneling)
        }
    }
}
