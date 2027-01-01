import { describe, expect, it } from 'vitest';
import catalogRaw from '../../../data/catalog.json';
import { buildApprovedOrigins, parseHttpsM3u, validateStreamUrl, type CatalogDocument } from '../src/index.js';

describe('Vito IPTV Core — Catálogo, Parser M3U e StreamGuard', () => {
  const catalog = catalogRaw as CatalogDocument;
  const allowlist = buildApprovedOrigins(catalog.channels);

  it('garante que todos os canais do catálogo curado utilizem HTTPS e possuam origem aprovada', () => {
    expect(catalog.channels.length).toBeGreaterThanOrEqual(5);
    for (const ch of catalog.channels) {
      expect(ch.streamUrl.startsWith('https://')).toBe(true);
      const res = validateStreamUrl(ch.channelId, ch.streamUrl, allowlist);
      expect(res.ok).toBe(true);
    }
  });

  it('bloqueia HTTP cleartext e origens não autorizadas', () => {
    const cleartext = validateStreamUrl('rede-minas', 'http://8hzcavccys.zoeweb.tv/live.m3u8', allowlist);
    expect(cleartext.ok).toBe(false);
    if (!cleartext.ok) expect(cleartext.error.code).toBe('CLEARTEXT_BLOCKED');

    const badOrigin = validateStreamUrl('rede-minas', 'https://evil.example.com/live.m3u8', allowlist);
    expect(badOrigin.ok).toBe(false);
    if (!badOrigin.ok) expect(badOrigin.error.code).toBe('UNAUTHORIZED_ORIGIN');
  });

  it('filtra apenas streams HTTPS no parser M3U rejeitando HTTP e URLs inválidas', () => {
    const sampleM3u = [
      '#EXTM3U',
      '#EXTINF:-1 group-title="Aberta",Canal Seguro',
      'https://cdn.seguro.com.br/live/index.m3u8',
      '#EXTINF:-1 group-title="Insegura",Canal Cleartext',
      'http://inseguro.com.br/live.m3u8',
      '#EXTINF:-1 group-title="Inválida",Canal Quebrado',
      'javascript:alert(1)',
    ].join('\n');

    const report = parseHttpsM3u(sampleM3u, 'unit-test');
    expect(report.accepted.length).toBe(1);
    expect(report.accepted[0].channelId).toBe('canal-seguro');
    expect(report.accepted[0].allowedOrigins).toEqual(['https://cdn.seguro.com.br']);
    expect(report.rejectedInsecureCount).toBe(1);
    expect(report.rejectedInvalidCount).toBe(1);
  });
});
