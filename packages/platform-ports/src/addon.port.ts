/**
 * Contrato hexagonal de catálogo e resolução de streams compatível com o
 * Stremio Addon Protocol (HTTP JSON stateless sobre HTTPS).
 *
 * Não presume autorização de reprodução de terceiros: validação de segurança
 * (HTTPS, anti-SSRF, bloqueio de P2P/magnet e descarte de headers spoofados)
 * é responsabilidade do adaptador e da política de segurança.
 */

export type AddonContentType = 'movie' | 'series' | 'anime' | 'tv' | 'channel';

export interface AddonExtraDescriptor {
  readonly name: string;
  readonly isRequired?: boolean;
  readonly options?: readonly string[];
  readonly optionsLimit?: number;
}

export interface AddonCatalogDescriptor {
  readonly type: AddonContentType | string;
  readonly id: string;
  readonly name?: string;
  readonly extra?: readonly AddonExtraDescriptor[];
  readonly extraSupported?: readonly string[];
  readonly extraRequired?: readonly string[];
}

export interface AddonResourceDescriptor {
  readonly name: string;
  readonly types?: readonly string[];
  readonly idPrefixes?: readonly string[];
}

export interface AddonManifest {
  readonly id: string;
  readonly version: string;
  readonly name: string;
  readonly description?: string;
  readonly logo?: string | null;
  readonly background?: string | null;
  readonly types: readonly string[];
  readonly resources: readonly (string | AddonResourceDescriptor)[];
  readonly catalogs: readonly AddonCatalogDescriptor[];
  readonly idPrefixes?: readonly string[];
  readonly behaviorHints?: {
    readonly configurable?: boolean;
    readonly configurationRequired?: boolean;
    readonly adult?: boolean;
    readonly p2p?: boolean;
  };
}

export type AddonLoadState = 'idle' | 'loading' | 'ready' | 'error';

export type AddonErrorCode =
  | 'INVALID_URL'
  | 'INSECURE_PROTOCOL'
  | 'PRIVATE_HOST_BLOCKED'
  | 'CORS_BLOCKED'
  | 'NETWORK_TIMEOUT'
  | 'NETWORK_ERROR'
  | 'HTTP_ERROR'
  | 'INVALID_MANIFEST_SCHEMA'
  | 'INVALID_RESPONSE_SCHEMA'
  | 'CONSENT_REQUIRED'
  | 'P2P_STREAM_BLOCKED'
  | 'RESOURCE_NOT_SUPPORTED';

export interface AddonError {
  readonly code: AddonErrorCode;
  readonly message: string;
  readonly httpStatus?: number | null;
  readonly addonId?: string | null;
  readonly url?: string | null;
}

export interface InstalledAddonRecord {
  readonly id: string;
  readonly manifestUrl: string;
  readonly baseUrl: string;
  readonly manifest: AddonManifest;
  readonly enabled: boolean;
  readonly installedAt: string;
  readonly userAuthorizedAt: string;
  readonly lastCheckedAt?: string | null;
  readonly lastError?: AddonError | null;
  readonly isFixture?: boolean;
}

export interface AddonRequestOptions {
  readonly timeoutMs?: number;
  readonly signal?: AbortSignal;
  /** Exclusivo para testes automatizados locais (fixtures sintéticas). */
  readonly allowDebugLoopback?: boolean;
}

export interface AddonCatalogQuery {
  readonly type: AddonContentType | string;
  readonly catalogId: string;
  readonly search?: string;
  readonly genre?: string;
  readonly skip?: number;
}

export interface AddonMetaPreview {
  readonly id: string;
  readonly type: AddonContentType | string;
  readonly name: string;
  readonly poster?: string | null;
  readonly background?: string | null;
  readonly logo?: string | null;
  readonly description?: string | null;
  readonly releaseInfo?: string | null;
  readonly imdbRating?: string | null;
  readonly genres?: readonly string[];
  readonly runtime?: string | null;
}

export interface AddonVideoEpisode {
  readonly id: string;
  readonly title: string;
  readonly season?: number;
  readonly episode?: number;
  readonly overview?: string | null;
  readonly thumbnail?: string | null;
  readonly released?: string | null;
  readonly runtime?: string | null;
}

export interface AddonMetaDetail extends AddonMetaPreview {
  readonly cast?: readonly string[];
  readonly director?: readonly string[];
  readonly country?: string | null;
  readonly language?: string | null;
  readonly videos?: readonly AddonVideoEpisode[];
}

export interface AddonCatalogPage {
  readonly metas: readonly AddonMetaPreview[];
  readonly skip: number;
  readonly hasMore: boolean;
}

export interface AddonSubtitleRef {
  readonly id: string;
  readonly lang: string;
  readonly label?: string;
  readonly url: string;
}

export interface AddonStreamCandidate {
  readonly id: string;
  readonly name?: string;
  readonly description?: string;
  readonly url?: string | null;
  readonly externalUrl?: string | null;
  readonly ytId?: string | null;
  readonly mimeType?: 'application/x-mpegURL' | 'video/mp2t' | 'video/mp4' | 'video/webm' | null;
  readonly subtitles?: readonly AddonSubtitleRef[];
  readonly bingeGroup?: string | null;
  readonly notWebReady?: boolean;
  readonly ignoredProxyHeaders?: boolean;
  readonly blockedReason?: string | null;
}

export interface CatalogAddonPort {
  fetchManifest(manifestUrl: string, options?: AddonRequestOptions): Promise<AddonManifest>;
  getCatalog(
    addon: InstalledAddonRecord,
    query: AddonCatalogQuery,
    options?: AddonRequestOptions,
  ): Promise<AddonCatalogPage>;
  getMeta(
    addon: InstalledAddonRecord,
    type: AddonContentType | string,
    rawId: string,
    options?: AddonRequestOptions,
  ): Promise<AddonMetaDetail | null>;
  getStreams(
    addon: InstalledAddonRecord,
    type: AddonContentType | string,
    rawId: string,
    options?: AddonRequestOptions,
  ): Promise<readonly AddonStreamCandidate[]>;
}
