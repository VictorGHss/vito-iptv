package br.com.vito.iptv.security

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class StreamSecurityPolicyTest {

    private lateinit var prodPolicy: StreamSecurityPolicy
    private lateinit var debugPolicy: StreamSecurityPolicy

    @Before
    fun setUp() {
        prodPolicy = StreamSecurityPolicy(allowDebugLoopback = false)
        prodPolicy.replaceCatalog(
            listOf(
                ApprovedOriginRule(
                    channelId = "tv-brasil-oficial",
                    allowedOrigins = setOf("https://cdn.oficial.gov.br"),
                    allowedPathPrefixes = setOf("/live/"),
                ),
            ),
        )

        debugPolicy = StreamSecurityPolicy(allowDebugLoopback = true)
        debugPolicy.replaceCatalog(
            listOf(
                ApprovedOriginRule(
                    channelId = "fixture-local",
                    allowedOrigins = setOf("http://127.0.0.1:8080", "https://cdn.oficial.gov.br"),
                ),
            ),
        )
    }

    @Test
    fun aceitaUrlHttpsEmOrigemEPrefixoAprovados() {
        val result = prodPolicy.validateInitialUrl(
            "tv-brasil-oficial",
            "https://cdn.oficial.gov.br/live/stream.m3u8",
        )
        assertTrue(result is UrlValidationResult.Allowed)
    }

    @Test
    fun rejeitaHttpCleartextEmProducao() {
        val result = prodPolicy.validateInitialUrl(
            "tv-brasil-oficial",
            "http://cdn.oficial.gov.br/live/stream.m3u8",
        )
        assertTrue(result is UrlValidationResult.Rejected)
        assertEquals(SecurityErrorCode.CLEARTEXT_BLOCKED, (result as UrlValidationResult.Rejected).code)
    }

    @Test
    fun rejeitaHttpLoopbackEmProducaoMasPermiteEmDebugAprovado() {
        val prodRes = prodPolicy.validateInitialUrl("fixture-local", "http://127.0.0.1:8080/test_stream.m3u8")
        assertEquals(SecurityErrorCode.CLEARTEXT_BLOCKED, (prodRes as UrlValidationResult.Rejected).code)

        val debugRes = debugPolicy.validateInitialUrl("fixture-local", "http://127.0.0.1:8080/test_stream.m3u8")
        assertTrue(debugRes is UrlValidationResult.Allowed)
    }

    @Test
    fun rejeitaEsquemasInvalidos() {
        for (badUrl in listOf("javascript:alert(1)", "file:///etc/passwd", "rtsp://example.com/a", "content://x")) {
            val result = prodPolicy.validateInitialUrl("tv-brasil-oficial", badUrl)
            assertEquals(SecurityErrorCode.INVALID_URL, (result as UrlValidationResult.Rejected).code)
        }
    }

    @Test
    fun rejeitaCanalNaoRegistradoNaAllowlist() {
        val result = prodPolicy.validateInitialUrl(
            "canal-desconhecido",
            "https://cdn.oficial.gov.br/live/stream.m3u8",
        )
        assertEquals(SecurityErrorCode.UNAUTHORIZED_ORIGIN, (result as UrlValidationResult.Rejected).code)
    }

    @Test
    fun rejeitaRedirecionamentoOuSegmentoSubordinadoForaDaOrigemAprovada() {
        val result = prodPolicy.validateRedirectOrSubordinateUrl(
            "tv-brasil-oficial",
            "https://evil-proxy.example.net/live/seg_001.ts",
        )
        assertEquals(SecurityErrorCode.REDIRECT_BLOCKED, (result as UrlValidationResult.Rejected).code)
    }

    @Test
    fun rejeitaPrefixoDeCaminhoNaoAprovado() {
        val result = prodPolicy.validateInitialUrl(
            "tv-brasil-oficial",
            "https://cdn.oficial.gov.br/admin/private.m3u8",
        )
        assertEquals(SecurityErrorCode.UNAUTHORIZED_ORIGIN, (result as UrlValidationResult.Rejected).code)
    }

    @Test
    fun sanitizaLogsRemovendoQueryStringsETokens() {
        val sanitized = StreamSecurityPolicy.sanitizeForLog(
            "https://cdn.oficial.gov.br/live/stream.m3u8?token=segredo123&session=abc#frag",
        )
        assertEquals("https://cdn.oficial.gov.br/live/stream.m3u8", sanitized)
        assertFalse(sanitized.contains("segredo123"))
    }

    @Test
    fun aceitaPlaylistParticularHttpsPublicaEBloqueiaRedePrivadaERedirects() {
        val ok = prodPolicy.validateInitialUrl(
            "pl-user-1",
            "https://cdn.operadora-autorizada.example/live/index.m3u8",
            "user_playlist",
        )
        assertTrue(ok is UrlValidationResult.Allowed)

        val redirectOk = prodPolicy.validateRedirectOrSubordinateUrl(
            "pl-user-1",
            "https://edge.operadora-autorizada.example/live/seg_001.ts",
            "user_playlist",
        )
        assertTrue(redirectOk is UrlValidationResult.Allowed)

        val ssrf = prodPolicy.validateInitialUrl(
            "pl-user-2",
            "https://192.168.0.15/live/index.m3u8",
            "user_playlist",
        )
        assertEquals(SecurityErrorCode.PRIVATE_NETWORK_BLOCKED, (ssrf as UrlValidationResult.Rejected).code)

        val ssrfRedirect = prodPolicy.validateRedirectOrSubordinateUrl(
            "pl-user-1",
            "https://10.0.0.5/internal/stream.m3u8",
            "user_playlist",
        )
        assertEquals(SecurityErrorCode.PRIVATE_NETWORK_BLOCKED, (ssrfRedirect as UrlValidationResult.Rejected).code)

        val httpUser = prodPolicy.validateInitialUrl(
            "pl-user-3",
            "http://cdn.operadora-autorizada.example/live/index.m3u8",
            "user_playlist",
        )
        assertEquals(SecurityErrorCode.CLEARTEXT_BLOCKED, (httpUser as UrlValidationResult.Rejected).code)

        val httpRedirect = prodPolicy.validateRedirectOrSubordinateUrl(
            "pl-user-1",
            "http://cdn.operadora-autorizada.example/live/seg_001.ts",
            "user_playlist",
        )
        assertEquals(SecurityErrorCode.CLEARTEXT_BLOCKED, (httpRedirect as UrlValidationResult.Rejected).code)

        val debugMetadataBlocked = debugPolicy.validateRedirectOrSubordinateUrl(
            "pl-user-dbg",
            "https://169.254.169.254/latest/meta-data/",
            "user_playlist",
        )
        assertEquals(SecurityErrorCode.PRIVATE_NETWORK_BLOCKED, (debugMetadataBlocked as UrlValidationResult.Rejected).code)
    }

    @Test
    fun validaAddonStreamComHttpsEstritoEAntiSsrfEmInicialERedirect() {
        val ok = prodPolicy.validateInitialUrl(
            "addon:br.vito.sample:movie:pd-001",
            "https://cdn.authorized-addon.example/vod/movie.mp4",
            "addon_stream",
        )
        assertTrue(ok is UrlValidationResult.Allowed)

        val redirectOk = prodPolicy.validateRedirectOrSubordinateUrl(
            "addon:br.vito.sample:movie:pd-001",
            "https://edge-2.authorized-addon.example/vod/movie.mp4",
            "addon_stream",
        )
        assertTrue(redirectOk is UrlValidationResult.Allowed)

        // HTTP bloqueado tanto em produção quanto em debug para addon_stream
        for (policy in listOf(prodPolicy, debugPolicy)) {
            val httpInit = policy.validateInitialUrl(
                "addon:sample:movie:1",
                "http://cdn.authorized-addon.example/movie.mp4",
                "addon_stream",
            )
            assertEquals(SecurityErrorCode.CLEARTEXT_BLOCKED, (httpInit as UrlValidationResult.Rejected).code)

            val httpRedirect = policy.validateRedirectOrSubordinateUrl(
                "addon:sample:movie:1",
                "http://127.0.0.1:8080/movie.mp4",
                "addon_stream",
            )
            assertEquals(SecurityErrorCode.CLEARTEXT_BLOCKED, (httpRedirect as UrlValidationResult.Rejected).code)
        }

        // Hosts privados, loopback e IPv4-mapped bloqueados em inicial e redirect (inclusive em debug)
        val blockedHosts = listOf(
            "https://127.0.0.1/movie.mp4",
            "https://localhost/movie.mp4",
            "https://10.0.0.8/movie.mp4",
            "https://172.16.0.10/movie.mp4",
            "https://192.168.1.25/movie.mp4",
            "https://169.254.169.254/latest/meta-data",
            "https://[::1]/movie.mp4",
            "https://[::ffff:127.0.0.1]/movie.mp4",
            "https://nas.local/movie.mp4",
        )
        for (url in blockedHosts) {
            val initRes = debugPolicy.validateInitialUrl("addon:sample:movie:1", url, "addon_stream")
            assertEquals("Esperado bloqueio SSRF inicial para $url", SecurityErrorCode.PRIVATE_NETWORK_BLOCKED, (initRes as UrlValidationResult.Rejected).code)

            val redirRes = prodPolicy.validateRedirectOrSubordinateUrl("addon:sample:movie:1", url, "addon_stream")
            assertEquals("Esperado bloqueio SSRF redirect para $url", SecurityErrorCode.PRIVATE_NETWORK_BLOCKED, (redirRes as UrlValidationResult.Rejected).code)
        }
    }
}
