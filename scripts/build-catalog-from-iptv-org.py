#!/usr/bin/env python3
"""
Constrói e normaliza o catálogo oficial do Vito IPTV (data/catalog.json)
e o relatório de fontes e permissões (docs/R03-SOURCES-AND-PERMISSIONS.md)
a partir dos datasets públicos da API do iptv-org (channels, streams, guides, blocklist).

Regra de governança:
- Presença em playlist pública ou resposta HTTP 200 NÃO comprova autorização.
- Somente sinais com autorização pública verificada ou player/embed oficial de 1ª parte
  recebem playbackMode = 'hls_direct' ou 'official_embed'.
- Demais emissoras permanecem catalogadas como 'official_site_only', 'restricted' ou 'unavailable'.
"""

from __future__ import annotations

import json
import pathlib
import sys
from typing import Any

API_DIR = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path("/tmp/iptv-org-api")
REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent

CATEGORY_MAP = {
    "legislative": "Legislativo & Público",
    "news": "Notícias",
    "culture": "Cultura & Educação",
    "education": "Cultura & Educação",
    "sports": "Esportes",
    "outdoor": "Esportes",
    "kids": "Variedades & FAST",
    "entertainment": "Variedades & FAST",
    "business": "Notícias",
    "science": "Ciência & Cultura",
    "general": "Abertas & Regionais",
}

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

# Definição curada e auditável das 42 entradas (deduplicadas por channelId / iptvOrgId)
CURATED_SPECS: list[dict[str, Any]] = [
    # === 1. REPRODUÇÃO DIRETA AUTORIZADA (2) ===
    {
        "channelId": "tv-camara",
        "iptvOrgId": "TVCamara.br",
        "title": "TV Câmara",
        "category": "Legislativo & Público",
        "country": "BR",
        "region": "Brasil (Federal)",
        "languages": ["por"],
        "quality": "1080p",
        "accessStatus": "authorized_direct",
        "playbackMode": "hls_direct",
        "streamUrl": "https://stream3.camara.gov.br/tv1/manifest.m3u8",
        "officialWebsite": "https://www.camara.leg.br/tv",
        "sourceOrigin": "Portal Oficial da Câmara dos Deputados (camara.leg.br/tv) + metadados/EPG iptv-org",
        "authorizationEvidence": (
            "Serviço público federal de transparência legislativa (Câmara dos Deputados); "
            "manifesto HLS HTTPS de 1ª parte publicado abertamente em camara.leg.br/tv "
            "(stream3.camara.gov.br) com cabeçalho CORS Access-Control-Allow-Origin: * e sem DRM."
        ),
        "technicalValidation": {
            "https": True,
            "httpStatus": 200,
            "cors": "*",
            "validHls": True,
            "codecs": ["avc1.4d4028", "mp4a.40.2"],
            "resolutions": ["1920x1080"],
        },
    },
    {
        "channelId": "mux-qa-reference",
        "iptvOrgId": None,
        "title": "Sinal de Referência HLS (Mux QA)",
        "category": "Referência Técnica",
        "country": "US",
        "region": "Global",
        "languages": ["eng"],
        "quality": "1080p ABR",
        "accessStatus": "authorized_direct",
        "playbackMode": "hls_direct",
        "streamUrl": "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8",
        "officialWebsite": "https://www.mux.com/",
        "sourceOrigin": "Mux Public HLS Test Stream (Big Buck Bunny / CC-BY)",
        "authorizationEvidence": (
            "Stream público oficial disponibilizado pela Mux (test-streams.mux.dev) "
            "explicitamente para testes de reprodutores HLS, ABR e validação técnica."
        ),
        "technicalValidation": {
            "https": True,
            "httpStatus": 200,
            "cors": "*",
            "validHls": True,
            "codecs": ["avc1.640028", "avc1.64001f", "mp4a.40.2", "mp4a.40.5"],
            "resolutions": ["320x184", "512x288", "848x480", "1280x720", "1920x1080"],
        },
    },
    # === 2. PLAYER / EMBED OFICIAL (1) ===
    {
        "channelId": "tv-senado",
        "iptvOrgId": "TVSenado.br",
        "title": "TV Senado",
        "category": "Legislativo & Público",
        "country": "BR",
        "region": "Brasil (Federal)",
        "languages": ["por"],
        "quality": "1080p",
        "accessStatus": "official_embed",
        "playbackMode": "official_embed",
        "embedUrl": "https://www.youtube.com/embed/rmxbTYoopV8?rel=0",
        "officialWebsite": "https://www12.senado.leg.br/tv",
        "sourceOrigin": "Portal Oficial do Senado Federal (www12.senado.leg.br/tv) + metadados/EPG iptv-org",
        "authorizationEvidence": (
            "Player oficial incorporado extraído diretamente de www12.senado.leg.br/tv "
            "(serviço público federal de transparência legislativa); streams HTTP-only listados "
            "no iptv-org foram descartados em favor do embed oficial HTTPS."
        ),
        "technicalValidation": {
            "https": True,
            "httpStatus": 200,
            "cors": "embed-iframe",
            "validHls": False,
            "codecs": ["embed-youtube-official"],
            "resolutions": ["adaptativo"],
        },
    },
    # === 3. APENAS SITE OFICIAL — PARANÁ (8) ===
    {"channelId": "rpc-tv-curitiba", "iptvOrgId": "RPCTVCuritiba.br", "title": "RPC TV Curitiba", "category": "Paraná (Regional)", "country": "BR", "region": "Paraná • Curitiba", "quality": "Site Oficial", "officialWebsite": "https://redeglobo.globo.com/rpc/"},
    {"channelId": "rpc-tv-maringa", "iptvOrgId": "RPCTVMaringa.br", "title": "RPC TV Maringá", "category": "Paraná (Regional)", "country": "BR", "region": "Paraná • Maringá", "quality": "Site Oficial", "officialWebsite": "https://redeglobo.globo.com/rpc/"},
    {"channelId": "rpc-tv-foz-do-iguacu", "iptvOrgId": "RPCTVFozdoIguacu.br", "title": "RPC TV Foz do Iguaçu", "category": "Paraná (Regional)", "country": "BR", "region": "Paraná • Foz do Iguaçu", "quality": "Site Oficial", "officialWebsite": "https://redeglobo.globo.com/rpc/"},
    {"channelId": "band-curitiba", "iptvOrgId": "BandCuritiba.br", "title": "Band Curitiba", "category": "Paraná (Regional)", "country": "BR", "region": "Paraná • Curitiba", "quality": "Site Oficial", "officialWebsite": "https://www.band.uol.com.br/"},
    {"channelId": "rede-massa-pr", "iptvOrgId": "RedeMassa.br", "title": "Rede Massa (SBT PR)", "category": "Paraná (Regional)", "country": "BR", "region": "Paraná", "quality": "Site Oficial", "officialWebsite": "https://redemassa.com.br/"},
    {"channelId": "redetv-parana", "iptvOrgId": "RedeTVParana.br", "title": "RedeTV! Paraná", "category": "Paraná (Regional)", "country": "BR", "region": "Paraná", "quality": "Site Oficial", "officialWebsite": "https://www.redetvparana.com.br/"},
    {"channelId": "catve-2-pr", "iptvOrgId": "Catve2.br", "title": "Catve 2", "category": "Paraná (Regional)", "country": "BR", "region": "Paraná • Cascavel", "quality": "Site Oficial", "officialWebsite": "https://catve.com/"},
    {"channelId": "catve-master-tv-pr", "iptvOrgId": "CatveMasterTV.br", "title": "Catve Master TV", "category": "Paraná (Regional)", "country": "BR", "region": "Paraná • Cascavel", "quality": "Site Oficial", "officialWebsite": "https://catve.com/"},
    # === 4. APENAS SITE OFICIAL — BRASIL NACIONAIS, CULTURA, NOTÍCIAS & FAST (13) ===
    {"channelId": "tv-brasil", "iptvOrgId": "TVBrasil.br", "title": "TV Brasil (EBC)", "category": "Cultura & Educação", "country": "BR", "region": "Brasil", "quality": "Site Oficial", "officialWebsite": "https://tvbrasil.ebc.com.br/webtv"},
    {"channelId": "tv-cultura", "iptvOrgId": "TVCultura.br", "title": "TV Cultura", "category": "Cultura & Educação", "country": "BR", "region": "Brasil • SP", "quality": "Site Oficial", "officialWebsite": "https://cultura.uol.com.br/aovivo/"},
    {"channelId": "cultura-fast", "iptvOrgId": "CulturaFast.br", "title": "Cultura Fast", "category": "Variedades & FAST", "country": "BR", "region": "Brasil (FAST)", "quality": "Site Oficial", "officialWebsite": "https://cultura.uol.com.br/"},
    {"channelId": "rede-minas", "iptvOrgId": "RedeMinas.br", "title": "Rede Minas", "category": "Cultura & Educação", "country": "BR", "region": "Brasil • MG", "quality": "Site Oficial", "officialWebsite": "https://redeminas.tv/"},
    {"channelId": "tve-rs", "iptvOrgId": "TVERS.br", "title": "TVE RS", "category": "Cultura & Educação", "country": "BR", "region": "Brasil • RS", "quality": "Site Oficial", "officialWebsite": "https://www.tve.com.br/"},
    {"channelId": "canal-futura", "iptvOrgId": "CanalFutura.br", "title": "Canal Futura", "category": "Cultura & Educação", "country": "BR", "region": "Brasil", "quality": "Site Oficial", "officialWebsite": "https://www.futura.org.br/"},
    {"channelId": "sbt-nacional", "iptvOrgId": "SBTNacional.br", "title": "SBT Nacional", "category": "Abertas & Regionais", "country": "BR", "region": "Brasil", "quality": "Site Oficial", "officialWebsite": "https://www.sbt.com.br/ao-vivo"},
    {"channelId": "sbt-news", "iptvOrgId": "SBTNews.br", "title": "SBT News", "category": "Notícias", "country": "BR", "region": "Brasil", "quality": "Site Oficial", "officialWebsite": "https://sbtnews.sbt.com.br/"},
    {"channelId": "sbt-kids-fast", "iptvOrgId": "SBTKids.br", "title": "SBT Kids (FAST)", "category": "Variedades & FAST", "country": "BR", "region": "Brasil (FAST)", "quality": "Site Oficial", "officialWebsite": "https://mais.sbt.com.br/"},
    {"channelId": "record-tv", "iptvOrgId": "Record.br", "title": "Record", "category": "Abertas & Regionais", "country": "BR", "region": "Brasil", "quality": "Site Oficial", "officialWebsite": "https://www.playplus.com/"},
    {"channelId": "record-news", "iptvOrgId": "RecordNews.br", "title": "Record News", "category": "Notícias", "country": "BR", "region": "Brasil", "quality": "Site Oficial", "officialWebsite": "https://noticias.r7.com/record-news/"},
    {"channelId": "cnn-brasil", "iptvOrgId": "CNNBrasil.br", "title": "CNN Brasil", "category": "Notícias", "country": "BR", "region": "Brasil", "quality": "Site Oficial", "officialWebsite": "https://www.cnnbrasil.com.br/ao-vivo/"},
    {"channelId": "jovem-pan-news", "iptvOrgId": "JovemPanNews.br", "title": "Jovem Pan News", "category": "Notícias", "country": "BR", "region": "Brasil", "quality": "Site Oficial", "officialWebsite": "https://jovempan.com.br/"},
    # === 5. APENAS SITE OFICIAL — INTERNACIONAIS & FAST (10) ===
    {"channelId": "dw-english", "iptvOrgId": "DW.de", "title": "DW (Deutsche Welle)", "category": "Internacional & FAST", "country": "DE", "region": "Alemanha • Global", "quality": "Site Oficial", "officialWebsite": "https://www.dw.com/en/live-tv/channel-english"},
    {"channelId": "france-24", "iptvOrgId": "France24.fr", "title": "France 24", "category": "Internacional & FAST", "country": "FR", "region": "França • Global", "quality": "Site Oficial", "officialWebsite": "https://www.france24.com/en/live"},
    {"channelId": "nhk-world-japan", "iptvOrgId": "NHKWorldJapan.jp", "title": "NHK World-Japan", "category": "Internacional & FAST", "country": "JP", "region": "Japão • Global", "quality": "Site Oficial", "officialWebsite": "https://www3.nhk.or.jp/nhkworld/en/live/"},
    {"channelId": "al-jazeera", "iptvOrgId": "AlJazeera.qa", "title": "Al Jazeera", "category": "Internacional & FAST", "country": "QA", "region": "Catar • Global", "quality": "Site Oficial", "officialWebsite": "https://www.aljazeera.com/live"},
    {"channelId": "euronews-pt", "iptvOrgId": "EuronewsPortuguese.fr", "title": "Euronews Português", "category": "Internacional & FAST", "country": "FR", "region": "Europa • PT", "languages": ["por"], "quality": "Site Oficial", "officialWebsite": "https://pt.euronews.com/live"},
    {"channelId": "euronews-en", "iptvOrgId": "EuronewsEnglish.fr", "title": "Euronews English", "category": "Internacional & FAST", "country": "FR", "region": "Europa • EN", "languages": ["eng"], "quality": "Site Oficial", "officialWebsite": "https://www.euronews.com/live"},
    {"channelId": "bloomberg-tv", "iptvOrgId": "BloombergTV.us", "title": "Bloomberg TV", "category": "Internacional & FAST", "country": "US", "region": "EUA • Global", "quality": "Site Oficial", "officialWebsite": "https://www.bloomberg.com/live/us/btv"},
    {"channelId": "red-bull-tv-fast", "iptvOrgId": "RedBullTV.at", "title": "Red Bull TV (FAST)", "category": "Esportes", "country": "AT", "region": "Áustria • FAST", "quality": "Site Oficial", "officialWebsite": "https://www.redbull.com/int-en/live-events"},
    {"channelId": "abc-news-live-fast", "iptvOrgId": "ABCNewsLive.us", "title": "ABC News Live (FAST)", "category": "Internacional & FAST", "country": "US", "region": "EUA • FAST", "quality": "Site Oficial", "officialWebsite": "https://abcnews.go.com/Live"},
    {"channelId": "rtp-africa", "iptvOrgId": "RTPAfrica.pt", "title": "RTP África", "category": "Internacional & FAST", "country": "PT", "region": "Portugal • CPLP", "languages": ["por"], "quality": "Site Oficial", "officialWebsite": "https://www.rtp.pt/play/direto/rtpafrica"},
    # === 6. RESTRITOS (4 — blocklist DMCA ou assinatura/DRM) ===
    {
        "channelId": "cazetv",
        "iptvOrgId": "CazeTV.br",
        "title": "CazéTV",
        "category": "Esportes",
        "country": "BR",
        "region": "Brasil",
        "quality": "Restrito",
        "accessStatus": "restricted",
        "playbackMode": "none",
        "officialWebsite": "https://www.livemode.com/cazetv",
        "authorizationEvidence": "Listado na blocklist oficial do iptv-org (motivo: dmca). Reprodução direta bloqueada.",
    },
    {
        "channelId": "sky-news-uk",
        "iptvOrgId": "SkyNews.uk",
        "title": "Sky News UK",
        "category": "Internacional & FAST",
        "country": "GB",
        "region": "Reino Unido",
        "quality": "Restrito",
        "accessStatus": "restricted",
        "playbackMode": "none",
        "officialWebsite": "https://news.sky.com/",
        "authorizationEvidence": "Listado na blocklist oficial do iptv-org (motivo: dmca). Reprodução direta bloqueada.",
    },
    {
        "channelId": "globonews",
        "iptvOrgId": "GloboNews.br",
        "title": "GloboNews",
        "category": "Notícias",
        "country": "BR",
        "region": "Brasil",
        "quality": "Restrito",
        "accessStatus": "restricted",
        "playbackMode": "none",
        "officialWebsite": "https://globoplay.globo.com/globonews/",
        "authorizationEvidence": "Canal por assinatura com controle de acesso/login; stream HTTP listado em terceiros não é autorizado.",
    },
    {
        "channelId": "bandsports",
        "iptvOrgId": "BandSports.br",
        "title": "BandSports",
        "category": "Esportes",
        "country": "BR",
        "region": "Brasil",
        "quality": "Restrito",
        "accessStatus": "restricted",
        "playbackMode": "none",
        "officialWebsite": "https://bandsports.band.uol.com.br/",
        "authorizationEvidence": "Canal por assinatura com controle de acesso; stream HTTP listado em terceiros não é autorizado.",
    },
    # === 7. FONTES INDISPONÍVEIS (4) ===
    {
        "channelId": "tv-justica",
        "iptvOrgId": "TVJustica.br",
        "title": "TV Justiça (STF)",
        "category": "Legislativo & Público",
        "country": "BR",
        "region": "Brasil (Federal)",
        "quality": "Indisponível",
        "accessStatus": "unavailable",
        "playbackMode": "none",
        "officialWebsite": "https://tvjustica.jus.br/",
        "authorizationEvidence": "No iptv-org há apenas stream HTTP cleartext (rejeitado pela política HTTPS); portal oficial retornou HTTP 403 à inspeção automática.",
    },
    {
        "channelId": "tv-camara-2",
        "iptvOrgId": "TVCamara2.br",
        "title": "TV Câmara 2",
        "category": "Legislativo & Público",
        "country": "BR",
        "region": "Brasil (Federal)",
        "quality": "Indisponível",
        "accessStatus": "unavailable",
        "playbackMode": "none",
        "officialWebsite": "https://www.camara.leg.br/tv",
        "authorizationEvidence": "Sem stream ativo no iptv-org; endpoint stream3.camara.gov.br/tv2/manifest.m3u8 retornou HTTP 404 durante validação.",
    },
    {
        "channelId": "aula-parana",
        "iptvOrgId": "AulaParana.br",
        "title": "Aula Paraná",
        "category": "Paraná (Regional)",
        "country": "BR",
        "region": "Paraná",
        "quality": "Indisponível",
        "accessStatus": "unavailable",
        "playbackMode": "none",
        "officialWebsite": "https://www.educacao.pr.gov.br/",
        "authorizationEvidence": "Catalogado na base iptv-org sem stream ativo (streams=0).",
    },
    {
        "channelId": "nasa-tv-legacy",
        "iptvOrgId": "NASATV.us",
        "title": "NASA TV (Legado → NASA+)",
        "category": "Ciência & Cultura",
        "country": "US",
        "region": "EUA • Global",
        "quality": "Indisponível",
        "accessStatus": "unavailable",
        "playbackMode": "none",
        "officialWebsite": "https://plus.nasa.gov/",
        "authorizationEvidence": "Feed linear legado sem stream HLS ativo no iptv-org (substituído oficialmente pela plataforma NASA+).",
    },
]


def main() -> None:
    channels_raw = json.loads((API_DIR / "channels.json").read_text(encoding="utf-8"))
    streams_raw = json.loads((API_DIR / "streams.json").read_text(encoding="utf-8"))
    guides_raw = json.loads((API_DIR / "guides.json").read_text(encoding="utf-8"))
    blocklist_raw = json.loads((API_DIR / "blocklist.json").read_text(encoding="utf-8"))

    ch_map = {c["id"]: c for c in channels_raw}
    blk_map = {b["channel"]: b.get("reason", "blocked") for b in blocklist_raw}

    guides_by_ch: dict[str, list[dict[str, Any]]] = {}
    for g in guides_raw:
        cid = g.get("channel")
        if cid:
            guides_by_ch.setdefault(cid, []).append(g)

    streams_by_ch: dict[str, list[dict[str, Any]]] = {}
    for s in streams_raw:
        cid = s.get("channel")
        if cid:
            streams_by_ch.setdefault(cid, []).append(s)

    seen_ids: set[str] = set()
    normalized_channels: list[dict[str, Any]] = []

    for spec in CURATED_SPECS:
        cid = spec["channelId"]
        if cid in seen_ids:
            raise ValueError(f"Duplicate channelId detected: {cid}")
        seen_ids.add(cid)

        org_id = spec.get("iptvOrgId")
        org_ch = ch_map.get(org_id) if org_id else None
        org_guides = guides_by_ch.get(org_id, []) if org_id else []
        org_streams = streams_by_ch.get(org_id, []) if org_id else []
        blk_reason = blk_map.get(org_id) if org_id else None

        access_status = spec.get("accessStatus", "official_site_only")
        playback_mode = spec.get("playbackMode", "external_link" if access_status == "official_site_only" else "none")
        country = spec.get("country") or (org_ch.get("country") if org_ch else "BR")
        languages = spec.get("languages") or COUNTRY_LANG_DEFAULT.get(country, ["por"])

        epg_sites = sorted({g.get("site") for g in org_guides if g.get("site")})
        epg_info = {
            "available": len(org_guides) > 0,
            "guidesCount": len(org_guides),
            "primarySite": epg_sites[0] if epg_sites else None,
            "sites": epg_sites[:3],
        }

        default_evidence = (
            "Catalogado via iptv-org/database. Sem evidência expressa de autorização para "
            "reprodução direta em players de terceiros; acesso mantido exclusivamente via site oficial."
        )
        if blk_reason and access_status == "restricted":
            default_evidence = f"Bloqueado na blocklist oficial do iptv-org (motivo: {blk_reason})."

        entry: dict[str, Any] = {
            "channelId": cid,
            "iptvOrgId": org_id,
            "title": spec["title"],
            "category": spec["category"],
            "country": country,
            "region": spec["region"],
            "languages": languages,
            "quality": spec["quality"],
            "isLive": playback_mode in ("hls_direct", "official_embed"),
            "accessStatus": access_status,
            "playbackMode": playback_mode,
            "streamUrl": spec.get("streamUrl"),
            "embedUrl": spec.get("embedUrl"),
            "officialWebsite": spec.get("officialWebsite") or (org_ch.get("website") if org_ch else None),
            "sourceOrigin": spec.get("sourceOrigin", "iptv-org API/Database (channels.json + guides.json)"),
            "authorizationEvidence": spec.get("authorizationEvidence", default_evidence),
            "epg": epg_info,
            "iptvOrgStats": {
                "listedStreamsCount": len(org_streams),
                "httpsStreamsCount": sum(1 for s in org_streams if str(s.get("url", "")).startswith("https://")),
                "blocklistReason": blk_reason,
            },
        }
        if "technicalValidation" in spec:
            entry["technicalValidation"] = spec["technicalValidation"]

        normalized_channels.append(entry)

    counts = {
        "total": len(normalized_channels),
        "authorized_direct": sum(1 for c in normalized_channels if c["accessStatus"] == "authorized_direct"),
        "official_embed": sum(1 for c in normalized_channels if c["accessStatus"] == "official_embed"),
        "official_site_only": sum(1 for c in normalized_channels if c["accessStatus"] == "official_site_only"),
        "restricted": sum(1 for c in normalized_channels if c["accessStatus"] == "restricted"),
        "unavailable": sum(1 for c in normalized_channels if c["accessStatus"] == "unavailable"),
        "with_epg": sum(1 for c in normalized_channels if c["epg"]["available"]),
    }

    catalog_doc = {
        "schemaVersion": "2.0.0",
        "generatedAt": "2027-01-01T14:25:00Z",
        "source": "iptv-org API/Database/EPG (channels, streams, guides, blocklist) + portais oficiais verificados",
        "summary": counts,
        "channels": normalized_channels,
    }

    out_json = REPO_ROOT / "data" / "catalog.json"
    out_json.write_text(json.dumps(catalog_doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    # Gera relatório R03-SOURCES-AND-PERMISSIONS.md
    md_lines = [
        "# Vito IPTV — R03: Relatório de Fontes, Permissões e Validação Técnica",
        "",
        "## Resumo do Catálogo Deduplicado",
        "",
        f"- **Base consultada (`iptv-org/api`)**: `{len(channels_raw)}` canais, `{len(streams_raw)}` streams, `{len(guides_raw)}` guias EPG e `{len(blocklist_raw)}` registros na blocklist oficial.",
        f"- **Total catalogado e normalizado no Vito IPTV**: **{counts['total']} canais** (deduplicados por `channelId` / `iptvOrgId`).",
        f"- **Reprodução direta autorizada (`authorized_direct`)**: **{counts['authorized_direct']}**",
        f"- **Player / Embed oficial (`official_embed`)**: **{counts['official_embed']}**",
        f"- **Apenas site oficial (`official_site_only`)**: **{counts['official_site_only']}**",
        f"- **Restritos (`restricted`)**: **{counts['restricted']}**",
        f"- **Fontes indisponíveis (`unavailable`)**: **{counts['unavailable']}**",
        f"- **Canais com metadados de EPG vinculados (`guides.json`)**: **{counts['with_epg']}**",
        "",
        "> **Regra de Governança**: presença em playlist pública ou resposta HTTP 200 **não** comprova autorização de redistribuição. O Vito IPTV não retransmite vídeo por infraestrutura própria e habilita playback apenas para sinais expressamente autorizados ou players/embeds oficiais de primeira parte.",
        "",
        "## Sinais Habilitados para Reprodução (Com Evidência)",
        "",
        "| Canal | Modo | Origem / Endpoint | Validação Técnica (HTTPS / CORS / Codecs) | Evidência de Autorização |",
        "| :--- | :--- | :--- | :--- | :--- |",
    ]
    for c in normalized_channels:
        if c["accessStatus"] in ("authorized_direct", "official_embed"):
            tv = c.get("technicalValidation", {})
            ep = c.get("streamUrl") or c.get("embedUrl") or "-"
            tech = f"HTTPS={tv.get('https')} | HTTP {tv.get('httpStatus')} | CORS={tv.get('cors')} | Codecs={', '.join(tv.get('codecs', []))}"
            md_lines.append(f"| {c['title']} | `{c['accessStatus']}` | `{ep}` | {tech} | {c['authorizationEvidence']} |")

    md_lines += [
        "",
        "## Catálogo Completo por Status de Acesso",
        "",
        "| Canal | ID `iptv-org` | País | Categoria | Status | EPG (`guides.json`) | Site Oficial |",
        "| :--- | :--- | :--- | :--- | :--- | :--- | :--- |",
    ]
    for c in normalized_channels:
        epg_txt = f"Sim ({c['epg']['guidesCount']} guias)" if c["epg"]["available"] else "Não"
        web = c.get("officialWebsite") or "-"
        md_lines.append(
            f"| {c['title']} | `{c['iptvOrgId'] or 'n/a'}` | {c['country']} | {c['category']} | `{c['accessStatus']}` | {epg_txt} | {web} |"
        )

    out_md = REPO_ROOT / "docs" / "R03-SOURCES-AND-PERMISSIONS.md"
    out_md.write_text("\n".join(md_lines) + "\n", encoding="utf-8")
    print("CATALOG_GENERATED:", json.dumps(counts, ensure_ascii=False))


if __name__ == "__main__":
    main()
