import type {
  CatalogChannel,
  CatalogItem,
  CatalogRegionScope,
  MediaKind,
} from '../../../../packages/core/src/index.js';
import type { PlayerErrorCode } from '../../../../packages/platform-ports/src/index.js';

export type AppSection =
  | 'home'
  | 'live'
  | 'movies'
  | 'series'
  | 'anime'
  | 'search'
  | 'favorites'
  | 'history'
  | 'addons'
  | 'playlists'
  | 'settings';

export type WorkspaceTab = AppSection;

export type AccessFilter =
  | 'all'
  | 'playable'
  | 'official_link'
  | 'subscription_required'
  | 'pending_or_unavailable';

export function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function formatDurationMs(ms: number | null | undefined): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return '00:00';
  const totalSec = Math.floor(ms / 1000);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  return `${pad(minutes)}:${pad(seconds)}`;
}

export function formatRelativeTime(iso: string): string {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return '';
  const diffMin = Math.floor((Date.now() - time) / 60_000);
  if (diffMin < 1) return 'agora';
  if (diffMin < 60) return `há ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `há ${diffHours} h`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'ontem';
  if (diffDays < 30) return `há ${diffDays} dias`;
  try {
    return new Date(time).toLocaleDateString('pt-BR');
  } catch {
    return '';
  }
}

export function buildTitleInitials(title: string): string {
  const clean = title
    .replace(/[()[\]{}•:/_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return 'VI';
  const parts = clean.split(' ').filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
}

export function getItemBadge(
  item: CatalogItem,
): { label: string; accent: boolean; tone?: 'live' | 'verified' | 'info' | 'muted' } {
  if (item.healthStatus === 'verified_playback' && item.isPlayableInApp) {
    return { label: 'Verificado', accent: true, tone: 'verified' };
  }
  if (item.providerKind === 'addon') {
    if (item.kind === 'anime') return { label: 'Anime', accent: true, tone: 'info' };
    if (item.kind === 'series') return { label: 'Série', accent: true, tone: 'info' };
    if (item.kind === 'movie') return { label: 'Filme', accent: true, tone: 'info' };
    return { label: 'Addon', accent: true, tone: 'info' };
  }
  switch (item.accessStatus) {
    case 'approved_direct':
      return item.kind === 'live'
        ? { label: 'Ao vivo', accent: true, tone: 'live' }
        : { label: getKindLabel(item.kind), accent: true, tone: 'info' };
    case 'approved_embed':
      return { label: 'Player oficial', accent: true, tone: 'info' };
    case 'user_playlist':
      return { label: 'Minha lista', accent: true, tone: 'info' };
    case 'subscription_required':
      return { label: 'Assinatura', accent: false, tone: 'muted' };
    case 'official_link':
      return { label: 'Site oficial', accent: false, tone: 'muted' };
    case 'pending_review':
      return { label: 'Em revisão', accent: false, tone: 'muted' };
    case 'unavailable':
      return { label: 'Indisponível', accent: false, tone: 'muted' };
  }
}

export function getItemPrimaryCta(item: CatalogItem, isActive: boolean): string {
  if (item.providerKind === 'addon') {
    return isActive ? 'Reproduzindo' : 'Ver detalhes';
  }
  switch (item.accessStatus) {
    case 'approved_direct':
      return isActive ? 'Reproduzindo' : 'Assistir';
    case 'approved_embed':
      return 'Player oficial';
    case 'user_playlist':
      return isActive ? 'Reproduzindo' : 'Reproduzir';
    case 'official_link':
      return 'Site oficial';
    case 'subscription_required':
      return 'Serviço oficial';
    case 'pending_review':
      return 'Ver portal';
    case 'unavailable':
      return 'Ver status';
  }
}

export function getKindLabel(kind: MediaKind): string {
  switch (kind) {
    case 'live':
      return 'Ao vivo';
    case 'movie':
      return 'Filme';
    case 'series':
      return 'Série';
    case 'anime':
      return 'Anime';
  }
}

export function getRegionScopeLabel(scope: CatalogRegionScope): string {
  switch (scope) {
    case 'br_pt':
      return 'Brasil';
    case 'international':
      return 'Global';
    case 'all':
      return 'Todos';
  }
}

export function getChannelFavoriteKey(item: CatalogItem): string {
  return item.channel?.channelId ?? item.id;
}

export function catalogChannelStatusLabels(ch: CatalogChannel): {
  tech: string;
  auth: string;
  authz: string;
} {
  const techMap: Record<CatalogChannel['technicalStatus'], string> = {
    online: 'Online',
    offline: 'Offline',
    cors_blocked: 'CORS Web',
    codec_unsupported: 'Codec',
    unknown: 'Sob demanda',
  };
  const authMap: Record<CatalogChannel['authStatus'], string> = {
    none: 'Livre',
    login_required: 'Login',
    subscription_required: 'Assinatura',
    drm_protected: 'DRM',
  };
  const authzMap: Record<CatalogChannel['authorizationStatus'], string> = {
    authorized_public: 'Pública/Aberta',
    user_provided: 'Declarada pelo usuário',
    official_portal_only: 'Portal oficial',
    restricted: 'Restrita',
  };
  return {
    tech: techMap[ch.technicalStatus],
    auth: authMap[ch.authStatus],
    authz: authzMap[ch.authorizationStatus],
  };
}

export interface PlayerErrorGuidance {
  readonly title: string;
  readonly summary: string;
  readonly suggestion: string;
}

export const PLAYER_ERROR_GUIDANCE: Record<PlayerErrorCode, PlayerErrorGuidance> = {
  INVALID_URL: {
    title: 'Endereço inválido',
    summary: 'O link desta transmissão não pôde ser interpretado.',
    suggestion: 'Verifique a URL da playlist ou escolha outro canal.',
  },
  CLEARTEXT_BLOCKED: {
    title: 'Conexão insegura bloqueada',
    summary: 'Por segurança, apenas transmissões via HTTPS são permitidas.',
    suggestion: 'Use uma fonte HTTPS oficial ou abra o portal da emissora.',
  },
  PRIVATE_NETWORK_BLOCKED: {
    title: 'Endereço local bloqueado',
    summary: 'Links de rede interna ou loopback não são permitidos.',
    suggestion: 'Utilize um endereço público HTTPS autorizado.',
  },
  UNAUTHORIZED_ORIGIN: {
    title: 'Origem não autorizada',
    summary: 'Este servidor não está na lista de origens permitidas do catálogo.',
    suggestion: 'Abra o portal oficial ou importe sua própria lista autorizada.',
  },
  REDIRECT_BLOCKED: {
    title: 'Redirecionamento bloqueado',
    summary: 'A fonte tentou redirecionar para um destino não autorizado.',
    suggestion: 'Tente o site oficial da emissora ou outro canal.',
  },
  NETWORK_ERROR: {
    title: 'Falha de conexão',
    summary: 'Não foi possível carregar o sinal agora.',
    suggestion: 'Confira sua internet ou tente novamente em instantes.',
  },
  NETWORK_TIMEOUT: {
    title: 'Tempo de resposta esgotado',
    summary: 'O servidor da emissora demorou para responder.',
    suggestion: 'Toque em tentar novamente ou escolha outro canal.',
  },
  CORS_BLOCKED: {
    title: 'Bloqueio do navegador',
    summary: 'Este servidor não permite reprodução direta em navegadores web.',
    suggestion: 'Experimente abrir pelo site oficial ou pelo app Android.',
  },
  CODEC_UNSUPPORTED: {
    title: 'Codec não suportado',
    summary: 'Seu navegador não consegue decodificar o áudio ou vídeo deste sinal.',
    suggestion: 'Tente em outro navegador ou pelo aplicativo Android.',
  },
  FORMAT_UNSUPPORTED: {
    title: 'Formato não suportado',
    summary: 'O formato de streaming enviado não é compatível com este aparelho.',
    suggestion: 'Escolha outra fonte disponível ou abra o site oficial.',
  },
  AUTH_REQUIRED: {
    title: 'Autenticação necessária',
    summary: 'O servidor solicitou login ou sessão válida para este conteúdo.',
    suggestion: 'Acesse pelo portal ou aplicativo oficial do provedor.',
  },
  ACCESS_DENIED: {
    title: 'Acesso recusado pelo servidor',
    summary: 'Acesso recusado pelo servidor — não comprova exigência de assinatura.',
    suggestion: 'O link pode ter bloqueio temporário de origem, token expirado ou restrição de acesso. Tente novamente ou abra o site oficial.',
  },
  GEO_BLOCKED: {
    title: 'Indisponível na sua região',
    summary: 'A emissora restringe este sinal por localização geográfica.',
    suggestion: 'Verifique a disponibilidade no portal oficial da emissora.',
  },
  DRM_PROTECTED: {
    title: 'Conteúdo protegido por DRM',
    summary: 'Este sinal usa proteção digital suportada apenas pelo app oficial.',
    suggestion: 'Assista diretamente pelo site ou aplicativo da emissora.',
  },
  SOURCE_UNAVAILABLE: {
    title: 'Transmissão fora do ar',
    summary: 'O sinal não está disponível neste momento.',
    suggestion: 'Tente outro canal ao vivo ou volte mais tarde.',
  },
  PLAYBACK_ABORTED: {
    title: 'Reprodução interrompida',
    summary: 'O carregamento foi cancelado antes de iniciar o vídeo.',
    suggestion: 'Toque em tentar novamente para retomar o sinal.',
  },
  AUTOPLAY_BLOCKED: {
    title: 'Toque para iniciar o vídeo',
    summary: 'O navegador pausou o início automático para economizar som e dados.',
    suggestion: 'Toque no botão “Reproduzir agora” abaixo para começar.',
  },
  DECODER_INIT_FAILED: {
    title: 'Falha ao iniciar o vídeo',
    summary: 'Não foi possível preparar o decodificador neste dispositivo.',
    suggestion: 'Tente novamente ou ative o modo de economia nas configurações.',
  },
  AUDIO_FOCUS_DENIED: {
    title: 'Áudio ocupado',
    summary: 'Outro aplicativo está usando a saída de áudio neste momento.',
    suggestion: 'Pause o outro áudio e toque em tentar novamente.',
  },
  UNKNOWN: {
    title: 'Não foi possível reproduzir',
    summary: 'Ocorreu uma falha inesperada ao carregar este conteúdo.',
    suggestion: 'Toque em tentar novamente ou escolha outro título.',
  },
};

export const SECTION_LABELS: Record<AppSection, string> = {
  home: 'Início',
  live: 'TV ao Vivo',
  movies: 'Filmes',
  series: 'Séries',
  anime: 'Anime',
  search: 'Buscar',
  favorites: 'Favoritos',
  history: 'Histórico',
  addons: 'Addons',
  playlists: 'Minhas Listas',
  settings: 'Configurações',
};
