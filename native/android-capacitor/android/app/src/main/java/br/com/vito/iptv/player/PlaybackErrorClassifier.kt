package br.com.vito.iptv.player

import java.net.URI
import java.util.Locale

/**
 * Resultado classificado na taxonomia unificada R09 (paridade com playerAdapter.ts).
 */
data class ClassifiedPlaybackError(
    val code: String,
    val message: String,
    val recoverable: Boolean,
    val httpStatus: Int? = null,
    val suggestion: String? = null,
    val rawReason: String? = null,
)

/**
 * Classificador puro Kotlin/JVM para erros HTTP de reprodução (zero dependência de framework Android).
 * Garante paridade com `classifyHlsError` no player Web:
 * - HTTP 401 -> AUTH_REQUIRED
 * - HTTP 451 ou HTTP 403 com indicadores geo/regionais -> GEO_BLOCKED
 * - HTTP 403 com WWW-Authenticate ou desafio explícito de auth/assinatura -> AUTH_REQUIRED
 * - HTTP 403 genérico (CDN/WAF/referer/hotlink) -> ACCESS_DENIED
 * - HTTP 404/410/5xx -> SOURCE_UNAVAILABLE (recoverable = true)
 */
object PlaybackErrorClassifier {

    private val GEO_KEYWORD_REGEX = Regex(
        pattern = "(?:^|[^a-z])geo(?:[^a-z]|$)|geoblock|georestricted|region|country|territory|not available in your|blocked in your",
        options = setOf(RegexOption.IGNORE_CASE),
    )

    private val AUTH_KEYWORD_REGEX = Regex(
        pattern = "login|unauthorized|subscription|paywall|entitlement|token required|sign in",
        options = setOf(RegexOption.IGNORE_CASE),
    )

    private val URL_REGEX = Regex("https?://[^\\s\"'<>]+", RegexOption.IGNORE_CASE)
    private val QUERY_SECRET_REGEX = Regex("([?&])(token|sig|signature|key|auth|access_token)=[^&\\s]*", RegexOption.IGNORE_CASE)
    private val INLINE_AUTH_REGEX = Regex("\\bauthorization\\s*[:=]\\s*(?:(?:bearer|basic)\\s+)?[^\\s,;]+", RegexOption.IGNORE_CASE)
    private val INLINE_SCHEME_REGEX = Regex("\\b(bearer|basic)\\s+[^\\s,;]+", RegexOption.IGNORE_CASE)
    private val INLINE_TOKEN_REGEX = Regex("\\b(token|sig|signature|access_token)\\s*[:=]\\s*[^\\s,;]+", RegexOption.IGNORE_CASE)
    private val WHITESPACE_REGEX = Regex("\\s+")

    private val IGNORED_HEADERS = setOf("cookie", "set-cookie", "authorization", "proxy-authorization")

    private const val MAX_RAW_REASON_LENGTH = 240
    private const val MAX_SEARCH_SNIPPET_LENGTH = 2048

    fun hasGeoKeyword(text: String): Boolean = text.isNotEmpty() && GEO_KEYWORD_REGEX.containsMatchIn(text)

    fun hasAuthKeyword(text: String): Boolean = text.isNotEmpty() && AUTH_KEYWORD_REGEX.containsMatchIn(text)

    fun sanitizeRawReason(raw: String?): String? {
        if (raw.isNullOrBlank()) return null
        var cleaned = raw.trim()
        cleaned = URL_REGEX.replace(cleaned) { match ->
            try {
                val uri = URI(match.value)
                val scheme = uri.scheme ?: return@replace match.value.substringBefore('?').substringBefore('#')
                val host = uri.host ?: return@replace match.value.substringBefore('?').substringBefore('#')
                val port = if (uri.port != -1) ":${uri.port}" else ""
                val path = uri.rawPath.orEmpty()
                "$scheme://$host$port$path"
            } catch (_: Exception) {
                match.value.substringBefore('?').substringBefore('#')
            }
        }
        cleaned = QUERY_SECRET_REGEX.replace(cleaned, "$1$2=[redacted]")
        cleaned = INLINE_AUTH_REGEX.replace(cleaned, "authorization=[redacted]")
        cleaned = INLINE_SCHEME_REGEX.replace(cleaned, "$1 [redacted]")
        cleaned = INLINE_TOKEN_REGEX.replace(cleaned, "$1=[redacted]")
        cleaned = WHITESPACE_REGEX.replace(cleaned, " ").trim()
        if (cleaned.isEmpty()) return null
        return if (cleaned.length > MAX_RAW_REASON_LENGTH) {
            cleaned.substring(0, MAX_RAW_REASON_LENGTH) + "…"
        } else {
            cleaned
        }
    }

    fun classifyHttpError(
        statusCode: Int,
        headers: Map<String, List<String>> = emptyMap(),
        responseBodySnippet: String? = null,
        detailMessage: String? = null,
    ): ClassifiedPlaybackError {
        val normalizedHeaders = LinkedHashMap<String, List<String>>()
        for ((key, value) in headers) {
            val lower = key.lowercase(Locale.US)
            normalizedHeaders[lower] = value
        }

        val wwwAuthenticate = normalizedHeaders["www-authenticate"]
            ?.joinToString("; ")
            ?.trim()
            .orEmpty()

        val safeHeaderText = normalizedHeaders.entries
            .filter { (key, _) -> key !in IGNORED_HEADERS }
            .joinToString("\n") { (key, values) -> "$key: ${values.joinToString(", ")}" }
            .take(MAX_SEARCH_SNIPPET_LENGTH)

        val bodyPart = responseBodySnippet?.take(MAX_SEARCH_SNIPPET_LENGTH).orEmpty()
        val detailPart = detailMessage.orEmpty()

        val searchText = listOf(bodyPart, detailPart, safeHeaderText)
            .filter { it.isNotBlank() }
            .joinToString(" ")

        val rawReason = sanitizeRawReason(
            listOf(detailPart, bodyPart)
                .filter { it.isNotBlank() }
                .joinToString(" | "),
        )

        return when {
            statusCode == 401 -> ClassifiedPlaybackError(
                code = "AUTH_REQUIRED",
                message = "Autenticação exigida pelo servidor (HTTP 401).",
                recoverable = false,
                httpStatus = 401,
                suggestion = "Verifique sua autorização no provedor ou acesse pelo serviço oficial.",
                rawReason = rawReason,
            )

            statusCode == 451 || (statusCode == 403 && hasGeoKeyword(searchText)) -> ClassifiedPlaybackError(
                code = "GEO_BLOCKED",
                message = "Transmissão com restrição regional no servidor de origem.",
                recoverable = false,
                httpStatus = statusCode,
                suggestion = "Este conteúdo não está disponível para a sua região segundo o servidor de origem.",
                rawReason = rawReason,
            )

            statusCode == 403 && (wwwAuthenticate.isNotEmpty() || hasAuthKeyword(searchText)) -> ClassifiedPlaybackError(
                code = "AUTH_REQUIRED",
                message = "Autenticação exigida pelo servidor (HTTP 403).",
                recoverable = false,
                httpStatus = 403,
                suggestion = "Verifique sua autorização no provedor ou acesse pelo serviço oficial.",
                rawReason = rawReason,
            )

            statusCode == 403 -> ClassifiedPlaybackError(
                code = "ACCESS_DENIED",
                message = "Acesso recusado pelo servidor de origem (HTTP 403). Isso não comprova exigência de assinatura.",
                recoverable = false,
                httpStatus = 403,
                suggestion = "O servidor recusou a solicitação (CDN/WAF/referer/hotlink). Tente abrir no portal oficial da emissora.",
                rawReason = rawReason,
            )

            statusCode == 404 || statusCode == 410 || statusCode >= 500 -> ClassifiedPlaybackError(
                code = "SOURCE_UNAVAILABLE",
                message = "Transmissão indisponível no servidor de origem (HTTP $statusCode).",
                recoverable = true,
                httpStatus = statusCode,
                suggestion = "O sinal pode estar temporariamente fora do ar. Tente novamente em instantes.",
                rawReason = rawReason,
            )

            else -> ClassifiedPlaybackError(
                code = "SOURCE_UNAVAILABLE",
                message = "Servidor de origem recusou a transmissão (HTTP $statusCode).",
                recoverable = true,
                httpStatus = statusCode,
                suggestion = "Verifique a origem ou tente novamente em instantes.",
                rawReason = rawReason,
            )
        }
    }
}
