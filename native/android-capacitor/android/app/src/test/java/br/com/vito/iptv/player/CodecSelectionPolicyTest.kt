package br.com.vito.iptv.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CodecSelectionPolicyTest {

    @Test
    fun prefereAvcEDesativaTunnelingEmTvBox1GbMesmoComDecodersModernos() {
        val profile = LowRamBufferProfile.resolve(isLowRamFlag = false, totalMemoryMb = 1024L)
        val decision = CodecSelectionPolicy.resolve(
            profile = profile,
            apiLevel = 34,
            avcHardware = true,
            hevcHardware = true,
            vp9Hardware = true,
            av1Hardware = true,
        )

        assertEquals(1280, decision.maxVideoWidth)
        assertEquals(720, decision.maxVideoHeight)
        assertEquals(4_500_000, decision.maxVideoBitrate)
        assertEquals(listOf(CodecSelectionPolicy.MIME_AVC), decision.preferredVideoMimeTypes)
        assertTrue(decision.enableDecoderFallback)
        assertFalse(decision.tunnelingEnabled)
    }

    @Test
    fun prefereAvcComTeto1080pEDesativaTunnelingEmTvBox2Gb() {
        val profile = LowRamBufferProfile.resolve(isLowRamFlag = false, totalMemoryMb = 2048L)
        val decision = CodecSelectionPolicy.resolve(
            profile = profile,
            apiLevel = 33,
            avcHardware = true,
            hevcHardware = true,
            vp9Hardware = true,
            av1Hardware = false,
        )

        assertEquals(1920, decision.maxVideoWidth)
        assertEquals(1080, decision.maxVideoHeight)
        assertEquals(8_000_000, decision.maxVideoBitrate)
        assertEquals(listOf(CodecSelectionPolicy.MIME_AVC), decision.preferredVideoMimeTypes)
        assertTrue(decision.enableDecoderFallback)
        assertFalse(decision.tunnelingEnabled)
    }

    @Test
    fun fazFallbackParaAvcEmAltaRamQuandoFaltarDecoderHevcEAv1() {
        val profile = LowRamBufferProfile.resolve(isLowRamFlag = false, totalMemoryMb = 4096L)
        val decision = CodecSelectionPolicy.resolve(
            profile = profile,
            apiLevel = 30,
            avcHardware = true,
            hevcHardware = false,
            vp9Hardware = false,
            av1Hardware = false,
        )

        assertEquals(listOf(CodecSelectionPolicy.MIME_AVC), decision.preferredVideoMimeTypes)
        assertTrue(decision.enableDecoderFallback)
        assertTrue(decision.tunnelingEnabled)
    }

    @Test
    fun permiteHevcVp9Av1EmAltaRamComSuporteHardware() {
        val profile = LowRamBufferProfile.resolve(isLowRamFlag = false, totalMemoryMb = 4096L)
        val decision = CodecSelectionPolicy.resolve(
            profile = profile,
            apiLevel = 34,
            avcHardware = true,
            hevcHardware = true,
            vp9Hardware = true,
            av1Hardware = true,
        )

        assertEquals(Int.MAX_VALUE, decision.maxVideoWidth)
        assertEquals(Int.MAX_VALUE, decision.maxVideoHeight)
        assertEquals(Int.MAX_VALUE, decision.maxVideoBitrate)
        assertEquals(
            listOf(
                CodecSelectionPolicy.MIME_HEVC,
                CodecSelectionPolicy.MIME_VP9,
                CodecSelectionPolicy.MIME_AV1,
                CodecSelectionPolicy.MIME_AVC,
            ),
            decision.preferredVideoMimeTypes,
        )
        assertTrue(decision.enableDecoderFallback)
        assertTrue(decision.tunnelingEnabled)
    }

    @Test
    fun desativaTunnelingEmApiMenorQue28MesmoComAltaRam() {
        val profile = LowRamBufferProfile.resolve(isLowRamFlag = false, totalMemoryMb = 4096L)
        for (api in listOf(24, 26, 27)) {
            val decision = CodecSelectionPolicy.resolve(
                profile = profile,
                apiLevel = api,
                avcHardware = true,
                hevcHardware = true,
                vp9Hardware = false,
                av1Hardware = false,
            )
            assertFalse("Tunneling deve estar desativado na API $api", decision.tunnelingEnabled)
        }
    }

    @Test
    fun habilitaTunnelingEmAltaRamAPartirDaApi28() {
        val profile = LowRamBufferProfile.resolve(isLowRamFlag = false, totalMemoryMb = 4096L)
        for (api in listOf(28, 30, 36)) {
            val decision = CodecSelectionPolicy.resolve(
                profile = profile,
                apiLevel = api,
                avcHardware = true,
                hevcHardware = false,
                vp9Hardware = false,
                av1Hardware = false,
            )
            assertTrue("Tunneling deve estar habilitado na API $api", decision.tunnelingEnabled)
        }
    }
}
