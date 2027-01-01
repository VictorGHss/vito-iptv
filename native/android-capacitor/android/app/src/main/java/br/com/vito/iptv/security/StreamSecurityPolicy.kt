package br.com.vito.iptv.security

import java.net.URI
import java.util.Locale

/**
 * Regra de origem aprovada associada a um channelId do catálogo oficial.
 */
data class ApprovedOriginRule(
    val channelId: String,
    val allowedOrigins: Set<String>,
    val allowedPathPrefixes: Set<String> = emptySet(),
)

/**
 * Códigos de erro alinhados ao contrato PlayerErrorCode de packages/platform-ports.
 */
enum class SecurityErrorCode {
    INVALID_URL,
    CLEARTEXT_BLOCKED,
    UNAUTHORIZED_ORIGIN,
    REDIRECT_BLOCKED,
}

sealed class UrlValidationResult {
    data class Allowed(val normalizedUrl: String, val origin: String) : UrlValidationResult()
    data class Rejected(val code: SecurityErrorCode, val reason: String) : UrlValidationResult()
}

/**
 * Política de segurança nativa para validação de URLs de mídia, origens aprovadas,
 * redirecionamentos, URLs subordinadas de manifesto HLS e sanitização de logs.
 */
class StreamSecurityPolicy(
    private val allowDebugLoopback: Boolean = false,
) {
    private val approvedByChannel = HashMap<String, ApprovedOriginRule>()

    @Synchronized
    fun replaceCatalog(rules: List<ApprovedOriginRule>): Int {
        approvedByChannel.clear()
        for (rule in rules) {
            val id = rule.channelId.trim()
            if (id.isEmpty()) continue
            val normalizedOrigins = rule.allowedOrigins
                .mapNotNull { normalizeOrigin(it) }
                .toSet()
            if (normalizedOrigins.isEmpty()) continue
            val prefixes = rule.allowedPathPrefixes
                .map { it.trim() }
                .filter { it.startsWith("/") }
                .toSet()
            approvedByChannel[id] = ApprovedOriginRule(id, normalizedOrigins, prefixes)
        }
        return approvedByChannel.size
    }

    @Synchronized
    fun hasChannel(channelId: String): Boolean = approvedByChannel.containsKey(channelId.trim())

    @Synchronized
    fun validateInitialUrl(channelId: String, rawUrl: String): UrlValidationResult {
        return validateInternal(channelId, rawUrl, isSubordinateOrRedirect = false)
    }

    @Synchronized
    fun validateRedirectOrSubordinateUrl(channelId: String, rawUrl: String): UrlValidationResult {
        return validateInternal(channelId, rawUrl, isSubordinateOrRedirect = true)
    }

    private fun validateInternal(
        channelId: String,
        rawUrl: String,
        isSubordinateOrRedirect: Boolean,
    ): UrlValidationResult {
        val trimmedId = channelId.trim()
        val trimmedUrl = rawUrl.trim()
        if (trimmedId.isEmpty() || trimmedUrl.isEmpty()) {
            return UrlValidationResult.Rejected(
                SecurityErrorCode.INVALID_URL,
                "channelId ou URL de transmissão ausente.",
            )
        }

        val uri = try {
            URI(trimmedUrl)
        } catch (_: Exception) {
            return UrlValidationResult.Rejected(
                SecurityErrorCode.INVALID_URL,
                "Sintaxe de URL inválida.",
            )
        }

        val scheme = uri.scheme?.lowercase(Locale.US)
        val host = uri.host?.lowercase(Locale.US)
        if (scheme == null || host.isNullOrBlank()) {
            return UrlValidationResult.Rejected(
                SecurityErrorCode.INVALID_URL,
                "URL sem esquema ou host válido.",
            )
        }

        if (scheme != "https" && scheme != "http") {
            return UrlValidationResult.Rejected(
                SecurityErrorCode.INVALID_URL,
                "Esquema não permitido: $scheme.",
            )
        }

        if (scheme == "http") {
            val isLoopback = host == "127.0.0.1" || host == "localhost" || host == "10.0.2.2"
            if (!allowDebugLoopback || !isLoopback) {
                return UrlValidationResult.Rejected(
                    SecurityErrorCode.CLEARTEXT_BLOCKED,
                    "Tráfego HTTP em texto plano bloqueado pela política de segurança.",
                )
            }
        }

        val rule = approvedByChannel[trimmedId]
            ?: return UrlValidationResult.Rejected(
                SecurityErrorCode.UNAUTHORIZED_ORIGIN,
                "Canal '$trimmedId' não consta na allowlist de origens aprovadas.",
            )

        val origin = buildOrigin(scheme, host, uri.port)
        if (!rule.allowedOrigins.contains(origin)) {
            val errorCode = if (isSubordinateOrRedirect) {
                SecurityErrorCode.REDIRECT_BLOCKED
            } else {
                SecurityErrorCode.UNAUTHORIZED_ORIGIN
            }
            return UrlValidationResult.Rejected(
                errorCode,
                "Origem não autorizada para o canal '$trimmedId'.",
            )
        }

        if (rule.allowedPathPrefixes.isNotEmpty()) {
            val path = uri.rawPath ?: "/"
            val pathAllowed = rule.allowedPathPrefixes.any { prefix -> path.startsWith(prefix) }
            if (!pathAllowed) {
                val errorCode = if (isSubordinateOrRedirect) {
                    SecurityErrorCode.REDIRECT_BLOCKED
                } else {
                    SecurityErrorCode.UNAUTHORIZED_ORIGIN
                }
                return UrlValidationResult.Rejected(
                    errorCode,
                    "Caminho fora dos prefixos aprovados para o canal '$trimmedId'.",
                )
            }
        }

        return UrlValidationResult.Allowed(trimmedUrl, origin)
    }

    companion object {
        fun normalizeOrigin(rawOrigin: String): String? {
            return try {
                val uri = URI(rawOrigin.trim())
                val scheme = uri.scheme?.lowercase(Locale.US) ?: return null
                val host = uri.host?.lowercase(Locale.US) ?: return null
                if (scheme != "https" && scheme != "http") return null
                buildOrigin(scheme, host, uri.port)
            } catch (_: Exception) {
                null
            }
        }

        private fun buildOrigin(scheme: String, host: String, port: Int): String {
            val isDefaultPort = (scheme == "https" && port == 443) || (scheme == "http" && port == 80) || port == -1
            return if (isDefaultPort) "$scheme://$host" else "$scheme://$host:$port"
        }

        /** Remove query strings, fragmentos e credenciais antes de gravar qualquer log. */
        fun sanitizeForLog(rawUrl: String): String {
            return try {
                val uri = URI(rawUrl.trim())
                val scheme = uri.scheme ?: "unknown"
                val host = uri.host ?: "unknown"
                val portPart = if (uri.port != -1) ":${uri.port}" else ""
                val path = uri.rawPath ?: ""
                "$scheme://$host$portPart$path"
            } catch (_: Exception) {
                "<invalid-url>"
            }
        }
    }
}
