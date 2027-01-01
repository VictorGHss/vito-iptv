#!/usr/bin/env python3
"""
Pipeline reprodutível R03 do Vito IPTV (contrato em 4 arquivos):
- data/catalog.metadata.json
- data/playback.approved.json
- data/catalog.restricted.json
- data/epg.br.json
- docs/R03-SOURCES-AND-PERMISSIONS.md

Fontes: iptv-org/api (channels.json, streams.json, guides.json, blocklist.json),
referências oficiais ANCINE/MCom e mapeamento EPG (iptv-org/epg + BrazilTVEPG).

Regra de governança:
- Nenhum campo de reprodução é incluído fora de playback.approved.json.
- Canais por assinatura (cabo) ficam catalogados em subscription_required com link oficial.
"""

from __future__ import annotations

import hashlib
import json
import pathlib
import sys
from typing import Any

API_DIR = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path("/tmp/iptv-org-api")
REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
UPDATED_AT = "2027-01-01T14:45:00Z"

COUNTRY_LANG_DEFAULT = {
    "BR": ["por"],
    "PT": ["por"],
    "US": ["eng"],
    "GB": ["eng"],
    "UK": ["eng"],
    "DE": ["eng", "deu"],
    "FR": ["fra", "eng"],
    "JP": ["eng", "jpn"],
    "QA": ["ara", "eng"],
    "AT": ["eng"],
}

# Catálogo deduplicado de 55 canais cobrindo os 6 estados canônicos:
# approved_direct | approved_embed | official_link | subscription_required | pending_review | unavailable
CURATED_SPECS: list[dict[str, Any]] = [
    # === APPROVED DIRECT (2) ===
    {
        "channelId": "tv-camara",
        "feedId": "BR-DF-HD",
        "iptvOrgId": "TVCamara.br",
        "name": "TV Câmara",
        "category": "Legislativo & Público",
        "country": "BR",
        "state": "DF",
        "city": "Brasília",
        "network": "Câmara dos Deputados",
        "modality": "aberta",
        "website": "https://www.camara.leg.br/tv",
        "status": "approved_direct",
        "playback": {
            "mode": "direct-hls",
            "authorizedOrigin": "https://stream3.camara.gov.br",
            "validatedUrl": "https://stream3.camara.gov.br/tv1/manifest.m3u8",
            "evidence": (
                "Serviço público federal (Câmara dos Deputados); endpoint HLS de 1ª parte publicado em "
                "camara.leg.br/tv com CORS=*. Nota técnica: https://www.camara.leg.br/tv/aovivo/embed "
                "retornou X-Frame-Options: SAMEORIGIN na inspeção de 01/01/2027, inviabilizando iframe cross-origin."
            ),
            "licenseOrTerms": "CC BY 4.0 (conteúdo legislativo) — https://www.camara.leg.br/tv/termos-de-uso",
            "territorialRestrictions": "Nenhuma informada",
            "technicalValidation": {
                "https": True,
                "httpStatus": 200,
                "cors": "*",
                "validHls": True,
                "codecs": ["avc1.4d4028", "mp4a.40.2"],
                "resolutions": ["1920x1080"],
                "embedProbeNote": "camara.leg.br/tv/aovivo/embed -> HTTP 200 com X-Frame-Options: SAMEORIGIN",
            },
        },
    },
    {
        "channelId": "mux-qa-reference",
        "feedId": "GLOBAL-ABR",
        "iptvOrgId": None,
        "name": "Sinal de Referência HLS (Mux QA)",
        "category": "Referência Técnica",
        "country": "US",
        "state": None,
        "city": None,
        "network": "Mux",
        "modality": "FAST",
        "languages": ["eng"],
        "website": "https://www.mux.com/",
        "status": "approved_direct",
        "playback": {
            "mode": "direct-hls",
            "authorizedOrigin": "https://test-streams.mux.dev",
            "validatedUrl": "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8",
            "evidence": (
                "Stream público oficial da Mux (Big Buck Bunny / CC-BY) disponibilizado para testes de players HLS; "
                "homologado no preview vito-iptv.ctrls.dev.br em modo desktop e TV."
            ),
            "licenseOrTerms": "CC-BY / Public Test Stream (Mux)",
            "territorialRestrictions": "Global",
            "technicalValidation": {
                "https": True,
                "httpStatus": 200,
                "cors": "*",
                "validHls": True,
                "codecs": ["avc1.640028", "avc1.64001f", "mp4a.40.2", "mp4a.40.5"],
                "resolutions": ["320x184", "512x288", "848x480", "1280x720", "1920x1080"],
            },
        },
    },
    # === PENDING REVIEW — PÚBLICAS & PARANÁ PRIORITÁRIAS (8) ===
    {"channelId": "tv-senado", "iptvOrgId": "TVSenado.br", "name": "TV Senado", "category": "Legislativo & Público", "country": "BR", "state": "DF", "city": "Brasília", "network": "Senado Federal", "modality": "aberta", "website": "https://www12.senado.leg.br/tv", "status": "pending_review", "note": "Identificar embed autorizado ou cessão explícita antes de habilitar reprodução interna (streams iptv-org são HTTP-only)."},
    {"channelId": "tv-brasil", "iptvOrgId": "TVBrasil.br", "name": "TV Brasil (EBC)", "category": "Cultura & Educação", "country": "BR", "state": "DF", "city": "Brasília", "network": "EBC", "modality": "aberta", "website": "https://tvbrasil.ebc.com.br/webtv", "status": "pending_review", "note": "Disponibilidade aberta oficial confirmada; integração interna condicionada à permissão específica de player."},
    {"channelId": "canal-gov", "iptvOrgId": "CanalGov.br", "name": "Canal Gov (EBC)", "category": "Legislativo & Público", "country": "BR", "state": "DF", "city": "Brasília", "network": "EBC", "modality": "aberta", "website": "https://agenciagov.ebc.com.br/", "status": "pending_review", "note": "Rede pública EBC; validar política oficial de embed/reprodução antes de ativar player."},
    {"channelId": "canal-educacao", "iptvOrgId": "CanalEducacao.br", "name": "Canal Educação", "category": "Cultura & Educação", "country": "BR", "state": "DF", "city": "Brasília", "network": "MEC / EBC", "modality": "aberta", "website": "https://www.gov.br/mec/pt-br/canal-educacao", "status": "pending_review", "note": "Rede pública MEC/EBC; aguardando confirmação de player/embed autorizado."},
    {"channelId": "canal-saude", "iptvOrgId": "CanalSaude.br", "name": "Canal Saúde (Fiocruz)", "category": "Cultura & Educação", "country": "BR", "state": "RJ", "city": "Rio de Janeiro", "network": "Fiocruz", "modality": "aberta", "website": "https://www.canalsaude.fiocruz.br/", "status": "pending_review", "note": "Emissora pública Fiocruz; aguardando validação de embed oficial."},
    {"channelId": "tv-assembleia-pr", "iptvOrgId": "TVAssembleiaParana.br", "name": "TV Assembleia Paraná", "category": "Paraná (Regional)", "country": "BR", "state": "PR", "city": "Curitiba", "network": "ALEP", "modality": "aberta", "website": "https://www.assembleia.pr.leg.br/comunicacao/tv-assembleia", "status": "pending_review", "note": "Emissora legislativa do Paraná; validar embed oficial quando disponibilizado."},
    {"channelId": "tv-parana-turismo", "iptvOrgId": "TVParanaTurismo.br", "name": "TV Paraná Turismo", "category": "Paraná (Regional)", "country": "BR", "state": "PR", "city": "Curitiba", "network": "Governo do Paraná", "modality": "aberta", "website": "https://www.parana.pr.gov.br/", "status": "pending_review", "note": "Emissora estadual do Paraná com distribuição digital oficial; validar integração autorizada."},
    {"channelId": "tv-cultura", "iptvOrgId": "TVCultura.br", "name": "TV Cultura", "category": "Cultura & Educação", "country": "BR", "state": "SP", "city": "São Paulo", "network": "Fundação Padre Anchieta", "modality": "aberta", "website": "https://culturaplay.tvcultura.com.br/", "status": "pending_review", "note": "Link oficial Cultura Play; direitos de conteúdos licenciados variam por programa."},
    # === OFFICIAL LINK — PARANÁ (8) ===
    {"channelId": "rpc-tv-curitiba", "iptvOrgId": "RPCTVCuritiba.br", "name": "RPC TV Curitiba", "category": "Paraná (Regional)", "country": "BR", "state": "PR", "city": "Curitiba", "network": "Globo / RPC", "modality": "aberta", "website": "https://globoplay.globo.com/agora-na-tv/", "status": "official_link"},
    {"channelId": "rpc-tv-maringa", "iptvOrgId": "RPCTVMaringa.br", "name": "RPC TV Maringá", "category": "Paraná (Regional)", "country": "BR", "state": "PR", "city": "Maringá", "network": "Globo / RPC", "modality": "aberta", "website": "https://globoplay.globo.com/agora-na-tv/", "status": "official_link"},
    {"channelId": "rpc-tv-foz-do-iguacu", "iptvOrgId": "RPCTVFozdoIguacu.br", "name": "RPC TV Foz do Iguaçu", "category": "Paraná (Regional)", "country": "BR", "state": "PR", "city": "Foz do Iguaçu", "network": "Globo / RPC", "modality": "aberta", "website": "https://globoplay.globo.com/agora-na-tv/", "status": "official_link"},
    {"channelId": "band-curitiba", "iptvOrgId": "BandCuritiba.br", "name": "Band Curitiba", "category": "Paraná (Regional)", "country": "BR", "state": "PR", "city": "Curitiba", "network": "Band", "modality": "aberta", "website": "https://www.band.uol.com.br/ao-vivo", "status": "official_link"},
    {"channelId": "rede-massa-pr", "iptvOrgId": "RedeMassa.br", "name": "Rede Massa (SBT PR)", "category": "Paraná (Regional)", "country": "BR", "state": "PR", "city": "Curitiba", "network": "SBT / Rede Massa", "modality": "aberta", "website": "https://redemassa.com.br/", "status": "official_link"},
    {"channelId": "redetv-parana", "iptvOrgId": "RedeTVParana.br", "name": "RedeTV! Paraná", "category": "Paraná (Regional)", "country": "BR", "state": "PR", "city": "Curitiba", "network": "RedeTV!", "modality": "aberta", "website": "https://www.redetvparana.com.br/", "status": "official_link"},
    {"channelId": "catve-2-pr", "iptvOrgId": "Catve2.br", "name": "Catve 2", "category": "Paraná (Regional)", "country": "BR", "state": "PR", "city": "Cascavel", "network": "Catve", "modality": "aberta", "website": "https://catve.com/", "status": "official_link"},
    {"channelId": "catve-master-tv-pr", "iptvOrgId": "CatveMasterTV.br", "name": "Catve Master TV", "category": "Paraná (Regional)", "country": "BR", "state": "PR", "city": "Cascavel", "network": "Catve", "modality": "aberta", "website": "https://catve.com/", "status": "official_link"},
    # === OFFICIAL LINK — BRASIL ABERTAS, NOTÍCIAS & FAST (11) ===
    {"channelId": "cultura-fast", "iptvOrgId": "CulturaFast.br", "name": "Cultura Fast", "category": "Variedades & FAST", "country": "BR", "state": "SP", "city": "São Paulo", "network": "TV Cultura", "modality": "FAST", "website": "https://culturaplay.tvcultura.com.br/", "status": "official_link"},
    {"channelId": "rede-minas", "iptvOrgId": "RedeMinas.br", "name": "Rede Minas", "category": "Cultura & Educação", "country": "BR", "state": "MG", "city": "Belo Horizonte", "network": "EMC / Rede Minas", "modality": "aberta", "website": "https://redeminas.tv/", "status": "official_link"},
    {"channelId": "tve-rs", "iptvOrgId": "TVERS.br", "name": "TVE RS", "category": "Cultura & Educação", "country": "BR", "state": "RS", "city": "Porto Alegre", "network": "TVE RS", "modality": "aberta", "website": "https://www.tve.com.br/", "status": "official_link"},
    {"channelId": "canal-futura", "iptvOrgId": "CanalFutura.br", "name": "Canal Futura", "category": "Cultura & Educação", "country": "BR", "state": "RJ", "city": "Rio de Janeiro", "network": "Fundação Roberto Marinho", "modality": "aberta", "website": "https://www.futura.org.br/", "status": "official_link"},
    {"channelId": "sbt-nacional", "iptvOrgId": "SBTNacional.br", "name": "SBT Nacional", "category": "Abertas & Regionais", "country": "BR", "state": "SP", "city": "Osasco", "network": "SBT", "modality": "aberta", "website": "https://www.sbt.com.br/ao-vivo", "status": "official_link"},
    {"channelId": "sbt-news", "iptvOrgId": "SBTNews.br", "name": "SBT News", "category": "Notícias", "country": "BR", "state": "SP", "city": "São Paulo", "network": "SBT", "modality": "FAST", "website": "https://sbtnews.sbt.com.br/", "status": "official_link"},
    {"channelId": "sbt-kids-fast", "iptvOrgId": "SBTKids.br", "name": "SBT Kids (FAST)", "category": "Variedades & FAST", "country": "BR", "state": "SP", "city": "São Paulo", "network": "+SBT", "modality": "FAST", "website": "https://mais.sbt.com.br/", "status": "official_link"},
    {"channelId": "record-tv", "iptvOrgId": "Record.br", "name": "Record", "category": "Abertas & Regionais", "country": "BR", "state": "SP", "city": "São Paulo", "network": "Record", "modality": "aberta", "website": "https://www.playplus.com/", "status": "official_link"},
    {"channelId": "record-news", "iptvOrgId": "RecordNews.br", "name": "Record News", "category": "Notícias", "country": "BR", "state": "SP", "city": "São Paulo", "network": "Record", "modality": "aberta", "website": "https://noticias.r7.com/record-news/", "status": "official_link"},
    {"channelId": "cnn-brasil", "iptvOrgId": "CNNBrasil.br", "name": "CNN Brasil", "category": "Notícias", "country": "BR", "state": "SP", "city": "São Paulo", "network": "CNN Brasil", "modality": "cabo", "website": "https://www.cnnbrasil.com.br/ao-vivo/", "status": "official_link"},
    {"channelId": "jovem-pan-news", "iptvOrgId": "JovemPanNews.br", "name": "Jovem Pan News", "category": "Notícias", "country": "BR", "state": "SP", "city": "São Paulo", "network": "Jovem Pan", "modality": "cabo", "website": "https://jovempan.com.br/", "status": "official_link"},
    # === OFFICIAL LINK — INTERNACIONAIS & FAST (10) ===
    {"channelId": "dw-english", "iptvOrgId": "DW.de", "name": "DW (Deutsche Welle)", "category": "Internacional & FAST", "country": "DE", "network": "DW", "modality": "aberta", "website": "https://www.dw.com/en/live-tv/channel-english", "status": "official_link"},
    {"channelId": "france-24", "iptvOrgId": "France24.fr", "name": "France 24", "category": "Internacional & FAST", "country": "FR", "network": "France Médias Monde", "modality": "aberta", "website": "https://www.france24.com/en/live", "status": "official_link"},
    {"channelId": "nhk-world-japan", "iptvOrgId": "NHKWorldJapan.jp", "name": "NHK World-Japan", "category": "Internacional & FAST", "country": "JP", "network": "NHK", "modality": "aberta", "website": "https://www3.nhk.or.jp/nhkworld/en/live/", "status": "official_link"},
    {"channelId": "al-jazeera", "iptvOrgId": "AlJazeera.qa", "name": "Al Jazeera", "category": "Internacional & FAST", "country": "QA", "network": "Al Jazeera Media Network", "modality": "aberta", "website": "https://www.aljazeera.com/live", "status": "official_link"},
    {"channelId": "euronews-pt", "iptvOrgId": "EuronewsPortuguese.fr", "name": "Euronews Português", "category": "Internacional & FAST", "country": "FR", "network": "Euronews", "modality": "FAST", "languages": ["por"], "website": "https://pt.euronews.com/live", "status": "official_link"},
    {"channelId": "euronews-en", "iptvOrgId": "EuronewsEnglish.fr", "name": "Euronews English", "category": "Internacional & FAST", "country": "FR", "network": "Euronews", "modality": "FAST", "languages": ["eng"], "website": "https://www.euronews.com/live", "status": "official_link"},
    {"channelId": "bloomberg-tv", "iptvOrgId": "BloombergTV.us", "name": "Bloomberg TV", "category": "Internacional & FAST", "country": "US", "network": "Bloomberg", "modality": "FAST", "website": "https://www.bloomberg.com/live/us/btv", "status": "official_link"},
    {"channelId": "red-bull-tv-fast", "iptvOrgId": "RedBullTV.at", "name": "Red Bull TV (FAST)", "category": "Esportes", "country": "AT", "network": "Red Bull", "modality": "FAST", "website": "https://www.redbull.com/int-en/live-events", "status": "official_link"},
    {"channelId": "abc-news-live-fast", "iptvOrgId": "ABCNewsLive.us", "name": "ABC News Live (FAST)", "category": "Internacional & FAST", "country": "US", "network": "ABC News", "modality": "FAST", "website": "https://abcnews.go.com/Live", "status": "official_link"},
    {"channelId": "rtp-africa", "iptvOrgId": "RTPAfrica.pt", "name": "RTP África", "category": "Internacional & FAST", "country": "PT", "network": "RTP", "modality": "aberta", "languages": ["por"], "website": "https://www.rtp.pt/play/direto/rtpafrica", "status": "official_link"},
    # === SUBSCRIPTION REQUIRED — TV POR ASSINATURA CATALOGADA COM LINK OFICIAL (10) ===
    {"channelId": "globonews", "iptvOrgId": "GloboNews.br", "name": "GloboNews", "category": "TV por Assinatura", "country": "BR", "network": "Globo", "modality": "cabo", "website": "https://globoplay.globo.com/globonews/", "status": "subscription_required", "reason": "Canal por assinatura (Globoplay + Canais / operadoras). Autenticação e contratação ocorrem no serviço oficial."},
    {"channelId": "sportv", "iptvOrgId": "SporTV.br", "name": "SporTV", "category": "TV por Assinatura", "country": "BR", "network": "Globo", "modality": "cabo", "website": "https://globoplay.globo.com/sportv/", "status": "subscription_required", "reason": "Canal esportivo por assinatura (Globoplay + Canais / operadoras). Acesso exclusivamente no serviço oficial."},
    {"channelId": "sportv-2", "iptvOrgId": "SporTV2.br", "name": "SporTV 2", "category": "TV por Assinatura", "country": "BR", "network": "Globo", "modality": "cabo", "website": "https://globoplay.globo.com/sportv/", "status": "subscription_required", "reason": "Canal esportivo por assinatura (Globoplay + Canais / operadoras). Acesso exclusivamente no serviço oficial."},
    {"channelId": "premiere-clubes", "iptvOrgId": "PremiereClubes.br", "name": "Premiere Clubes", "category": "TV por Assinatura", "country": "BR", "network": "Globo / Premiere", "modality": "cabo", "website": "https://premiere.globo.com/", "status": "subscription_required", "reason": "Canal pay-per-view por assinatura (Premiere). Sem reprodução direta no Vito IPTV."},
    {"channelId": "combate", "iptvOrgId": "Combate.br", "name": "Combate", "category": "TV por Assinatura", "country": "BR", "network": "Globo / Combate", "modality": "cabo", "website": "https://combate.globo.com/", "status": "subscription_required", "reason": "Canal pay-per-view por assinatura (Combate). Acesso exclusivamente no serviço oficial."},
    {"channelId": "gnt", "iptvOrgId": "GNT.br", "name": "GNT", "category": "TV por Assinatura", "country": "BR", "network": "Globo", "modality": "cabo", "website": "https://globoplay.globo.com/gnt/", "status": "subscription_required", "reason": "Canal por assinatura (Globoplay + Canais / operadoras). Acesso exclusivamente no serviço oficial."},
    {"channelId": "multishow", "iptvOrgId": "Multishow.br", "name": "Multishow", "category": "TV por Assinatura", "country": "BR", "network": "Globo", "modality": "cabo", "website": "https://globoplay.globo.com/multishow/", "status": "subscription_required", "reason": "Canal por assinatura (Globoplay + Canais / operadoras). Acesso exclusivamente no serviço oficial."},
    {"channelId": "gloob", "iptvOrgId": "Gloob.br", "name": "Gloob", "category": "TV por Assinatura", "country": "BR", "network": "Globo", "modality": "cabo", "website": "https://globoplay.globo.com/gloob/", "status": "subscription_required", "reason": "Canal infantil por assinatura (Globoplay + Canais / operadoras). Acesso exclusivamente no serviço oficial."},
    {"channelId": "bandsports", "iptvOrgId": "BandSports.br", "name": "BandSports", "category": "TV por Assinatura", "country": "BR", "network": "Band", "modality": "cabo", "website": "https://bandsports.band.uol.com.br/", "status": "subscription_required", "reason": "Canal esportivo por assinatura (operadoras / Bandplay). Acesso exclusivamente no serviço oficial."},
    {"channelId": "espn-brasil", "iptvOrgId": "ESPN.br", "name": "ESPN Brasil", "category": "TV por Assinatura", "country": "BR", "network": "Disney / ESPN", "modality": "cabo", "website": "https://www.espn.com.br/", "status": "subscription_required", "reason": "Canal esportivo por assinatura (Disney+ / operadoras). Acesso exclusivamente no serviço oficial."},
    # === UNAVAILABLE / BLOCKED (6) ===
    {"channelId": "cazetv", "iptvOrgId": "CazeTV.br", "name": "CazéTV", "category": "Esportes", "country": "BR", "network": "LiveMode", "modality": "FAST", "website": "https://www.livemode.com/cazetv", "status": "unavailable", "restrictedReason": "Listado na blocklist oficial do iptv-org (motivo: dmca). Reprodução bloqueada."},
    {"channelId": "sky-news-uk", "iptvOrgId": "SkyNews.uk", "name": "Sky News UK", "category": "Internacional & FAST", "country": "GB", "network": "Sky", "modality": "aberta", "website": "https://news.sky.com/", "status": "unavailable", "restrictedReason": "Listado na blocklist oficial do iptv-org (motivo: dmca). Reprodução bloqueada."},
    {"channelId": "tv-justica", "iptvOrgId": "TVJustica.br", "name": "TV Justiça (STF)", "category": "Legislativo & Público", "country": "BR", "state": "DF", "city": "Brasília", "network": "STF", "modality": "aberta", "website": "https://tvjustica.jus.br/", "status": "unavailable", "restrictedReason": "Apenas stream HTTP cleartext no iptv-org (rejeitado pela política HTTPS); portal retornou HTTP 403."},
    {"channelId": "tv-camara-2", "iptvOrgId": "TVCamara2.br", "name": "TV Câmara 2", "category": "Legislativo & Público", "country": "BR", "state": "DF", "city": "Brasília", "network": "Câmara dos Deputados", "modality": "aberta", "website": "https://www.camara.leg.br/tv", "status": "unavailable", "restrictedReason": "Sem stream ativo no iptv-org; manifesto secundário da Câmara dos Deputados retornou HTTP 404."},
    {"channelId": "aula-parana", "iptvOrgId": "AulaParana.br", "name": "Aula Paraná", "category": "Paraná (Regional)", "country": "BR", "state": "PR", "city": "Curitiba", "network": "SEED-PR", "modality": "aberta", "website": "https://www.educacao.pr.gov.br/", "status": "unavailable", "restrictedReason": "Catalogado na base iptv-org sem stream ativo (streams=0)."},
    {"channelId": "nasa-tv-legacy", "iptvOrgId": "NASATV.us", "name": "NASA TV (Legado → NASA+)", "category": "Ciência & Cultura", "country": "US", "network": "NASA", "modality": "FAST", "website": "https://plus.nasa.gov/", "status": "unavailable", "restrictedReason": "Canal linear legado sem stream HLS ativo no iptv-org; substituído oficialmente pela plataforma NASA+."},
]


def main() -> None:
    channels_bytes = (API_DIR / "channels.json").read_bytes()
    channels_sha = hashlib.sha256(channels_bytes).hexdigest()
    channels_raw = json.loads(channels_bytes.decode("utf-8"))
    guides_raw = json.loads((API_DIR / "guides.json").read_text(encoding="utf-8"))
    blocklist_raw = json.loads((API_DIR / "blocklist.json").read_text(encoding="utf-8"))

    br_total = sum(1 for c in channels_raw if c.get("country") == "BR")
    br_active_non_nsfw = sum(
        1 for c in channels_raw if c.get("country") == "BR" and not c.get("closed") and not c.get("is_nsfw")
    )

    ch_map = {c["id"]: c for c in channels_raw}
    blk_map = {b["channel"]: b.get("reason", "blocked") for b in blocklist_raw}

    guides_by_ch: dict[str, list[dict[str, Any]]] = {}
    for g in guides_raw:
        cid = g.get("channel")
        if cid:
            guides_by_ch.setdefault(cid, []).append(g)

    seen_ids: set[str] = set()
    metadata_entries: list[dict[str, Any]] = []
    playback_approved: list[dict[str, Any]] = []
    restricted_entries: list[dict[str, Any]] = []
    epg_entries: list[dict[str, Any]] = []

    for spec in CURATED_SPECS:
        cid = spec["channelId"]
        if cid in seen_ids:
            raise ValueError(f"Duplicate channelId: {cid}")
        seen_ids.add(cid)

        org_id = spec.get("iptvOrgId")
        org_ch = ch_map.get(org_id) if org_id else None
        org_guides = guides_by_ch.get(org_id, []) if org_id else []
        blk_reason = blk_map.get(org_id) if org_id else None

        country = spec.get("country") or (org_ch.get("country") if org_ch else "BR")
        languages = spec.get("languages") or COUNTRY_LANG_DEFAULT.get(country, ["por"])
        status = spec["status"]
        epg_sites = sorted({g.get("site") for g in org_guides if g.get("site")})

        sources = ["iptv-org/api (channels.json)"] if org_ch else ["Curadoria direta verificada"]
        if org_guides:
            sources.append("iptv-org/api (guides.json)")
        if spec.get("modality") == "cabo":
            sources.append("ANCINE / BrazilTVEPG (referência de classificação/EPG)")
        if spec.get("state") == "PR":
            sources.append("MCom SCR / Curadoria Regional PR")

        meta = {
            "channelId": cid,
            "feedId": spec.get("feedId") or (f"{country}-{spec.get('state') or 'NAT'}"),
            "iptvOrgId": org_id,
            "name": spec["name"],
            "aliases": (org_ch.get("alt_names") or []) if org_ch else [],
            "country": country,
            "state": spec.get("state"),
            "city": spec.get("city"),
            "category": spec["category"],
            "languages": languages,
            "network": spec.get("network") or (org_ch.get("network") if org_ch else None),
            "website": spec.get("website") or (org_ch.get("website") if org_ch else None),
            "modality": spec.get("modality", "indefinida"),
            "epgId": org_id if org_guides else None,
            "accessStatus": status,
            "note": spec.get("note") or spec.get("reason") or spec.get("restrictedReason"),
            "sources": sources,
            "updatedAt": UPDATED_AT,
        }
        metadata_entries.append(meta)

        if status in ("approved_direct", "approved_embed"):
            pb = spec["playback"]
            playback_approved.append({
                "channelId": cid,
                "mode": pb["mode"],
                "authorizedOrigin": pb["authorizedOrigin"],
                "validatedUrl": pb["validatedUrl"],
                "evidence": pb["evidence"],
                "licenseOrTerms": pb["licenseOrTerms"],
                "verifiedAt": UPDATED_AT,
                "territorialRestrictions": pb["territorialRestrictions"],
                "technicalValidation": pb["technicalValidation"],
            })

        if status == "subscription_required" or blk_reason or status == "unavailable":
            restricted_entries.append({
                "channelId": cid,
                "iptvOrgId": org_id,
                "name": spec["name"],
                "accessStatus": status,
                "officialReference": meta["website"],
                "reason": spec.get("reason") or spec.get("restrictedReason") or f"Blocklist iptv-org: {blk_reason}",
                "blocklistReason": blk_reason,
            })

        if org_guides:
            epg_entries.append({
                "channelId": cid,
                "epgId": org_id,
                "timezone": "America/Sao_Paulo",
                "guidesCount": len(org_guides),
                "primarySite": epg_sites[0] if epg_sites else None,
                "sites": epg_sites[:3],
                "brazilTvEpgEligible": country == "BR",
            })

    counts = {
        "cataloged": len(metadata_entries),
        "approved_direct": sum(1 for c in metadata_entries if c["accessStatus"] == "approved_direct"),
        "approved_embed": sum(1 for c in metadata_entries if c["accessStatus"] == "approved_embed"),
        "official_link": sum(1 for c in metadata_entries if c["accessStatus"] == "official_link"),
        "subscription_required": sum(1 for c in metadata_entries if c["accessStatus"] == "subscription_required"),
        "pending_review": sum(1 for c in metadata_entries if c["accessStatus"] == "pending_review"),
        "unavailable": sum(1 for c in metadata_entries if c["accessStatus"] == "unavailable"),
        "with_epg": len(epg_entries),
    }

    data_dir = REPO_ROOT / "data"
    (data_dir / "catalog.metadata.json").write_text(
        json.dumps(
            {
                "schemaVersion": "3.0.0",
                "generatedAt": UPDATED_AT,
                "iptvOrgSnapshot": {
                    "worldChannels": len(channels_raw),
                    "brTotal": br_total,
                    "brActiveNonNsfw": br_active_non_nsfw,
                    "channelsJsonSha256": channels_sha,
                },
                "summary": counts,
                "channels": metadata_entries,
            },
            indent=2,
            ensure_ascii=False,
        ) + "\n",
        encoding="utf-8",
    )

    (data_dir / "playback.approved.json").write_text(
        json.dumps(
            {
                "schemaVersion": "3.0.0",
                "generatedAt": UPDATED_AT,
                "policy": "Somente sinais com evidência documental verificada habilitam o player interno.",
                "approved": playback_approved,
            },
            indent=2,
            ensure_ascii=False,
        ) + "\n",
        encoding="utf-8",
    )

    (data_dir / "catalog.restricted.json").write_text(
        json.dumps(
            {
                "schemaVersion": "3.0.0",
                "generatedAt": UPDATED_AT,
                "policy": "Sem URLs de transmissão; apenas referência oficial e motivo do bloqueio ou assinatura.",
                "restricted": restricted_entries,
            },
            indent=2,
            ensure_ascii=False,
        ) + "\n",
        encoding="utf-8",
    )

    (data_dir / "epg.br.json").write_text(
        json.dumps(
            {
                "schemaVersion": "3.0.0",
                "generatedAt": UPDATED_AT,
                "timezone": "America/Sao_Paulo",
                "sources": ["iptv-org/api (guides.json)", "limaalef/BrazilTVEPG (referência XMLTV sanitizada)"],
                "entries": epg_entries,
            },
            indent=2,
            ensure_ascii=False,
        ) + "\n",
        encoding="utf-8",
    )

    # Atualiza relatório R03-SOURCES-AND-PERMISSIONS.md
    md = [
        "# Vito IPTV — R03: Relatório de Fontes, Permissões e Contrato de Catálogo",
        "",
        "## 1. Snapshot Canônico (`iptv-org/api`) e Contagens Separadas",
        "",
        f"- **Snapshot `channels.json`**: `{len(channels_raw)}` canais mundiais | **`{br_total}` BR** | **`{br_active_non_nsfw}` BR ativos não-NSFW** (SHA-256: `{channels_sha}`).",
        f"- **Catálogo curado e deduplicado (`data/catalog.metadata.json`)**: **{counts['cataloged']} canais**.",
        "",
        "| Estado | Quantidade | Comportamento no Vito IPTV |",
        "| :--- | ---: | :--- |",
        f"| `approved_direct` | **{counts['approved_direct']}** | Reprodução direta via HLS.js / HLS nativo / AndroidX Media3 |",
        f"| `approved_embed` | **{counts['approved_embed']}** | Player/embed oficial incorporado (nenhum ativo nesta revisão após teste de `X-Frame-Options`) |",
        f"| `official_link` | **{counts['official_link']}** | Metadados + EPG + botão para assistir no portal oficial |",
        f"| `subscription_required` | **{counts['subscription_required']}** | Canais por assinatura (GloboNews, SporTV, Premiere, Combate, GNT, Multishow, Gloob, BandSports, ESPN) visíveis no catálogo com link para o serviço oficial, sem prometer acesso grátis nem expor streams pagos |",
        f"| `pending_review` | **{counts['pending_review']}** | Emissoras públicas/regionais (TV Senado, TV Brasil, Canal Gov, Canal Educação, Canal Saúde, TV Assembleia PR, TV Paraná Turismo, TV Cultura) aguardando validação formal de embed/autorização |",
        f"| `unavailable` | **{counts['unavailable']}** | Fontes na `blocklist.json` (DMCA) ou sem sinal HTTPS funcional |",
        f"| **Com metadados EPG (`epg.br.json`)** | **{counts['with_epg']}** | Guias indexados via `iptv-org/guides.json` + compatibilidade futura `BrazilTVEPG` |",
        "",
        "## 2. Sinais Habilitados em `data/playback.approved.json`",
        "",
        "| Canal | Modo | Endpoint Validado | Validação Técnica Real | Evidência / Termos |",
        "| :--- | :--- | :--- | :--- | :--- |",
    ]
    for pb in playback_approved:
        tv = pb["technicalValidation"]
        tech = f"HTTPS={tv['https']} | HTTP {tv['httpStatus']} | CORS={tv['cors']} | Codecs={', '.join(tv['codecs'])}"
        md.append(f"| `{pb['channelId']}` | `{pb['mode']}` | `{pb['validatedUrl']}` | {tech} | {pb['evidence']} ({pb['licenseOrTerms']}) |")

    md += [
        "",
        "## 3. Nota Técnica sobre Embed da TV Câmara",
        "",
        "- Em 01/01/2027, o endpoint `https://www.camara.leg.br/tv/aovivo/embed` respondeu `HTTP 200`, porém com cabeçalho **`X-Frame-Options: SAMEORIGIN`**, o que faz navegadores bloquearem a incorporação em `<iframe>` cross-origin a partir de `https://vito-iptv.ctrls.dev.br`.",
        "- Por essa razão, a TV Câmara foi mantida em `approved_direct` utilizando o manifesto HLS oficial de primeira parte `https://stream3.camara.gov.br/tv1/manifest.m3u8` (publicado no próprio portal `camara.leg.br/tv`, com `Access-Control-Allow-Origin: *`, `1920x1080`, `avc1.4d4028,mp4a.40.2`), preservando atribuição e link para os termos CC BY 4.0.",
    ]

    (REPO_ROOT / "docs" / "R03-SOURCES-AND-PERMISSIONS.md").write_text("\n".join(md) + "\n", encoding="utf-8")
    print("R03_4FILES_GENERATED:", json.dumps(counts, ensure_ascii=False))


if __name__ == "__main__":
    main()
