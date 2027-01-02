package br.com.vito.iptv.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PlaybackErrorClassifierTest {

    @Test
    fun classifica401ComoAuthRequired() {
        val result = PlaybackErrorClassifier.classifyHttpError(
            statusCode = 401,
            detailMessage = "Unauthorized",
        )
        assertEquals("AUTH_REQUIRED", result.code)
        assertEquals("Autenticação exigida pelo servidor (HTTP 401).", result.message)
        assertEquals(401, result.httpStatus)
        assertFalse(result.recoverable)
    }

    @Test
    fun classifica403GenericoComoAccessDeniedENuncaAuthRequired() {
        val emptyBody = PlaybackErrorClassifier.classifyHttpError(
            statusCode = 403,
            detailMessage = "Forbidden",
        )
        assertEquals("ACCESS_DENIED", emptyBody.code)
        assertEquals(
            "Acesso recusado pelo servidor de origem (HTTP 403). Isso não comprova exigência de assinatura.",
            emptyBody.message,
        )
        assertEquals(403, emptyBody.httpStatus)
        assertFalse(emptyBody.recoverable)

        val hotlinkRefusal = PlaybackErrorClassifier.classifyHttpError(
            statusCode = 403,
            responseBodySnippet = "Cloudflare WAF blocked request - invalid referer",
        )
        assertEquals("ACCESS_DENIED", hotlinkRefusal.code)
    }

    @Test
    fun classifica451E403GeoComoGeoBlocked() {
        val http451 = PlaybackErrorClassifier.classifyHttpError(
            statusCode = 451,
            detailMessage = "Unavailable For Legal Reasons",
        )
        assertEquals("GEO_BLOCKED", http451.code)
        assertEquals("Transmissão com restrição regional no servidor de origem.", http451.message)
        assertEquals(451, http451.httpStatus)
        assertFalse(http451.recoverable)

        val bodyKeywords = listOf(
            "geo_blocked",
            "geoblock active",
            "georestricted stream",
            "restricted in your region",
            "country not allowed",
            "territory mismatch",
            "not available in your area",
            "blocked in your location",
        )
        for (snippet in bodyKeywords) {
            val res = PlaybackErrorClassifier.classifyHttpError(
                statusCode = 403,
                responseBodySnippet = snippet,
            )
            assertEquals("Expected GEO_BLOCKED for snippet: $snippet", "GEO_BLOCKED", res.code)
        }

        val headerGeo = PlaybackErrorClassifier.classifyHttpError(
            statusCode = 403,
            headers = mapOf("X-Deny-Reason" to listOf("geoblocked-country-BR")),
        )
        assertEquals("GEO_BLOCKED", headerGeo.code)
    }

    @Test
    fun classifica403ComWwwAuthenticateOuDesafioAuthComoAuthRequired() {
        val withWwwAuth = PlaybackErrorClassifier.classifyHttpError(
            statusCode = 403,
            headers = mapOf("WWW-Authenticate" to listOf("Bearer realm=\"vito\"")),
            detailMessage = "Forbidden",
        )
        assertEquals("AUTH_REQUIRED", withWwwAuth.code)
        assertEquals(403, withWwwAuth.httpStatus)
        assertFalse(withWwwAuth.recoverable)

        val authKeywords = listOf(
            "Please login to watch",
            "unauthorized account",
            "subscription required",
            "paywall enforced",
            "missing entitlement",
            "token required",
            "sign in to continue",
        )
        for (snippet in authKeywords) {
            val res = PlaybackErrorClassifier.classifyHttpError(
                statusCode = 403,
                responseBodySnippet = snippet,
            )
            assertEquals("Expected AUTH_REQUIRED for snippet: $snippet", "AUTH_REQUIRED", res.code)
        }
    }

    @Test
    fun classifica404_410_5xxComoSourceUnavailableRecuperavel() {
        for (status in listOf(404, 410, 500, 502, 503)) {
            val res = PlaybackErrorClassifier.classifyHttpError(statusCode = status)
            assertEquals("SOURCE_UNAVAILABLE", res.code)
            assertEquals(status, res.httpStatus)
            assertTrue(res.recoverable)
        }
    }

    @Test
    fun sanitizaQueryStringsETokensEmRawReason() {
        val res = PlaybackErrorClassifier.classifyHttpError(
            statusCode = 403,
            detailMessage = "Denied https://cdn.example/live/index.m3u8?token=SECRET_123&exp=999#frag authorization: Bearer topsecret",
        )
        val raw = res.rawReason
        assertNotNull(raw)
        assertFalse(raw!!.contains("SECRET_123"))
        assertFalse(raw.contains("#frag"))
        assertFalse(raw.contains("topsecret"))
        assertTrue(raw.contains("https://cdn.example/live/index.m3u8"))
    }
}
