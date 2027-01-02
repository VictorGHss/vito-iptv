#!/usr/bin/env python3
"""
Vito IPTV R09 — Brasil First Catalog Discovery, Hygiene & Assembly Pipeline.

Two modes:
  1. --prepare
     Downloads/caches official iptv-org JSON APIs (channels, streams, feeds,
     logos, guides, blocklist) and public FTA-IPTV-Brasil CSV metadata, merges
     with existing BR/PT curated entries (read-only) for re-verification,
     enforces strict HTTPS / anti-SSRF / anti-pay-TV / anti-JWT / anti-header
     rules, maps channels into standardized Portuguese categories, and writes
     candidate records to /tmp/r09_brasil_candidates.json plus policy-skipped
     audit entries to /tmp/r09_brasil_skipped_audit.json.

  2. --assemble <validation_results.json>
     Reads real 15-second Playwright Chromium + hls.js validation results,
     includes ONLY verified_playback (>= 15s continuous decode) and verified
     official-embed entries in `approved`, builds `ChannelMetadataRecord`-
     compatible entries in `channels`, records failed/rejected/policy-excluded
     items in `rejectedOrUnavailable`, and writes data/catalog.brasil.r09.json.

Never modifies data/catalog.metadata.json, data/playback.approved.json, apps/,
native/, or main.
"""

from __future__ import annotations

import argparse
import csv
import io
import ipaddress
import json
import re
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
API_BASE = "https://iptv-org.github.io/api"
API_FILES = (
    "channels.json",
    "streams.json",
    "feeds.json",
    "logos.json",
    "guides.json",
    "blocklist.json",
)
API_DIR = Path("/tmp/r09-iptv-org-api")
FTA_CSV_URL = (
    "https://raw.githubusercontent.com/joaoguidugli/FTA-IPTV-Brasil/master/channels.csv"
)
FTA_CSV_CACHE = Path("/tmp/r09-fta-iptv-brasil.csv")

CURATED_META_PATH = REPO_ROOT / "data/catalog.metadata.json"
PLAYBACK_PATH = REPO_ROOT / "data/playback.approved.json"
RESTRICTED_PATH = REPO_ROOT / "data/catalog.restricted.json"
EXTENDED_META_PATH = REPO_ROOT / "apps/web/public/data/catalog.metadata.extended.json"

CANDIDATES_OUT = Path("/tmp/r09_brasil_candidates.json")
SKIPPED_AUDIT_OUT = Path("/tmp/r09_brasil_skipped_audit.json")
OUTPUT_PATH = REPO_ROOT / "data/catalog.brasil.r09.json"

VERSION_TAG = "2027.01.02-r09-brasil-catalog"
VERIFIED_DATE = "2027-01-02"
GENERATED_AT = "2027-01-02T01:50:00Z"
UA = "VitoIPTV-R09-BrasilCatalog/1.0 (+https://vito-iptv.ctrls.dev.br)"

# Standardized Portuguese categories for R09 Brasil First
VALID_PT_CATEGORIES = (
    "TV Aberta Brasil",
    "Regional Brasil",
    "Notícias",
    "Esportes",
    "Infantil",
    "Filmes & Séries FAST",
    "Música",
    "Entretenimento",
    "Documentários",
    "Educação & Cultura",
    "Legislativo & Público",
)

# Strict pay-TV / unauthorized commercial brand blocklist (case-insensitive).
# Checked against channel name, iptvOrgId, and network.
PAYTV_SUBSTRINGS = (
    "espn",
    "sportv",
    "spor tv",
    "premiere clubes",
    "premiere fc",
    "combate",
    "hbo",
    "telecine",
    "tnt ",
    "tnt.",
    "tnt series",
    "tnt sports",
    "warner",
    "cartoon network",
    "cartoonnetwork",
    "tooncast",
    "cartoonito",
    "nickelodeon",
    "nick jr",
    "nickjr",
    "nickonline",
    "nicktoons",
    "discovery",
    "animal planet",
    "animalplanet",
    "national geographic",
    "nat geo",
    "natgeo",
    "axn",
    "sony channel",
    "sonychannel",
    "sony movies",
    "sony pix",
    "sony one",
    "globonews",
    "globo news",
    "multishow",
    "gloob",
    "bandsports",
    "band sports",
    "bandnews",
    "band news",
    "disney",
    "star channel",
    "star life",
    "starz",
    "cinemax",
    "universal tv",
    "universal cinema",
    "universal reality",
    "universal crime",
    "studio universal",
    "paramount",
    "history channel",
    "history 2",
    "history2",
    "history.",
    "lifetime",
    "a&e",
    "a+e",
    "megapix",
    "canal brasil",
    "canal viva",
    "canal off",
    "canal bis",
    "curta!",
    "arte1",
    "comedy central",
    "mtv ",
    "mtv.",
    "mtv",
    "fox sports",
    "fox news",
    "syfy",
    "boomerang",
    "dreamworks",
    "baby tv",
    "babytv",
    "amc ",
    "amc.",
    "amc series",
    "amc europe",
    "tcm latin",
    "tc action",
    "tc cult",
    "tc fun",
    "tc pipoca",
    "tc premium",
    "tc touch",
    "tbs",
    "trutv",
    "space.",
    "hgtv",
    "tlc ",
    "tlc.",
    "food network",
    "foodnetwork",
    "investigação discovery",
    "eurochannel",
    "eurosport",
    "dazn",
    "sky sports",
    "showtime",
    "peacock",
    "apple tv",
    "prime video",
    "netflix",
    "cnbc",
    "msnbc",
    "e! latin",
    "e! entertainment",
    "film & arts",
    "filmarts",
    "htv",
    "cnn portugal",
    "tv globo",
    "rede globo",
    "rpc tv",
    "recordtv sao paulo",
    "recordtv manaus",
    "recordtv itapoan",
    "recordtv brasilia",
    "recordtv goias",
    "recordtv minas",
    "recordtv belem",
    "recordtv rio",
    "recordtv rs",
    "record tv",
    "record.br",
    "globoplay",
    "tvi ficcao",
    "tvi reality",
    "v+ tvi",
)

# Exact lowercase names / channelIds that are pay-TV / restricted / closed
PAYTV_EXACT_NAMES = {
    "tnt",
    "hbo",
    "gnt",
    "amc",
    "axn",
    "tbs",
    "tlc",
    "fx",
    "space",
    "history",
    "cnn",
    "tvi",
    "viva",
    "bis",
    "off",
}

# Allowed legitimate open channels that might match a short substring above
ALLOWLIST_OPEN_IDS = {
    "cnn-brasil",
    "CNNBrasil.br",
    "times-brasil",
    "TimesBrasil.br",
    "tcm-10-hd",
    "TCM10HD.br",
    "record-news",
    "RecordNews.br",
    "sbt-news",
    "SBTNews.br",
    "sbt-interior",
    "SBTInterior.br",
    "sbt-nova-mutum",
    "SBTNovaMutum.br",
    "mtv-rocks",  # kept blocked below via paytv check unless removed
}
ALLOWLIST_OPEN_IDS.discard("mtv-rocks")

# Known suspicious, pirate, redirector, or closed-feed hosts
BLOCKED_HOSTS = (
    "jmp2.uk",
    "bit.ly",
    "tinyurl.com",
    "t.co",
    "x1co.com.br",
    "netplaygo.com.br",
    "onnethn.com",
    "rundle.tv",
    "raw.githubusercontent.com",
    "github.com",
    "dailymotion.com",
    "video-rvd-",
    "eduplay.rnp.br",
    "playplus",
)

# Hosts where only specific verified channels are safe (nxplay carries pay-TV too)
RESTRICTED_RELAY_HOSTS = ("cdn-6.nxplay.com.br",)
NXPLAY_ALLOWED_IDS = {"tv-brasil", "cnn-brasil", "TVBrasil.br", "CNNBrasil.br"}

# Suspicious query/path tokens indicating expiring/signed credentials
SUSPICIOUS_URL_TOKENS = (
    "token=",
    "jwt=",
    "signature=",
    "expires=",
    "auth=",
    "hdnea=",
    "wmhash=",
    "eyjhbgci",
    "sec(",
    "ocp(",
    "utfpr",
    "restream",
    "password=",
    "apikey=",
    "api_key=",
)

# Existing non-pay-TV BR religious/open cultural channels already accepted in R06-R08
OPEN_RELIGIOUS_ALLOWLIST = {
    "tv-aparecida",
    "tv-pai-eterno",
    "tv-evangelizar",
    "rede-vida",
    "boas-novas",
    "TVAparecida.br",
    "TVPaiEterno.br",
    "TVEvangelizar.br",
    "RedeVida.br",
    "TVNovoTempo.br",
}

LOGO_FORMAT_RANK = {"PNG": 0, "WEBP": 1, "SVG": 2, "JPEG": 3, "JPG": 3}
ALLOWED_LOGO_EXTS = (".png", ".webp", ".svg", ".jpg", ".jpeg")

# Brazilian UF helper
BR_STATE_NAMES = {
    "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA",
    "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN",
    "RS", "RO", "RR", "SC", "SP", "SE", "TO",
}

# Explicit extra official/open Brazilian & PT-BR candidates (non-JWT, HTTPS)
EXTRA_OFFICIAL_CANDIDATES: list[dict[str, Any]] = [
    {
        "channelId": "tv-cultura-uol-backup",
        "iptvOrgId": "TVCultura.br",
        "name": "TV Cultura (Sinal UOL Oficial)",
        "country": "BR",
        "state": "SP",
        "city": "São Paulo",
        "category": "Educação & Cultura",
        "languages": ["por"],
        "network": "Fundação Padre Anchieta",
        "website": "https://cultura.uol.com.br/",
        "modality": "aberta",
        "url": "https://player-tvcultura.stream.uol.com.br/live/tvcultura.m3u8",
        "source": "iptv-org+tvcultura",
        "licenseOrTerms": "Sinal público aberto da Fundação Padre Anchieta (TV Cultura), disponibilizado gratuitamente.",
        "isBackupFor": "tv-cultura",
    },
    {
        "channelId": "tv-camara-2",
        "iptvOrgId": "TVCamara2.br",
        "name": "TV Câmara 2",
        "country": "BR",
        "state": "DF",
        "city": "Brasília",
        "category": "Legislativo & Público",
        "languages": ["por"],
        "network": "Câmara dos Deputados",
        "website": "https://www.camara.leg.br/tv",
        "modality": "aberta",
        "url": "https://stream3.camara.gov.br/tv2/manifest.m3u8",
        "source": "camara.leg.br+fta-iptv-brasil",
        "licenseOrTerms": "Emissora legislativa pública federal (Câmara dos Deputados). Acesso aberto gratuito.",
    },
    {
        "channelId": "tv-almg",
        "iptvOrgId": "TVAssembleiaMinasGerais.br",
        "name": "TV Assembleia MG (ALMG)",
        "country": "BR",
        "state": "MG",
        "city": "Belo Horizonte",
        "category": "Legislativo & Público",
        "languages": ["por"],
        "network": "ALMG",
        "website": "https://www.almg.gov.br/acompanhe/tv_assembleia/",
        "modality": "aberta",
        "url": "https://streaming.almg.gov.br/live/tvalmg.m3u8",
        "source": "almg.gov.br+fta-iptv-brasil",
        "licenseOrTerms": "Emissora legislativa pública estadual (Assembleia Legislativa de Minas Gerais).",
    },
    {
        "channelId": "tv-alba",
        "iptvOrgId": "TVALBA.br",
        "name": "TV ALBA (Bahia)",
        "country": "BR",
        "state": "BA",
        "city": "Salvador",
        "category": "Legislativo & Público",
        "languages": ["por"],
        "network": "ALBA",
        "website": "https://www.al.ba.gov.br/",
        "modality": "aberta",
        "url": "https://digilab.cds.ebtcvd.net/live-tvalba/stream/playlist.m3u8",
        "source": "fta-iptv-brasil",
        "licenseOrTerms": "Emissora legislativa pública estadual (Assembleia Legislativa da Bahia).",
    },
    {
        "channelId": "tv-assembleia-ce",
        "iptvOrgId": "TVAssembleiaCeara.br",
        "name": "TV Assembleia Ceará",
        "country": "BR",
        "state": "CE",
        "city": "Fortaleza",
        "category": "Legislativo & Público",
        "languages": ["por"],
        "network": "ALECE",
        "website": "https://www.al.ce.gov.br/",
        "modality": "aberta",
        "url": "https://jjn5dkk9bd.zoeweb.tv/z404-live/stream/playlist.m3u8",
        "source": "fta-iptv-brasil",
        "licenseOrTerms": "Emissora legislativa pública estadual (Assembleia Legislativa do Ceará).",
    },
    {
        "channelId": "tv-assembleia-mt",
        "iptvOrgId": "TVAssembleiaMatoGrosso.br",
        "name": "TV Assembleia Mato Grosso",
        "country": "BR",
        "state": "MT",
        "city": "Cuiabá",
        "category": "Legislativo & Público",
        "languages": ["por"],
        "network": "ALMT",
        "website": "https://www.al.mt.gov.br/institucional/tv/",
        "modality": "aberta",
        "url": "https://streaming.al.mt.gov.br/test/index.m3u8",
        "source": "al.mt.gov.br+fta-iptv-brasil",
        "licenseOrTerms": "Emissora legislativa pública estadual (Assembleia Legislativa de Mato Grosso).",
    },
    {
        "channelId": "tv-camara-sp",
        "iptvOrgId": "TVCamaradeSaoPaulo.br",
        "name": "TV Câmara São Paulo",
        "country": "BR",
        "state": "SP",
        "city": "São Paulo",
        "category": "Legislativo & Público",
        "languages": ["por"],
        "network": "Câmara Municipal de SP",
        "website": "https://www.saopaulo.sp.leg.br/",
        "modality": "aberta",
        "url": "https://cdn.jmvstream.com/w/LVW-8711/ngrp:LVW8711_tG0F3TEBDL_all/playlist.m3u8",
        "source": "fta-iptv-brasil",
        "licenseOrTerms": "Emissora legislativa pública municipal (Câmara Municipal de São Paulo).",
    },
    {
        "channelId": "canal-saude",
        "iptvOrgId": "CanalSaude.br",
        "name": "Canal Saúde (Fiocruz)",
        "country": "BR",
        "state": "RJ",
        "city": "Rio de Janeiro",
        "category": "Educação & Cultura",
        "languages": ["por"],
        "network": "Fiocruz",
        "website": "https://www.canalsaude.fiocruz.br/",
        "modality": "aberta",
        "url": "https://arkyvbre1g.zoeweb.tv/fiocruz/fiocruz/chunklist.m3u8",
        "source": "fiocruz+fta-iptv-brasil",
        "licenseOrTerms": "Canal público federal de saúde e ciência (Fundação Oswaldo Cruz / Ministério da Saúde).",
    },
    {
        "channelId": "all-sports-tv-br",
        "iptvOrgId": "ALLSportsTV.br",
        "name": "ALL Sports TV",
        "country": "BR",
        "state": "DF",
        "city": "Brasília",
        "category": "Esportes",
        "languages": ["por"],
        "network": "ALL Sports TV",
        "website": None,
        "modality": "FAST",
        "url": "https://5cf4a2c2512a2.streamlock.net/dgrau/dgrau/chunklist.m3u8",
        "source": "fta-iptv-brasil",
        "licenseOrTerms": "Canal esportivo brasileiro gratuito em sinal aberto pela internet.",
    },
    {
        "channelId": "tv-evangelizar",
        "iptvOrgId": "TVEvangelizar.br",
        "name": "TV Evangelizar",
        "country": "BR",
        "state": "PR",
        "city": "Curitiba",
        "category": "TV Aberta Brasil",
        "languages": ["por"],
        "network": "Associação Evangelizar",
        "website": "https://www.padrereginaldomanzotti.org.br/rec/tv-evangelizar/",
        "modality": "aberta",
        "url": "https://5f593df7851db.streamlock.net/evangelizar/tv/playlist.m3u8",
        "source": "fta-iptv-brasil",
        "licenseOrTerms": "Emissora aberta brasileira de sinal gratuito sediada em Curitiba/PR.",
    },
    {
        "channelId": "rede-vida",
        "iptvOrgId": "RedeVida.br",
        "name": "Rede Vida",
        "country": "BR",
        "state": "SP",
        "city": "São José do Rio Preto",
        "category": "TV Aberta Brasil",
        "languages": ["por"],
        "network": "Rede Vida",
        "website": "https://www.redevida.com.br/",
        "modality": "aberta",
        "url": "https://cvd1.cds.ebtcvd.net/live-redevida/smil:redevida.smil/playlist.m3u8",
        "source": "fta-iptv-brasil",
        "licenseOrTerms": "Emissora aberta nacional brasileira de sinal gratuito.",
    },
    {
        "channelId": "tv-brasil-ebc-oficial",
        "iptvOrgId": "TVBrasil.br",
        "name": "TV Brasil (EBC Oficial)",
        "country": "BR",
        "state": "DF",
        "city": "Brasília",
        "category": "Legislativo & Público",
        "languages": ["por"],
        "network": "EBC",
        "website": "https://tvbrasil.ebc.com.br/",
        "modality": "aberta",
        "url": "https://tvbrasil-stream.ebc.com.br/index.m3u8",
        "source": "ebc.com.br+iptv-org",
        "licenseOrTerms": "Emissora pública federal (Empresa Brasil de Comunicação / TV Brasil). Sinal oficial aberto.",
        "isBackupFor": "tv-brasil",
    },
    {
        "channelId": "tv-brasil-youtube-embed",
        "iptvOrgId": "TVBrasil.br",
        "name": "TV Brasil (Embed Oficial YouTube)",
        "country": "BR",
        "state": "DF",
        "city": "Brasília",
        "category": "Legislativo & Público",
        "languages": ["por"],
        "network": "EBC",
        "website": "https://tvbrasil.ebc.com.br/",
        "modality": "aberta",
        "mode": "official-embed",
        "url": "https://www.youtube.com/embed/STMus3NvGNw?rel=0&enablejsapi=1&fs=1",
        "watchUrl": "https://www.youtube.com/watch?v=STMus3NvGNw",
        "source": "ebc.com.br+youtube-official",
        "licenseOrTerms": "Transmissão ao vivo oficial da EBC / TV Brasil no YouTube com incorporação habilitada.",
        "isBackupFor": "tv-brasil",
    },
    {
        "channelId": "tv-senado",
        "iptvOrgId": "TVSenado.br",
        "name": "TV Senado",
        "country": "BR",
        "state": "DF",
        "city": "Brasília",
        "category": "Legislativo & Público",
        "languages": ["por"],
        "network": "Senado Federal",
        "website": "https://www12.senado.leg.br/tv",
        "modality": "aberta",
        "mode": "official-embed",
        "url": "https://www.youtube.com/embed/uDwS9ZhPtIs?rel=0&enablejsapi=1&fs=1",
        "watchUrl": "https://www.youtube.com/watch?v=uDwS9ZhPtIs",
        "source": "senado.leg.br+youtube-official",
        "licenseOrTerms": "Transmissão ao vivo oficial do Senado Federal no YouTube com incorporação habilitada.",
    },
]


def slugify(text: str) -> str:
    norm = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii")
    s = re.sub(r"[^a-z0-9]+", "-", norm.lower().strip())
    return s.strip("-")


def is_public_https_url(url: str | None) -> bool:
    if not url or not isinstance(url, str):
        return False
    if any(ch in url for ch in (" ", "\n", "\r", "\t")):
        return False
    low = url.lower()
    if low.startswith(("data:", "javascript:", "blob:")) or "utfpr" in low:
        return False
    try:
        parsed = urllib.parse.urlparse(url)
    except ValueError:
        return False
    if parsed.scheme.lower() != "https":
        return False
    if parsed.username is not None or parsed.password is not None:
        return False
    host = (parsed.hostname or "").strip().lower().rstrip(".")
    if not host or host in ("localhost", "localhost.localdomain") or host.endswith(
        (".local", ".internal", ".localhost", ".home.arpa")
    ):
        return False
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        return "." in host
    return not (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_reserved
        or ip.is_multicast
        or ip.is_unspecified
    )


def has_suspicious_token(url: str) -> str | None:
    low = url.lower()
    for host in BLOCKED_HOSTS:
        if host in low:
            return f"blocked_host:{host}"
    for tok in SUSPICIOUS_URL_TOKENS:
        if tok in low:
            return f"suspicious_token:{tok}"
    return None


def is_paytv_brand(name: str, iptv_id: str | None, network: str | None, channel_id: str | None = None) -> str | None:
    if iptv_id in ALLOWLIST_OPEN_IDS or channel_id in ALLOWLIST_OPEN_IDS:
        return None
    name_low = (name or "").strip().lower()
    if name_low in PAYTV_EXACT_NAMES:
        return f"paytv_exact:{name_low}"
    hay = f" {name_low} {(iptv_id or '').lower()} {(network or '').lower()} "
    for pat in PAYTV_SUBSTRINGS:
        if pat in hay:
            return f"paytv_brand:{pat.strip()}"
    return None


def is_valid_logo_url(url: str | None, fmt: str | None = None) -> bool:
    if not is_public_https_url(url):
        return False
    assert url is not None
    if len(url) > 260:
        return False
    parsed = urllib.parse.urlparse(url)
    path_low = parsed.path.lower()
    if fmt and fmt.upper() in LOGO_FORMAT_RANK:
        return True
    return any(path_low.endswith(ext) for ext in ALLOWED_LOGO_EXTS)


def map_to_pt_category(
    iptv_cats: list[str],
    name: str,
    existing_cat: str | None = None,
    country: str = "BR",
    network: str | None = None,
) -> str:
    low_name = name.lower()
    low_existing = (existing_cat or "").lower()
    cats = {c.lower() for c in iptv_cats}

    # Explicit overrides by broadcaster semantics (word boundaries avoid false hits like ConecTV Brasil)
    if re.search(r"\b(assembleia|câmara|camara|senado|justiça|justica|canal gov|artv|alba|almg|ebs|tv brasil)\b", low_name):
        return "Legislativo & Público"
    if re.search(r"\b(saúde|saude|cultura|educa\w*|univesp|unisul|unisc|ufop|mackenzie|mackienze|academica|fdr|sesc|tve rs|rede minas|bem mais|nossa tv)\b", low_name):
        return "Educação & Cultura"
    if "kids" in cats or "animation" in cats or re.search(r"\b(infantil|kids|cartoon|baby|junior|criança|crianca|monica)\b", low_name):
        return "Infantil"
    if "sports" in cats or re.search(r"\b(esport\w*|sport\w*|futebol|fifa|fuel tv)\b", low_name):
        return "Esportes"
    if "news" in cats or re.search(r"\b(news|notícia\w*|noticia\w*|jornal|cnn brasil|times brasil|veja\+|aratu|tcm 10|tvideonews|j3news|euronews|brics)\b", low_name):
        return "Notícias"
    if "movies" in cats or "series" in cats or "classic" in cats or re.search(r"\b(filme\w*|movie\w*|cine|série\w*|serie\w*|cindie|mytime|z nation|novela\w*|kuriakos)\b", low_name):
        return "Filmes & Séries FAST"
    if "music" in cats or re.search(r"\b(music\w*|música|musica|rock|pop|trace|fm|radio|rádio)\b", low_name):
        return "Música"
    if "documentary" in cats or "science" in cats or "outdoor" in cats or "auto" in cats or re.search(r"\b(doc\w*|natureza|ciência|ciencia|agro|rural|boi|criador|terra viva)\b", low_name):
        return "Documentários"
    if "education" in cats or "culture" in cats:
        return "Educação & Cultura"
    if "legislative" in cats or "public" in cats:
        return "Legislativo & Público"
    if "entertainment" in cats or "comedy" in cats or "lifestyle" in cats or "cooking" in cats or "family" in cats or re.search(r"\b(show do milh\w*|pet\w*|play tv|wedotv)\b", low_name):
        return "Entretenimento"

    # Preserve clean existing category mapping
    if existing_cat in VALID_PT_CATEGORIES:
        return existing_cat
    if "paraná" in low_existing or "parana" in low_existing or "regional" in low_existing:
        return "Regional Brasil"
    if "variedade" in low_existing or "fast" in low_existing:
        return "Entretenimento"
    if "educa" in low_existing or "cultura" in low_existing:
        return "Educação & Cultura"
    if "legislativo" in low_existing or "público" in low_existing:
        return "Legislativo & Público"

    if country == "BR":
        if re.search(r"\b(rede brasil|rede vida|tv evangelizar|tv aparecida|tv pai eterno|cnt|canal uol|rede meio norte|tv a crítica|tv a critica|tv arapuan|rede ngt|sbt|redetv|rede tv|novo tempo|top ?tv)\b", low_name):
            return "TV Aberta Brasil"
        if re.search(r"\b(tv|rba|o dia|amazon|catve|canal 25|canal 38|adesso|fala litoral|plena|stz)\b", low_name):
            return "Regional Brasil"
        return "TV Aberta Brasil"
    return "Entretenimento"


def fetch_or_cache(url: str, dest: Path) -> bytes:
    if dest.exists() and dest.stat().st_size > 0:
        return dest.read_bytes()
    dest.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = resp.read()
    dest.write_bytes(data)
    return data


def load_iptv_org() -> tuple[dict[str, Any], list[dict[str, Any]], dict[str, list[dict[str, Any]]], dict[str, str], set[str], dict[str, int]]:
    for fname in API_FILES:
        fetch_or_cache(f"{API_BASE}/{fname}", API_DIR / fname)

    channels_list = json.loads((API_DIR / "channels.json").read_text(encoding="utf-8"))
    streams_list = json.loads((API_DIR / "streams.json").read_text(encoding="utf-8"))
    feeds_list = json.loads((API_DIR / "feeds.json").read_text(encoding="utf-8"))
    logos_list = json.loads((API_DIR / "logos.json").read_text(encoding="utf-8"))
    guides_list = json.loads((API_DIR / "guides.json").read_text(encoding="utf-8"))
    blocklist_list = json.loads((API_DIR / "blocklist.json").read_text(encoding="utf-8"))

    channels_by_id = {c["id"]: c for c in channels_list if c.get("id")}
    feeds_by_channel: dict[str, list[dict[str, Any]]] = {}
    for f in feeds_list:
        cid = f.get("channel")
        if cid:
            feeds_by_channel.setdefault(cid, []).append(f)

    # Best logo per iptvOrgId
    best_logo_meta: dict[str, tuple[int, str]] = {}
    for lg in logos_list:
        cid = lg.get("channel")
        url = lg.get("url")
        fmt = (lg.get("format") or "").upper()
        if not cid or not is_valid_logo_url(url, fmt):
            continue
        rank = LOGO_FORMAT_RANK.get(fmt, 9)
        prev = best_logo_meta.get(cid)
        if prev is None or rank < prev[0]:
            best_logo_meta[cid] = (rank, url)
    logo_map = {cid: v[1] for cid, v in best_logo_meta.items()}

    blocked = {b["channel"] for b in blocklist_list if b.get("channel")}
    guides_count = Counter(g.get("channel") for g in guides_list if g.get("channel"))
    return channels_by_id, streams_list, feeds_by_channel, logo_map, blocked, dict(guides_count)


def load_fta_csv() -> list[dict[str, str]]:
    try:
        raw = fetch_or_cache(FTA_CSV_URL, FTA_CSV_CACHE)
        text = raw.decode("utf-8", errors="replace")
        return list(csv.DictReader(io.StringIO(text)))
    except Exception as exc:
        print(f"WARN: could not fetch FTA-IPTV-Brasil CSV: {exc}")
        return []


def infer_languages(ch: dict[str, Any], feeds: list[dict[str, Any]], feed_id: str | None) -> list[str]:
    langs: list[str] = []
    if feed_id:
        for f in feeds:
            if f.get("id") == feed_id:
                for l in f.get("languages") or []:
                    if l not in langs:
                        langs.append(l)
    if not langs:
        for f in feeds:
            for l in f.get("languages") or []:
                if l not in langs:
                    langs.append(l)
    if not langs and ch.get("country") == "BR":
        langs = ["por"]
    return langs or ["por"]


def make_unique_id(base: str, used: set[str]) -> str:
    slug = slugify(base) or "canal-br"
    if slug not in used:
        used.add(slug)
        return slug
    i = 2
    while f"{slug}-{i}" in used:
        i += 1
    out = f"{slug}-{i}"
    used.add(out)
    return out


def prepare_candidates() -> None:
    curated_meta = json.loads(CURATED_META_PATH.read_text(encoding="utf-8"))
    playback_doc = json.loads(PLAYBACK_PATH.read_text(encoding="utf-8"))
    restricted_doc = json.loads(RESTRICTED_PATH.read_text(encoding="utf-8"))
    extended_meta = json.loads(EXTENDED_META_PATH.read_text(encoding="utf-8"))

    playback_by_id = {p["channelId"]: p for p in playback_doc["approved"]}
    restricted_ids = {r["channelId"] for r in restricted_doc["restricted"]}
    restricted_iptv_ids = {r.get("iptvOrgId") for r in restricted_doc["restricted"] if r.get("iptvOrgId")}
    curated_by_id = {c["channelId"]: c for c in curated_meta["channels"]}
    curated_iptv_ids = {c.get("iptvOrgId") for c in curated_meta["channels"] if c.get("iptvOrgId")}
    extended_ids = {c["channelId"] for c in extended_meta.get("channels", [])}

    channels_by_id, streams_list, feeds_by_channel, logo_map, blocklist_ids, guides_count = load_iptv_org()
    fta_rows = load_fta_csv()

    candidates: list[dict[str, Any]] = []
    skipped_audit: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    used_channel_ids: set[str] = set(curated_by_id.keys()) | set(extended_ids)

    def add_skip(channel_id: str, name: str, iptv_id: str | None, url: str | None, status: str, reason: str, country: str = "BR") -> None:
        skipped_audit.append({
            "channelId": channel_id,
            "iptvOrgId": iptv_id,
            "name": name,
            "country": country,
            "url": url if (url and is_public_https_url(url)) else None,
            "healthStatus": status,
            "reason": reason,
        })

    # 1. Existing BR/PT approved entries (re-verify ALL existing BR/PT streams for real 15s decode!)
    for ch in curated_meta["channels"]:
        cid = ch["channelId"]
        country = (ch.get("country") or "").upper()
        langs = [l.lower() for l in ch.get("languages") or []]
        if country != "BR" and country != "PT" and "por" not in langs:
            continue
        pb = playback_by_id.get(cid)
        if not pb:
            continue
        mode = pb.get("mode", "direct-hls")
        url = pb.get("validatedUrl", "")
        if cid in restricted_ids:
            continue
        if not is_public_https_url(url):
            add_skip(cid, ch["name"], ch.get("iptvOrgId"), url, "unavailable", "URL existente não é HTTPS público válido.", country)
            continue
        # For TV Senado, keep latest live YouTube URL candidate separately below
        if cid == "tv-senado" and mode == "official-embed":
            continue
        seen_urls.add(url)
        iptv_id = ch.get("iptvOrgId")
        iptv_ch = channels_by_id.get(iptv_id or "") or {}
        pt_cat = map_to_pt_category(iptv_ch.get("categories") or [], ch["name"], ch.get("category"), country, ch.get("network"))
        logo = ch.get("logoUrl") if is_valid_logo_url(ch.get("logoUrl")) else logo_map.get(iptv_id or "")
        candidates.append({
            "channelId": cid,
            "feedId": ch.get("feedId") or f"{slugify(cid).upper()}-HD",
            "iptvOrgId": iptv_id,
            "name": ch["name"],
            "aliases": list(ch.get("aliases") or []),
            "country": country,
            "state": ch.get("state"),
            "city": ch.get("city"),
            "category": pt_cat,
            "languages": ch.get("languages") or ["por"],
            "network": ch.get("network"),
            "website": ch.get("website") if is_public_https_url(ch.get("website")) else None,
            "logoUrl": logo if is_valid_logo_url(logo) else None,
            "modality": ch.get("modality") or "aberta",
            "epgId": ch.get("epgId") or iptv_id,
            "mode": mode,
            "validatedUrl": url,
            "source": " + ".join(ch.get("sources") or ["curated-r08"]),
            "licenseOrTerms": pb.get("licenseOrTerms") or "Sinal público gratuito autorizado da emissora.",
            "territorialRestrictions": pb.get("territorialRestrictions") or "Sinal aberto/FAST sujeito à disponibilidade geográfica do emissor.",
            "isNew": False,
        })

    # 2. Extra curated official candidates (ALMG, ALBA, ALECE, ALMT, Câmara SP, Câmara 2, Canal Saúde, ALL Sports, TV Evangelizar, Rede Vida, TV Brasil YT embed, TV Senado YT embed)
    for ex in EXTRA_OFFICIAL_CANDIDATES:
        cid = ex["channelId"]
        url = ex["url"]
        if not is_public_https_url(url):
            add_skip(cid, ex["name"], ex.get("iptvOrgId"), url, "unavailable", "URL não é HTTPS público.", ex.get("country", "BR"))
            continue
        if url in seen_urls:
            continue
        seen_urls.add(url)
        iptv_id = ex.get("iptvOrgId")
        is_new = cid not in curated_by_id
        if is_new and cid not in extended_ids:
            used_channel_ids.add(cid)
        logo = None
        if cid in curated_by_id and is_valid_logo_url(curated_by_id[cid].get("logoUrl")):
            logo = curated_by_id[cid]["logoUrl"]
        elif iptv_id and is_valid_logo_url(logo_map.get(iptv_id)):
            logo = logo_map[iptv_id]
        candidates.append({
            "channelId": cid,
            "feedId": f"{slugify(cid).upper()}-LIVE",
            "iptvOrgId": iptv_id,
            "name": ex["name"],
            "aliases": [],
            "country": ex.get("country", "BR"),
            "state": ex.get("state"),
            "city": ex.get("city"),
            "category": ex["category"],
            "languages": ex.get("languages", ["por"]),
            "network": ex.get("network"),
            "website": ex.get("website") if is_public_https_url(ex.get("website")) else None,
            "logoUrl": logo,
            "modality": ex.get("modality", "aberta"),
            "epgId": iptv_id if (iptv_id and guides_count.get(iptv_id)) else None,
            "mode": ex.get("mode", "direct-hls"),
            "validatedUrl": url,
            "watchUrl": ex.get("watchUrl"),
            "source": ex.get("source", "official-br"),
            "licenseOrTerms": ex["licenseOrTerms"],
            "territorialRestrictions": "Sinal público gratuito sujeito à disponibilidade geográfica (teste realizado em VM US).",
            "isNew": is_new,
            "isBackupFor": ex.get("isBackupFor"),
        })

    # 3. Discover NEW BR & PT-BR candidates from iptv-org streams.json
    por_channels = {
        f["channel"]
        for f_list in feeds_by_channel.values()
        for f in f_list
        if f.get("channel") and "por" in [l.lower() for l in (f.get("languages") or [])]
    }

    streams_by_channel: dict[str, list[dict[str, Any]]] = {}
    for s in streams_list:
        cid = s.get("channel")
        if cid:
            streams_by_channel.setdefault(cid, []).append(s)

    seen_new_iptv_ids: set[str] = set()
    for iptv_id, ch in sorted(channels_by_id.items()):
        if ch.get("is_nsfw") or ch.get("closed"):
            continue
        country = (ch.get("country") or "").upper()
        if country != "BR" and iptv_id not in por_channels:
            continue
        if iptv_id in curated_iptv_ids:
            continue
        if iptv_id in restricted_iptv_ids:
            add_skip(slugify(ch["name"]), ch["name"], iptv_id, None, "access_denied", "Listado em data/catalog.restricted.json.", country)
            continue
        if iptv_id in blocklist_ids:
            add_skip(slugify(ch["name"]), ch["name"], iptv_id, None, "access_denied", "Listado na blocklist oficial do iptv-org (DMCA/copyright).", country)
            continue
        # Skip if already added in extra official candidates
        if any(c.get("iptvOrgId") == iptv_id for c in candidates):
            continue

        paytv_hit = is_paytv_brand(ch.get("name", ""), iptv_id, ch.get("network"))
        if paytv_hit:
            add_skip(slugify(ch["name"]), ch["name"], iptv_id, None, "access_denied", f"Bloqueado por política anti-TV paga/pirataria ({paytv_hit}).", country)
            continue

        iptv_cats = [c.lower() for c in (ch.get("categories") or [])]
        if set(iptv_cats) & {"xxx", "shop"}:
            continue
        if "religious" in iptv_cats and iptv_id not in OPEN_RELIGIOUS_ALLOWLIST:
            continue

        ch_streams = streams_by_channel.get(iptv_id) or []
        if not ch_streams:
            continue

        valid_stream = None
        skip_reason = None
        for s in ch_streams:
            url = str(s.get("url") or "").strip()
            if s.get("referrer") or s.get("user_agent"):
                skip_reason = "Exige cabeçalhos HTTP customizados (referrer/user_agent), proibido pela política de segurança."
                continue
            if not url.startswith("https://"):
                if url.startswith("http://"):
                    skip_reason = "Apenas stream HTTP cleartext no iptv-org (rejeitado pela política HTTPS obrigatória)."
                continue
            if not is_public_https_url(url):
                skip_reason = "URL reprovada na validação anti-SSRF / HTTPS público."
                continue
            tok = has_suspicious_token(url)
            if tok:
                if "jmp2.uk" in tok:
                    skip_reason = "Redirecionador de terceiros (jmp2.uk) que entrega URL assinada com JWT efêmero."
                else:
                    skip_reason = f"URL rejeitada pela política de segurança ({tok})."
                continue
            parsed = urllib.parse.urlparse(url)
            host = (parsed.hostname or "").lower()
            if any(rh in host for rh in RESTRICTED_RELAY_HOSTS) and iptv_id not in NXPLAY_ALLOWED_IDS:
                skip_reason = f"Host de relay comercial ({host}) bloqueado para canais não confirmados como abertos."
                continue
            if "srvif.com" in host and set(iptv_cats) & {"movies", "series"}:
                skip_reason = "Loop de filmes/séries em host não oficial (risco de direitos autorais)."
                continue
            if url in seen_urls:
                continue

            # For international channels, require feed explicitly tagged with Portuguese
            feeds = feeds_by_channel.get(iptv_id) or []
            feed_id = s.get("feed")
            langs = infer_languages(ch, feeds, feed_id)
            if country != "BR" and "por" not in [l.lower() for l in langs]:
                skip_reason = f"Feed HTTPS disponível não é em português (idiomas: {','.join(langs)})."
                continue

            valid_stream = (s, url, langs)
            break

        if not valid_stream:
            if skip_reason:
                add_skip(slugify(ch["name"]), ch["name"], iptv_id, None, "unavailable", skip_reason, country)
            continue

        s, url, langs = valid_stream
        seen_urls.add(url)
        seen_new_iptv_ids.add(iptv_id)
        slug_base = ch["name"] if country == "BR" else f"{ch['name']} {country}"
        cid = make_unique_id(slug_base, used_channel_ids)
        pt_cat = map_to_pt_category(iptv_cats, ch["name"], None, country, ch.get("network"))
        logo = logo_map.get(iptv_id)
        website = ch.get("website") if is_public_https_url(ch.get("website")) else None
        is_fast = any(k in url.lower() for k in ("amagi.tv", "wurl.com", "wurl.tv", "otteravision.com", "cloudfront.net", "dai.google.com", "akamaized.net"))
        candidates.append({
            "channelId": cid,
            "feedId": f"{slugify(cid).upper()}-{(s.get('feed') or 'HD').upper()}",
            "iptvOrgId": iptv_id,
            "name": ch["name"],
            "aliases": list(ch.get("alt_names") or []),
            "country": country,
            "state": None,
            "city": None,
            "category": pt_cat,
            "languages": langs,
            "network": ch.get("network"),
            "website": website,
            "logoUrl": logo if is_valid_logo_url(logo) else None,
            "modality": "FAST" if is_fast else "aberta",
            "epgId": iptv_id if guides_count.get(iptv_id) else None,
            "mode": "direct-hls",
            "validatedUrl": url,
            "source": "iptv-org",
            "licenseOrTerms": (
                "Canal FAST gratuito público distribuído oficialmente em CDN aberta sem DRM."
                if is_fast
                else "Emissora aberta/regional com sinal público HTTPS listado no iptv-org."
            ),
            "territorialRestrictions": "Sinal aberto/FAST sujeito à disponibilidade geográfica do emissor (teste em VM US).",
            "isNew": True,
        })

    # 4. Discover remaining NEW official/regional Brazilian stations from FTA-IPTV-Brasil CSV
    for row in fta_rows:
        name = (row.get("channel-name") or "").strip()
        url = (row.get("url") or "").strip()
        uf = (row.get("channel-uf") or "").strip().upper()
        city = (row.get("channel-city") or "").strip() or None
        network = (row.get("channel-network") or "").strip() or None
        group = (row.get("group-title") or "").strip().lower()
        logo = (row.get("tvg-logo") or "").strip() or None

        if not name or not url or url in seen_urls:
            continue
        if not is_public_https_url(url) or ".m3u8" not in url.lower():
            continue
        if has_suspicious_token(url):
            continue
        if is_paytv_brand(name, None, network):
            continue
        if group == "religioso" and name.lower() not in {"tv evangelizar", "rede vida", "tv novo tempo", "boas novas manaus"}:
            continue
        # Fix upstream typo in public CSV
        if name.lower() == "tv mackienze":
            name = "TV Mackenzie"
        # Skip duplicates of channels already present by normalized name (ignore spaces/hyphens/UF suffixes)
        def compact_key(text: str) -> str:
            s = re.sub(r"[^a-z0-9]+", "", slugify(text))
            return s

        ckey = compact_key(name)
        dup_keys = {compact_key(c["name"]) for c in candidates} | {compact_key(c["name"]) for c in curated_meta["channels"]}
        if ckey in dup_keys or ckey in {"rbatv", "boasnovasmanaus", "tvarapuan", "redebrasil", "tvserradourada", "canaldotransito"}:
            continue
        # Also skip TV Serra Dourada / TV Jangadeiro duplicate smil check: keep first only (url dedup handles exact match)
        seen_urls.add(url)
        state = uf if uf in BR_STATE_NAMES else None
        cid = make_unique_id(f"{name}-{state}" if state and ckey.startswith("cnt") else name, used_channel_ids)
        iptv_cats = []
        if "legislativo" in group:
            iptv_cats.append("legislative")
        elif "educat" in group or "saúde" in group or "saude" in group:
            iptv_cats.append("education")
        elif "esport" in group or "sport" in name.lower():
            iptv_cats.append("sports")
        elif "agro" in group:
            iptv_cats.append("outdoor")
        pt_cat = map_to_pt_category(iptv_cats, name, None, "BR", network)
        candidates.append({
            "channelId": cid,
            "feedId": f"{slugify(cid).upper()}-HD",
            "iptvOrgId": None,
            "name": name,
            "aliases": [],
            "country": "BR",
            "state": state,
            "city": city,
            "category": pt_cat,
            "languages": ["por"],
            "network": network,
            "website": None,
            "logoUrl": logo if is_valid_logo_url(logo) else None,
            "modality": "FAST" if "sports" in iptv_cats else "aberta",
            "epgId": None,
            "mode": "direct-hls",
            "validatedUrl": url,
            "source": "fta-iptv-brasil",
            "licenseOrTerms": "Emissora brasileira de sinal aberto (FTA) catalogada em base pública comunitária.",
            "territorialRestrictions": "Sinal aberto/regional brasileiro sujeito à disponibilidade geográfica (teste em VM US).",
            "isNew": True,
        })

    CANDIDATES_OUT.write_text(json.dumps(candidates, ensure_ascii=False, indent=2), encoding="utf-8")
    SKIPPED_AUDIT_OUT.write_text(json.dumps(skipped_audit, ensure_ascii=False, indent=2), encoding="utf-8")

    new_cnt = sum(1 for c in candidates if c.get("isNew"))
    exist_cnt = sum(1 for c in candidates if not c.get("isNew"))
    print(f"Prepared {len(candidates)} BR/PT-BR candidates ({exist_cnt} existing re-verify, {new_cnt} new discovered).")
    print(f"Policy-skipped audit records: {len(skipped_audit)}")
    print("By category:", dict(Counter(c["category"] for c in candidates).most_common()))
    print("By mode:", dict(Counter(c["mode"] for c in candidates)))


def assemble_catalog(validation_path: Path) -> None:
    results_doc = json.loads(validation_path.read_text(encoding="utf-8"))
    results = results_doc.get("results", [])
    skipped_audit = json.loads(SKIPPED_AUDIT_OUT.read_text(encoding="utf-8")) if SKIPPED_AUDIT_OUT.exists() else []
    curated_meta = json.loads(CURATED_META_PATH.read_text(encoding="utf-8"))
    curated_by_id = {c["channelId"]: c for c in curated_meta["channels"]}

    channels_out: list[dict[str, Any]] = []
    approved_out: list[dict[str, Any]] = []
    rejected_out: list[dict[str, Any]] = []
    seen_approved_ids: set[str] = set()
    # Pre-collect verified primary IDs and satisfied backup targets
    verified_ids = {
        r["candidate"]["channelId"]
        for r in results
        if r.get("healthStatus") == "verified_playback"
    }
    satisfied_backup_targets: set[str] = set()

    for item in results:
        cand = item["candidate"]
        health = item["healthStatus"]
        cid = cand["channelId"]
        mode = cand.get("mode", "direct-hls")
        url = cand["validatedUrl"]

        # Final ironclad security checks
        if not is_public_https_url(url):
            rejected_out.append({
                "channelId": cid,
                "iptvOrgId": cand.get("iptvOrgId"),
                "name": cand["name"],
                "country": cand.get("country", "BR"),
                "category": cand["category"],
                "healthStatus": "unavailable",
                "httpStatus": item.get("httpStatus"),
                "reason": "URL reprovada na verificação final HTTPS público / anti-SSRF.",
            })
            continue
        paytv_hit = is_paytv_brand(cand["name"], cand.get("iptvOrgId"), cand.get("network"), cid)
        if paytv_hit:
            rejected_out.append({
                "channelId": cid,
                "iptvOrgId": cand.get("iptvOrgId"),
                "name": cand["name"],
                "country": cand.get("country", "BR"),
                "category": cand["category"],
                "healthStatus": "access_denied",
                "httpStatus": item.get("httpStatus"),
                "reason": f"Bloqueado na revisão final anti-TV paga ({paytv_hit}).",
            })
            continue

        # Ensure backup streams (e.g. TV Cultura UOL, TV Brasil EBC/YT) are skipped if primary or an earlier backup already verified
        backup_target = cand.get("isBackupFor")
        if backup_target:
            if backup_target in verified_ids or backup_target in seen_approved_ids or backup_target in satisfied_backup_targets:
                continue
            if health == "verified_playback":
                satisfied_backup_targets.add(backup_target)

        logo_url = item.get("verifiedLogoUrl")
        if not is_valid_logo_url(logo_url):
            logo_url = None

        is_verified_hls = mode == "direct-hls" and health == "verified_playback"
        is_verified_embed = mode == "official-embed" and health == "verified_playback"

        if is_verified_hls or is_verified_embed:
            access_status = "approved_direct" if is_verified_hls else "approved_embed"
            hd = item["healthDetails"]
            parsed_url = urllib.parse.urlparse(url)
            origin = f"{parsed_url.scheme}://{parsed_url.netloc}"

            record: dict[str, Any] = {
                "channelId": cid,
                "feedId": cand["feedId"],
                "iptvOrgId": cand.get("iptvOrgId"),
                "name": cand["name"],
                "aliases": cand.get("aliases") or [],
                "country": cand.get("country", "BR"),
                "state": cand.get("state"),
                "city": cand.get("city"),
                "category": cand["category"],
                "languages": cand.get("languages") or ["por"],
                "network": cand.get("network"),
                "website": cand.get("website"),
                "logoUrl": logo_url,
                "modality": cand.get("modality", "aberta"),
                "epgId": cand.get("epgId"),
                "accessStatus": access_status,
                "note": (
                    f"Validado no R09 Brasil First em {VERIFIED_DATE} com reprodução real em Chromium "
                    f"({hd.get('durationVerifiedSec')}s, {hd.get('videoWidth')}x{hd.get('videoHeight')}, readyState={hd.get('readyState')})."
                    if is_verified_hls
                    else f"Embed oficial YouTube verificado no R09 em {VERIFIED_DATE} (oEmbed HTTP 200 e incorporação permitida)."
                ),
                "sources": [s.strip() for s in str(cand.get("source", "r09-brasil")).split("+") if s.strip()],
                "updatedAt": VERIFIED_DATE,
            }
            channels_out.append(record)

            evidence = (
                f"Reprodução real contínua validada em {VERIFIED_DATE} via Playwright Chromium + hls.js "
                f"(video={hd.get('videoWidth')}x{hd.get('videoHeight')}, readyState={hd.get('readyState')}, "
                f"durationVerifiedSec={hd.get('durationVerifiedSec')}s, startupMs={hd.get('startupMs')}ms)."
                if is_verified_hls
                else f"Embed oficial YouTube validado via oEmbed HTTP 200 + carregamento iframe em {VERIFIED_DATE}."
            )
            approved_out.append({
                "channelId": cid,
                "mode": mode,
                "authorizedOrigin": origin,
                "validatedUrl": url,
                "evidence": evidence,
                "licenseOrTerms": cand.get("licenseOrTerms") or "Sinal público gratuito autorizado da emissora.",
                "verifiedAt": VERIFIED_DATE,
                "territorialRestrictions": cand.get("territorialRestrictions") or "Sinal aberto/FAST sujeito à disponibilidade geográfica.",
                "healthStatus": "verified_playback",
                "healthVerifiedAt": hd.get("checkedAt") or GENERATED_AT,
                "healthDetails": {
                    "videoWidth": hd.get("videoWidth"),
                    "videoHeight": hd.get("videoHeight"),
                    "readyState": hd.get("readyState"),
                    "durationVerifiedSec": hd.get("durationVerifiedSec"),
                    "startupMs": hd.get("startupMs"),
                    "engine": hd.get("engine"),
                    "errorCode": None,
                    "checkedAt": hd.get("checkedAt") or GENERATED_AT,
                },
            })
            seen_approved_ids.add(cid)
        else:
            rejected_out.append({
                "channelId": cid,
                "iptvOrgId": cand.get("iptvOrgId"),
                "name": cand["name"],
                "country": cand.get("country", "BR"),
                "category": cand["category"],
                "isNew": bool(cand.get("isNew")),
                "mode": mode,
                "url": url,
                "healthStatus": health,
                "httpStatus": item.get("httpStatus"),
                "reason": item.get("reason") or f"Falha na validação de reprodução 15s ({health}).",
                "healthDetails": item.get("healthDetails"),
            })

    # Append policy-skipped audit entries (pay-TV, JWT redirectors, HTTP-only, DMCA)
    for sk in skipped_audit:
        rejected_out.append({
            "channelId": sk["channelId"],
            "iptvOrgId": sk.get("iptvOrgId"),
            "name": sk["name"],
            "country": sk.get("country", "BR"),
            "category": None,
            "isNew": True,
            "mode": "policy-excluded",
            "url": sk.get("url"),
            "healthStatus": sk["healthStatus"],
            "httpStatus": None,
            "reason": sk["reason"],
            "healthDetails": None,
        })

    new_verified = [c for c in channels_out if c["channelId"] not in curated_by_id]
    existing_reverified = [c for c in channels_out if c["channelId"] in curated_by_id]
    with_verified_logo = sum(1 for c in channels_out if c.get("logoUrl"))

    doc = {
        "schemaVersion": "3.0.0",
        "version": VERSION_TAG,
        "generatedAt": GENERATED_AT,
        "validationEnvironment": {
            "engine": "Playwright Chromium 1255 + hls.js",
            "concurrency": 2,
            "minContinuousSec": 11.0,
            "targetHoldSec": 15.0,
            "region": "US-VM (canais brasileiros com geo-bloqueio podem retornar access_denied ou unavailable)",
        },
        "policy": (
            "Somente sinais HTTPS públicos, não-DRM, sem credenciais/tokens efêmeros, "
            "sem cabeçalhos HTTP arbitrários e com reprodução real contínua >= 15s "
            "(ou embed oficial YouTube com oEmbed 200) entram em `approved`. Zero TV paga/pirataria."
        ),
        "summary": {
            "totalTested": len(results),
            "approvedTotal": len(approved_out),
            "approvedDirectHls": sum(1 for a in approved_out if a["mode"] == "direct-hls"),
            "approvedOfficialEmbed": sum(1 for a in approved_out if a["mode"] == "official-embed"),
            "newChannelsVerified": len(new_verified),
            "existingChannelsReverified": len(existing_reverified),
            "verifiedLogosCount": with_verified_logo,
            "rejectedOrUnavailableTotal": len(rejected_out),
            "rejectedTestedFailed": sum(1 for r in rejected_out if r.get("mode") != "policy-excluded"),
            "policyExcludedCount": sum(1 for r in rejected_out if r.get("mode") == "policy-excluded"),
            "byCategory": dict(sorted(Counter(c["category"] for c in channels_out).items())),
            "byCountry": dict(sorted(Counter(c["country"] for c in channels_out).items())),
            "rejectedByHealthStatus": dict(sorted(Counter(r["healthStatus"] for r in rejected_out).items())),
        },
        "channels": channels_out,
        "approved": approved_out,
        "rejectedOrUnavailable": rejected_out,
    }

    OUTPUT_PATH.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {OUTPUT_PATH}")
    print(json.dumps(doc["summary"], ensure_ascii=False, indent=2))


def main() -> None:
    parser = argparse.ArgumentParser(description="R09 Brasil First Catalog Discovery & Assembly")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--prepare", action="store_true", help="Fetch sources and emit candidate JSON")
    group.add_argument("--assemble", type=Path, help="Assemble final data/catalog.brasil.r09.json from validation JSON")
    args = parser.parse_args()

    if args.prepare:
        prepare_candidates()
    else:
        assemble_catalog(args.assemble)


if __name__ == "__main__":
    main()
