import type {
  AddonCatalogPage,
  AddonCatalogQuery,
  AddonContentType,
  AddonManifest,
  AddonMetaDetail,
  AddonMetaPreview,
  AddonRequestOptions,
  AddonStreamCandidate,
  CatalogAddonPort,
  InstalledAddonRecord,
} from '../../../platform-ports/src/index.js';
import { normalizeManifestUrlInput } from './addonSecurityPolicy.js';
import {
  createStremioAddonAdapter,
  StremioAddonAdapterError,
  type StremioAddonAdapterOptions,
} from './stremioAddonAdapter.js';

const FIXTURE_BASE_URL = 'https://fixtures.vito-iptv.example/public-domain';
const FIXTURE_MANIFEST_URL = `${FIXTURE_BASE_URL}/manifest.json`;
const SAMPLE_MUX_HLS_URL = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';
const ARCHIVE_MOVIES_PORTAL = 'https://archive.org/details/movies';
const FIXTURE_TIMESTAMP = '2027-01-01T00:00:00.000Z';

const SAMPLE_ADDON_MANIFEST: AddonManifest = {
  id: 'br.vito.public-domain-fixture',
  version: '1.0.0',
  name: 'Vito Amostras Abertas (Fixture)',
  description:
    'Catálogo sintético e de domínio público para validação técnica do motor Stremio sem conteúdo protegido de terceiros.',
  logo: null,
  background: null,
  types: ['movie', 'series', 'anime'],
  resources: [
    'catalog',
    {
      name: 'meta',
      types: ['movie', 'series', 'anime'],
      idPrefixes: ['vito-pd:', 'vito-ser:', 'vito-ani:'],
    },
    {
      name: 'stream',
      types: ['movie', 'series', 'anime'],
      idPrefixes: ['vito-pd:', 'vito-ser:', 'vito-ani:'],
    },
  ],
  catalogs: [
    {
      type: 'movie',
      id: 'pd-classics',
      name: 'Clássicos em Domínio Público',
      extra: [
        { name: 'search' },
        { name: 'genre', options: ['Ficção Científica', 'Terror', 'Mistério'] },
        { name: 'skip' },
      ],
    },
    {
      type: 'series',
      id: 'vito-originals-series',
      name: 'Séries Sintéticas Originais',
      extra: [
        { name: 'search' },
        { name: 'genre', options: ['Mistério', 'Drama', 'Ficção Científica'] },
        { name: 'skip' },
      ],
    },
    {
      type: 'anime',
      id: 'vito-originals-anime',
      name: 'Animes Sintéticos Originais',
      extra: [
        { name: 'search' },
        { name: 'genre', options: ['Ficção Científica', 'Aventura'] },
        { name: 'skip' },
      ],
    },
  ],
  idPrefixes: ['vito-pd:', 'vito-ser:', 'vito-ani:'],
  behaviorHints: {
    configurable: false,
    p2p: false,
  },
};

export const SAMPLE_PUBLIC_DOMAIN_ADDON: InstalledAddonRecord = {
  id: SAMPLE_ADDON_MANIFEST.id,
  manifestUrl: FIXTURE_MANIFEST_URL,
  baseUrl: FIXTURE_BASE_URL,
  manifest: SAMPLE_ADDON_MANIFEST,
  enabled: true,
  installedAt: FIXTURE_TIMESTAMP,
  userAuthorizedAt: FIXTURE_TIMESTAMP,
  lastCheckedAt: FIXTURE_TIMESTAMP,
  lastError: null,
  isFixture: true,
};

export const SAMPLE_ADDON_CATALOG_ITEMS: readonly AddonMetaPreview[] = [
  {
    id: 'vito-pd:viagem-a-lua-1902',
    type: 'movie',
    name: 'Viagem à Lua (1902)',
    poster: null,
    background: null,
    logo: null,
    description:
      'Metadados de referência de obra clássica em domínio público. A reprodução usa apenas amostra técnica HLS de QA ou portal oficial de arquivo aberto.',
    releaseInfo: '1902',
    genres: ['Ficção Científica'],
    runtime: '14 min',
  },
  {
    id: 'vito-pd:nosferatu-1922',
    type: 'movie',
    name: 'Nosferatu (1922)',
    poster: null,
    background: null,
    logo: null,
    description:
      'Metadados de referência de obra expressionista em domínio público. Inclui link oficial para acervo aberto e amostra técnica HLS.',
    releaseInfo: '1922',
    genres: ['Terror'],
    runtime: '94 min',
  },
  {
    id: 'vito-pd:caligari-1920',
    type: 'movie',
    name: 'O Gabinete do Dr. Caligari (1920)',
    poster: null,
    background: null,
    logo: null,
    description:
      'Referência clássica do cinema silencioso em domínio público para testes de catálogo, busca e detalhes sem mídia protegida.',
    releaseInfo: '1920',
    genres: ['Mistério'],
    runtime: '77 min',
  },
  {
    id: 'vito-ser:sinais-do-sul',
    type: 'series',
    name: 'Sinais do Sul',
    poster: null,
    background: null,
    logo: null,
    description:
      'Série sintética original de QA: uma estação meteorológica no litoral capta transmissões periódicas de origem desconhecida.',
    releaseInfo: '2026',
    genres: ['Mistério', 'Drama'],
    runtime: '42 min',
  },
  {
    id: 'vito-ani:horizonte-ciano',
    type: 'anime',
    name: 'Horizonte Ciano',
    poster: null,
    background: null,
    logo: null,
    description:
      'Showcase sintético de anime de QA: jovens cartógrafos cruzam rotas aéreas sobre um oceano de nuvens luminosas.',
    releaseInfo: '2027',
    genres: ['Ficção Científica', 'Aventura'],
    runtime: '24 min',
  },
];

export const SAMPLE_ADDON_META_MAP: Readonly<Record<string, AddonMetaDetail>> = {
  'vito-pd:viagem-a-lua-1902': {
    ...SAMPLE_ADDON_CATALOG_ITEMS[0]!,
    country: 'FR',
    language: 'silent',
    director: ['Georges Méliès'],
  },
  'vito-pd:nosferatu-1922': {
    ...SAMPLE_ADDON_CATALOG_ITEMS[1]!,
    country: 'DE',
    language: 'silent',
    director: ['F. W. Murnau'],
  },
  'vito-pd:caligari-1920': {
    ...SAMPLE_ADDON_CATALOG_ITEMS[2]!,
    country: 'DE',
    language: 'silent',
    director: ['Robert Wiene'],
  },
  'vito-ser:sinais-do-sul': {
    ...SAMPLE_ADDON_CATALOG_ITEMS[3]!,
    country: 'BR',
    language: 'por',
    videos: [
      {
        id: 'vito-ser:sinais-do-sul:1:1',
        title: 'Frequência da Neblina',
        season: 1,
        episode: 1,
        overview: 'A equipe registra um pulso anômalo durante a madrugada de inverno.',
        released: '2026-03-01T00:00:00.000Z',
        runtime: '41 min',
      },
      {
        id: 'vito-ser:sinais-do-sul:1:2',
        title: 'Eco na Maré Baixa',
        season: 1,
        episode: 2,
        overview: 'O sinal se repete com coordenadas que apontam para um farol desativado.',
        released: '2026-03-08T00:00:00.000Z',
        runtime: '43 min',
      },
      {
        id: 'vito-ser:sinais-do-sul:2:1',
        title: 'Carta de Calibração',
        season: 2,
        episode: 1,
        overview: 'Um diário antigo revela transmissões idênticas décadas antes.',
        released: '2026-10-04T00:00:00.000Z',
        runtime: '44 min',
      },
      {
        id: 'vito-ser:sinais-do-sul:2:2',
        title: 'Última Janela Aberta',
        season: 2,
        episode: 2,
        overview: 'A estação tenta responder ao sinal antes da tempestade cortar a energia.',
        released: '2026-10-11T00:00:00.000Z',
        runtime: '46 min',
      },
    ],
  },
  'vito-ani:horizonte-ciano': {
    ...SAMPLE_ADDON_CATALOG_ITEMS[4]!,
    country: 'BR',
    language: 'por',
    videos: [
      {
        id: 'vito-ani:horizonte-ciano:1:1',
        title: 'Bússola de Vidro',
        season: 1,
        episode: 1,
        overview: 'Na primeira expedição aérea, a tripulação encontra uma ilha sem registro nos mapas.',
        released: '2027-01-01T00:00:00.000Z',
        runtime: '24 min',
      },
      {
        id: 'vito-ani:horizonte-ciano:1:2',
        title: 'Correntes de Alta Altitude',
        season: 1,
        episode: 2,
        overview: 'Uma mudança súbita de vento obriga os navegadores a atravessar o cinturão ciano.',
        released: '2027-01-08T00:00:00.000Z',
        runtime: '24 min',
      },
    ],
  },
};

function makeSampleStreams(idPrefix: string, includeArchiveLink: boolean): readonly AddonStreamCandidate[] {
  const streams: AddonStreamCandidate[] = [
    {
      id: `${idPrefix}-mux-hls`,
      name: 'Amostra Técnica HLS (Mux QA)',
      description: 'Stream HLS público de teste técnico (Big Buck Bunny / Mux QA) para validar reprodução.',
      url: SAMPLE_MUX_HLS_URL,
      externalUrl: null,
      ytId: null,
      mimeType: 'application/x-mpegURL',
      subtitles: [],
      bingeGroup: idPrefix.startsWith('vito-ser') || idPrefix.startsWith('vito-ani')
        ? idPrefix.split(':').slice(0, 2).join(':')
        : null,
      ignoredProxyHeaders: false,
      blockedReason: null,
    },
  ];
  if (includeArchiveLink) {
    streams.push({
      id: `${idPrefix}-archive-portal`,
      name: 'Acervo Aberto (Internet Archive)',
      description: 'Portal oficial para consulta de filmes em domínio público.',
      url: null,
      externalUrl: ARCHIVE_MOVIES_PORTAL,
      ytId: null,
      mimeType: null,
      subtitles: [],
      bingeGroup: null,
      ignoredProxyHeaders: false,
      blockedReason: null,
    });
  }
  return streams;
}

export const SAMPLE_ADDON_STREAMS_MAP: Readonly<Record<string, readonly AddonStreamCandidate[]>> = {
  'vito-pd:viagem-a-lua-1902': makeSampleStreams('vito-pd:viagem-a-lua-1902', true),
  'vito-pd:nosferatu-1922': makeSampleStreams('vito-pd:nosferatu-1922', true),
  'vito-pd:caligari-1920': makeSampleStreams('vito-pd:caligari-1920', true),
  'vito-ser:sinais-do-sul:1:1': makeSampleStreams('vito-ser:sinais-do-sul:1:1', false),
  'vito-ser:sinais-do-sul:1:2': makeSampleStreams('vito-ser:sinais-do-sul:1:2', false),
  'vito-ser:sinais-do-sul:2:1': makeSampleStreams('vito-ser:sinais-do-sul:2:1', false),
  'vito-ser:sinais-do-sul:2:2': makeSampleStreams('vito-ser:sinais-do-sul:2:2', false),
  'vito-ani:horizonte-ciano:1:1': makeSampleStreams('vito-ani:horizonte-ciano:1:1', false),
  'vito-ani:horizonte-ciano:1:2': makeSampleStreams('vito-ani:horizonte-ciano:1:2', false),
};

function isFixtureAddon(addon: InstalledAddonRecord): boolean {
  return addon.id === SAMPLE_PUBLIC_DOMAIN_ADDON.id || addon.isFixture === true;
}

function matchesFixtureManifestUrl(url: string): boolean {
  return normalizeManifestUrlInput(url).replace(/\/+$/, '') === FIXTURE_MANIFEST_URL;
}

/**
 * Adaptador sintético local 100% livre de direitos autorais de terceiros para QA e demonstração.
 */
export function createFixtureStremioAdapter(): CatalogAddonPort {
  return {
    async fetchManifest(manifestUrl: string): Promise<AddonManifest> {
      if (!matchesFixtureManifestUrl(manifestUrl)) {
        throw new StremioAddonAdapterError({
          code: 'HTTP_ERROR',
          message: 'Fixture de manifesto não encontrada.',
          httpStatus: 404,
          url: manifestUrl,
        });
      }
      return SAMPLE_PUBLIC_DOMAIN_ADDON.manifest;
    },

    async getCatalog(
      addon: InstalledAddonRecord,
      query: AddonCatalogQuery,
    ): Promise<AddonCatalogPage> {
      if (!isFixtureAddon(addon)) {
        return { metas: [], skip: query.skip ?? 0, hasMore: false };
      }

      let filtered = SAMPLE_ADDON_CATALOG_ITEMS.filter((item) => item.type === query.type);

      if (query.genre?.trim()) {
        const targetGenre = query.genre.trim().toLowerCase();
        filtered = filtered.filter((item) =>
          item.genres?.some((genre) => genre.toLowerCase() === targetGenre),
        );
      }

      if (query.search?.trim()) {
        const term = query.search.trim().toLowerCase();
        filtered = filtered.filter(
          (item) =>
            item.name.toLowerCase().includes(term) ||
            (item.description?.toLowerCase().includes(term) ?? false) ||
            (item.genres?.some((genre) => genre.toLowerCase().includes(term)) ?? false),
        );
      }

      const skip =
        typeof query.skip === 'number' && Number.isFinite(query.skip) && query.skip > 0
          ? Math.floor(query.skip)
          : 0;
      const pageSize = 20;
      const sliced = filtered.slice(skip, skip + pageSize);

      return {
        metas: sliced,
        skip,
        hasMore: skip + pageSize < filtered.length,
      };
    },

    async getMeta(
      addon: InstalledAddonRecord,
      type: AddonContentType | string,
      rawId: string,
    ): Promise<AddonMetaDetail | null> {
      if (!isFixtureAddon(addon)) return null;
      const detail = SAMPLE_ADDON_META_MAP[rawId];
      if (!detail || detail.type !== type) return null;
      return detail;
    },

    async getStreams(
      addon: InstalledAddonRecord,
      _type: AddonContentType | string,
      rawId: string,
    ): Promise<readonly AddonStreamCandidate[]> {
      if (!isFixtureAddon(addon)) return [];
      return SAMPLE_ADDON_STREAMS_MAP[rawId] ?? [];
    },
  };
}

/**
 * Roteia o addon fixture (`SAMPLE_PUBLIC_DOMAIN_ADDON`) para dados sintéticos locais
 * e todos os addons externos autorizados pelo usuário para `createStremioAddonAdapter`.
 */
export function createHybridStremioAdapter(
  baseOptions: StremioAddonAdapterOptions = {},
): CatalogAddonPort {
  const fixtureAdapter = createFixtureStremioAdapter();
  const networkAdapter = createStremioAddonAdapter(baseOptions);

  return {
    fetchManifest(manifestUrl: string, options?: AddonRequestOptions): Promise<AddonManifest> {
      if (matchesFixtureManifestUrl(manifestUrl)) {
        return fixtureAdapter.fetchManifest(manifestUrl, options);
      }
      return networkAdapter.fetchManifest(manifestUrl, options);
    },

    getCatalog(
      addon: InstalledAddonRecord,
      query: AddonCatalogQuery,
      options?: AddonRequestOptions,
    ): Promise<AddonCatalogPage> {
      if (isFixtureAddon(addon)) {
        return fixtureAdapter.getCatalog(addon, query, options);
      }
      return networkAdapter.getCatalog(addon, query, options);
    },

    getMeta(
      addon: InstalledAddonRecord,
      type: AddonContentType | string,
      rawId: string,
      options?: AddonRequestOptions,
    ): Promise<AddonMetaDetail | null> {
      if (isFixtureAddon(addon)) {
        return fixtureAdapter.getMeta(addon, type, rawId, options);
      }
      return networkAdapter.getMeta(addon, type, rawId, options);
    },

    getStreams(
      addon: InstalledAddonRecord,
      type: AddonContentType | string,
      rawId: string,
      options?: AddonRequestOptions,
    ): Promise<readonly AddonStreamCandidate[]> {
      if (isFixtureAddon(addon)) {
        return fixtureAdapter.getStreams(addon, type, rawId, options);
      }
      return networkAdapter.getStreams(addon, type, rawId, options);
    },
  };
}
