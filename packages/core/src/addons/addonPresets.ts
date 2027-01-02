/**
 * Referências oficiais de metadados/legendas/links (NÃO são addons de streaming de terceiros)
 * e documentação estrutural transparente sobre addons comunitários avaliados.
 *
 * Governança Vito IPTV R09:
 * - Zero addons de streaming não autorizados pré-instalados.
 * - Zero distribuição ou recomendação de fontes sem permissão comprovada.
 * - Qualquer addon externo exige consentimento explícito do usuário (`userAuthorized: true`).
 */

export interface OfficialAddonPreset {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly manifestUrl: string;
  readonly category: 'metadata' | 'official_links' | 'subtitles';
  readonly corsVerified: boolean;
  readonly httpStatusVerified: number;
  readonly verifiedAt: string;
  readonly permissionStatus: 'official_public_api';
  readonly consentRequired: true;
  readonly providesStreams: false;
}

export interface AuthorizedMediaSourceInfo {
  readonly id: string;
  readonly name: string;
  readonly licenseSummary: string;
  readonly role: 'vod_catalog' | 'metadata_only' | 'official_links' | 'subtitles';
  readonly integratedStatus: 'active' | 'optional_preset';
  readonly url: string;
  readonly notes: string;
}

export interface ProtocolReferenceAddonEvaluation {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly listingUrl: string;
  readonly developer: string;
  readonly language: string;
  readonly listedCategories: readonly string[];
  readonly evaluatedAt: string;
  readonly embedded: false;
  readonly recommended: false;
  readonly distributionAuthorized: false;
  readonly classification: 'structural_protocol_reference_only';
  readonly summary: string;
  readonly technicalMatrix: readonly {
    readonly feature: string;
    readonly compatibility: 'compatible' | 'partial' | 'blocked' | 'origin_dependent';
    readonly detail: string;
  }[];
}

export const OFFICIAL_ADDON_PRESETS: readonly OfficialAddonPreset[] = [
  {
    id: 'com.linvo.cinemeta',
    name: 'Cinemeta (Oficial Stremio)',
    description:
      'Catálogo e metadados oficiais de filmes e séries (sinopses, capas e episódios). Não fornece streams de vídeo.',
    manifestUrl: 'https://v3-cinemeta.strem.io/manifest.json',
    category: 'metadata',
    corsVerified: true,
    httpStatusVerified: 200,
    verifiedAt: '2027-01-02',
    permissionStatus: 'official_public_api',
    consentRequired: true,
    providesStreams: false,
  },
  {
    id: 'com.stremio.watchhub',
    name: 'WatchHub (Oficial Stremio)',
    description:
      'Links oficiais para serviços licenciados onde cada obra está disponível. Não hospeda nem retransmite mídia.',
    manifestUrl: 'https://watchhub.strem.io/manifest.json',
    category: 'official_links',
    corsVerified: true,
    httpStatusVerified: 200,
    verifiedAt: '2027-01-02',
    permissionStatus: 'official_public_api',
    consentRequired: true,
    providesStreams: false,
  },
  {
    id: 'org.stremio.opensubtitlesv3',
    name: 'OpenSubtitles v3 (Legendas)',
    description:
      'Serviço oficial de legendas públicas compatível com o protocolo Stremio. Apenas arquivos de legenda HTTPS.',
    manifestUrl: 'https://opensubtitles-v3.strem.io/manifest.json',
    category: 'subtitles',
    corsVerified: true,
    httpStatusVerified: 200,
    verifiedAt: '2027-01-02',
    permissionStatus: 'official_public_api',
    consentRequired: true,
    providesStreams: false,
  },
];

export const AUTHORIZED_MEDIA_SOURCES_SUMMARY: readonly AuthorizedMediaSourceInfo[] = [
  {
    id: 'internet-archive-pd',
    name: 'Internet Archive (Domínio Público / CC)',
    licenseSummary: 'Domínio Público, CC0 1.0 e CC-BY',
    role: 'vod_catalog',
    integratedStatus: 'active',
    url: 'https://archive.org/details/movies',
    notes:
      'Filmes clássicos, séries históricas, animações e documentários NASA/Prelinger reproduzidos diretamente via HTTPS.',
  },
  {
    id: 'blender-open-movies',
    name: 'Blender Studio Open Movies',
    licenseSummary: 'CC-BY 3.0 / CC-BY 4.0',
    role: 'vod_catalog',
    integratedStatus: 'active',
    url: 'https://studio.blender.org/films/',
    notes:
      'Curtas e filmes abertos oficiais da Blender Foundation (Big Buck Bunny, Sintel, Tears of Steel, Elephants Dream, Cosmos Laundromat e Caminandes).',
  },
  {
    id: 'cinemeta-official',
    name: 'Cinemeta (Stremio Oficial)',
    licenseSummary: 'Metadados públicos oficiais',
    role: 'metadata_only',
    integratedStatus: 'optional_preset',
    url: 'https://v3-cinemeta.strem.io/manifest.json',
    notes: 'Fornece apenas catálogos e metadados; instalação opcional mediante consentimento.',
  },
  {
    id: 'watchhub-official',
    name: 'WatchHub (Stremio Oficial)',
    licenseSummary: 'Links para plataformas oficiais',
    role: 'official_links',
    integratedStatus: 'optional_preset',
    url: 'https://watchhub.strem.io/manifest.json',
    notes: 'Redireciona para provedores licenciados; instalação opcional mediante consentimento.',
  },
  {
    id: 'opensubtitles-v3',
    name: 'OpenSubtitles v3',
    licenseSummary: 'Legendas externas HTTPS',
    role: 'subtitles',
    integratedStatus: 'optional_preset',
    url: 'https://opensubtitles-v3.strem.io/manifest.json',
    notes: 'Consulta de legendas sem streams de vídeo; instalação opcional mediante consentimento.',
  },
];

export const FENIXFLIX_PROTOCOL_EVALUATION: ProtocolReferenceAddonEvaluation = {
  id: 'fenixflix-reference',
  name: 'FenixFlix',
  version: '1.3.3',
  listingUrl: 'https://stremio-addons.net/addons/fenixflix',
  developer: 'Desconhecido (submetido por "onomed")',
  language: 'Português (Brasil)',
  listedCategories: [
    'movies',
    'tv shows',
    'anime',
    'asian drama',
    'bollywood',
    'http streams',
    'subtitles',
  ],
  evaluatedAt: '2027-01-02',
  embedded: false,
  recommended: false,
  distributionAuthorized: false,
  classification: 'structural_protocol_reference_only',
  summary:
    'Listagem comunitária avaliada apenas como referência técnica do protocolo HTTP JSON do Stremio. Não possui permissão comprovada de distribuição nem desenvolvedor verificado; portanto NÃO é embutido, pré-configurado nem recomendado pelo Vito IPTV.',
  technicalMatrix: [
    {
      feature: 'Protocolo HTTP JSON (manifest / catalog / meta / stream)',
      compatibility: 'compatible',
      detail: 'Estruturalmente suportado pelo adaptador stateless em packages/core/src/addons/.',
    },
    {
      feature: 'Prefixos de configuração (/{config}/manifest.json)',
      compatibility: 'compatible',
      detail: 'normalizeAndValidateManifestUrl preserva segmentos de configuração no baseUrl.',
    },
    {
      feature: 'Tipos PT-BR (movie, series, anime, novelas, doramas)',
      compatibility: 'compatible',
      detail: 'normalizeAddonKind mapeia novelas/doramas/asian drama para series e anime/animes para anime.',
    },
    {
      feature: 'Streams HTTP diretos',
      compatibility: 'partial',
      detail: 'Apenas URLs HTTPS públicas são aceitas; endpoints HTTP cleartext são bloqueados (INSECURE_PROTOCOL).',
    },
    {
      feature: 'behaviorHints.proxyHeaders',
      compatibility: 'blocked',
      detail: 'Cabeçalhos arbitrários (Cookie, Authorization, Referer) são descartados automaticamente.',
    },
    {
      feature: 'Fontes P2P / magnet / torrent',
      compatibility: 'blocked',
      detail: 'Bloqueadas por política (P2P_TORRENT_BLOCKED / P2P_STREAM_BLOCKED).',
    },
    {
      feature: 'CORS em navegadores Web',
      compatibility: 'origin_dependent',
      detail: 'Depende dos cabeçalhos CORS enviados pelo servidor remoto; na ausência, reporta CORS_BLOCKED.',
    },
  ],
};

export const THIRD_PARTY_PROTOCOL_REFERENCES: readonly ProtocolReferenceAddonEvaluation[] = [
  FENIXFLIX_PROTOCOL_EVALUATION,
];
