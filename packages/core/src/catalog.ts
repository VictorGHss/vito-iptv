import type { ApprovedChannelOrigin, MediaStreamRef } from '../../platform-ports/src/index.js';

export interface CatalogChannel extends MediaStreamRef {
  readonly category: string;
  readonly region: string;
  readonly quality: string;
  readonly allowedOrigins: readonly string[];
  readonly sourceRepo: string;
}

export interface CatalogDocument {
  readonly version: string;
  readonly source: string;
  readonly channels: readonly CatalogChannel[];
}

/** Converte o catálogo curado na allowlist exigida pelo plugin nativo VitoMedia3. */
export function buildApprovedOrigins(channels: readonly CatalogChannel[]): ApprovedChannelOrigin[] {
  return channels.map((ch) => ({
    channelId: ch.channelId,
    allowedOrigins: ch.allowedOrigins,
  }));
}

export function extractCategories(channels: readonly CatalogChannel[]): string[] {
  const seen = new Set<string>();
  for (const ch of channels) {
    seen.add(ch.category);
  }
  return ['Todos', ...Array.from(seen)];
}
