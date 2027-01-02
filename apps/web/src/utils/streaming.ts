import type { CatalogChannel, CatalogItem, MediaKind } from '../../../../packages/core/src/index.js';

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

export function getItemBadge(item: CatalogItem): { label: string; accent: boolean } {
  if (item.providerKind === 'addon') {
    if (item.kind === 'anime') return { label: 'ANIME • ADDON', accent: true };
    if (item.kind === 'series') return { label: 'SÉRIE • ADDON', accent: true };
    if (item.kind === 'movie') return { label: 'FILME • ADDON', accent: true };
    return { label: 'ADDON', accent: true };
  }
  switch (item.accessStatus) {
    case 'approved_direct':
      return {
        label: item.kind === 'movie' ? 'FILME' : item.kind === 'series' ? 'SÉRIE' : item.kind === 'anime' ? 'ANIME' : 'AO VIVO',
        accent: true,
      };
    case 'approved_embed':
      return { label: 'EMBED OFICIAL', accent: true };
    case 'user_playlist':
      return { label: 'LISTA', accent: true };
    case 'subscription_required':
      return { label: 'ASSINATURA', accent: false };
    case 'official_link':
      return { label: 'SITE OFICIAL', accent: false };
    case 'pending_review':
      return { label: 'EM REVISÃO', accent: false };
    case 'unavailable':
      return { label: 'INDISPONÍVEL', accent: false };
  }
}

export function getItemPrimaryCta(item: CatalogItem, isActive: boolean): string {
  if (item.providerKind === 'addon') {
    return isActive ? 'Reproduzindo' : 'Ver Detalhes';
  }
  switch (item.accessStatus) {
    case 'approved_direct':
      return isActive ? 'Reproduzindo' : 'Assistir Agora';
    case 'approved_embed':
      return 'Player Oficial';
    case 'user_playlist':
      return isActive ? 'Reproduzindo' : 'Reproduzir';
    case 'official_link':
      return 'Ver Site Oficial';
    case 'subscription_required':
      return 'Serviço Oficial';
    case 'pending_review':
      return 'Ver Portal';
    case 'unavailable':
      return 'Ver Status';
  }
}

export function getKindLabel(kind: MediaKind): string {
  switch (kind) {
    case 'live':
      return 'AO VIVO';
    case 'movie':
      return 'FILME';
    case 'series':
      return 'SÉRIE';
    case 'anime':
      return 'ANIME';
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
    user_provided: 'Declarada pelo Usuário',
    official_portal_only: 'Portal Oficial',
    restricted: 'Restrita',
  };
  return {
    tech: techMap[ch.technicalStatus],
    auth: authMap[ch.authStatus],
    authz: authzMap[ch.authorizationStatus],
  };
}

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
