#!/usr/bin/env python3
"""
Vito IPTV R07 — Sondagem profunda focada em entretenimento (Infantil, Desenhos, Anime,
Filmes, Séries, Esportes, Documentários, Música, Entretenimento, Regionais BR e FAST).

Diferencia HTTP 200 de reprodução confirmada verificando:
  1. HTTPS + HTTP 200 + CORS no manifesto mestre/mídia (#EXTM3U) sem DRM.
  2. Codecs universais (exclui streams exclusivamente HEVC/hvc1).
  3. Cadeia de variante (#EXT-X-STREAM-INF -> media playlist com #EXTINF) + primeiro segmento (.ts/.m4s) HTTP 200/206 + CORS.
"""

import json
import re
import ssl
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed

API_DIR = "/tmp/iptv-org-api"
OUT_PATH = "/tmp/r07_verified_entertainment.json"
UA = "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)"

TARGET_CATS = {
    "kids", "animation", "movies", "series", "classic", "sports", "outdoor",
    "documentary", "science", "travel", "music", "entertainment", "comedy",
    "lifestyle", "cooking",
}

TARGET_COUNTRIES = {"BR", "PT", "US", "GB", "CA", "FR", "DE", "ES", "MX", "AR", "JP", "KR", "AT", "AU"}

# Marcas de TV por assinatura (catalogadas em subscription_required, nunca promovidas a stream direto não autorizado)
PAYTV_BRANDS = {
    "cartoon network", "tooncast", "hbo", "tnt", "warner", "discovery",
    "animal planet", "national geographic", "nat geo", "espn", "sportv",
    "telecine", "nickelodeon", "nick jr", "cartoonito", "axn", "sony channel",
    "globonews", "premiere", "combate", "multishow", "gnt", "gloob",
    "bandsports", "bandnews", "disney", "star channel", "cinemax", "universal",
    "paramount", "history", "a&e", "lifetime", "megapix", "canal brasil",
    "viva", "bis", "off", "comedy central", "mtv", "fox sports", "syfy",
    "boomerang", "dreamworks", "baby tv", "amc", "curta!", "arte1", "tc ",
}

# Domínios reconhecidos de distribuição FAST / pública / regional aberta
FAST_OR_OPEN_DOMAINS = (
    "amagi.tv", "wurl.com", "otteravision.com", "plex.tv", "xumo.com",
    "rakuten.tv", "akamaized.net", "cloudfront.net", "dai.google.com",
    "fastly.net", "jmvstream.com", "streamlock.net", "cloudecast.com",
    "zoeweb.tv", "logicahost.com.br", "wisestream.io", "ebc.com.br",
    "tvcultura.com.br", "camara.gov.br", "procergs.com.br", "tvufop.com.br",
    "zas.media", "leiniao.com", "pishow.tv", "getaj.net", "france24.com",
    "redbull.tv", "pluto.tv", "stirr.com", "tubi", "filmrise", "taste",
    "stingray", "vevo", "qello", "samsung", "lgchannels", "distro.tv",
    "uplynk.com", "bozztv.com", "llnwd.net", "edgio", "bitmovin", "mux.dev",
)


def is_paytv(name: str, cid: str) -> bool:
    low = f"{name} {cid}".lower()
    return any(b in low for b in PAYTV_BRANDS)


def is_known_fast_or_open(url: str, country: str) -> bool:
    low = url.lower()
    if country == "BR":
        return True
    return any(d in low for d in FAST_OR_OPEN_DOMAINS)


def resolve_first_uri(base_url: str, playlist_text: str) -> str | None:
    for line in playlist_text.splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        return urllib.parse.urljoin(base_url, line)
    return None


def main() -> None:
    channels = json.load(open(f"{API_DIR}/channels.json", encoding="utf-8"))
    streams = json.load(open(f"{API_DIR}/streams.json", encoding="utf-8"))
    blocklist = {b["channel"] for b in json.load(open(f"{API_DIR}/blocklist.json", encoding="utf-8"))}
    ch_map = {c["id"]: c for c in channels}

    # Carregar canais já aprovados na R06 para priorizar descobertas novas
    r06_pb = json.load(open("data/playback.approved.json", encoding="utf-8"))
    r06_meta = json.load(open("data/catalog.metadata.json", encoding="utf-8"))
    r06_approved_cids = {p["channelId"] for p in r06_pb["approved"]}
    r06_approved_orgs = {
        c.get("iptvOrgId")
        for c in r06_meta["channels"]
        if c["channelId"] in r06_approved_cids and c.get("iptvOrgId")
    }

    candidates = []
    seen_ch = set()
    for s in streams:
        cid = s.get("channel") or ""
        url = s.get("url") or ""
        if not cid or cid in blocklist or cid in r06_approved_orgs or cid in seen_ch:
            continue
        if not url.startswith("https://") or s.get("http_referrer") or s.get("user_agent"):
            continue
        ch = ch_map.get(cid)
        if not ch or ch.get("closed") or ch.get("is_nsfw"):
            continue
        country = ch.get("country", "")
        if country not in TARGET_COUNTRIES:
            continue
        cats = set(ch.get("categories") or [])
        name = ch.get("name", cid)
        if is_paytv(name, cid):
            continue

        # Priorizar entretenimento/infantil/filmes/séries/esportes/doc/anime/música
        # e canais regionais brasileiros
        is_target_cat = bool(cats & TARGET_CATS) or ("anime" in name.lower())
        if country != "BR" and not is_target_cat:
            continue
        if not is_known_fast_or_open(url, country):
            continue

        seen_ch.add(cid)
        # Priority score: BR entertainment > BR regional > INTL anime/kids/movies/sports/doc/music
        prio = 0
        if country == "BR" and is_target_cat:
            prio = 1
        elif country == "BR":
            prio = 2
        elif "anime" in name.lower() or bool(cats & {"kids", "animation"}):
            prio = 3
        elif bool(cats & {"movies", "series", "classic"}):
            prio = 4
        elif bool(cats & {"sports", "documentary", "science"}):
            prio = 5
        else:
            prio = 6
        candidates.append((prio, cid, name, country, sorted(cats), ch, url))

    candidates.sort(key=lambda x: (x[0], x[2].lower()))
    # Limitar a 450 melhores candidatos para execução rápida e focada
    candidates = candidates[:450]
    print(f"Sondando {len(candidates)} candidatos de entretenimento/FAST/BR com verificação de variante + segmento...")

    ctx = ssl.create_default_context()

    def deep_probe(item):
        prio, cid, name, country, cats, ch, url = item
        headers = {"User-Agent": UA, "Origin": "https://vito-iptv.ctrls.dev.br"}
        try:
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=5, context=ctx) as resp:
                if resp.status != 200:
                    return None
                acao = resp.headers.get("Access-Control-Allow-Origin", "")
                if not (acao == "*" or "vito-iptv.ctrls.dev.br" in acao):
                    return None
                body = resp.read(16384).decode("utf-8", errors="ignore")
                if "#EXTM3U" not in body:
                    return None
                if "METHOD=SAMPLE-AES" in body or "urn:uuid:" in body.lower() or "com.apple.streamingkeydelivery" in body.lower():
                    return None

                codecs_raw = re.findall(r'CODECS="([^"]+)"', body)
                flat_codecs = []
                for cstr in codecs_raw:
                    for tok in cstr.split(","):
                        tok = tok.strip()
                        if tok and tok not in flat_codecs:
                            flat_codecs.append(tok)

                # Excluir streams exclusivamente HEVC/H.265 sem fallback H.264
                has_hevc = any(c.startswith(("hvc1", "hev1")) for c in flat_codecs)
                has_avc = any(c.startswith("avc1") for c in flat_codecs)
                if has_hevc and not has_avc:
                    return None

                resolutions = sorted(set(re.findall(r"RESOLUTION=(\d+x\d+)", body)))

                # Passo 2: verificar media playlist (se for master) e primeiro segmento
                media_url = url
                media_body = body
                if "#EXT-X-STREAM-INF" in body:
                    variant_url = resolve_first_uri(url, body)
                    if not variant_url or not variant_url.startswith("https://"):
                        return None
                    vreq = urllib.request.Request(variant_url, headers=headers)
                    with urllib.request.urlopen(vreq, timeout=5, context=ctx) as vresp:
                        if vresp.status != 200:
                            return None
                        vacao = vresp.headers.get("Access-Control-Allow-Origin", "")
                        if not (vacao == "*" or "vito-iptv.ctrls.dev.br" in vacao):
                            return None
                        media_url = variant_url
                        media_body = vresp.read(16384).decode("utf-8", errors="ignore")
                        if "#EXTINF" not in media_body:
                            return None
                        if "METHOD=SAMPLE-AES" in media_body or "urn:uuid:" in media_body.lower():
                            return None
                elif "#EXTINF" not in body:
                    return None

                # Passo 3: validar primeiro segmento de mídia com Range bytes=0-511
                seg_url = resolve_first_uri(media_url, media_body)
                if not seg_url or not seg_url.startswith("https://"):
                    return None
                sreq = urllib.request.Request(seg_url, headers={**headers, "Range": "bytes=0-511"})
                with urllib.request.urlopen(sreq, timeout=5, context=ctx) as sresp:
                    if sresp.status not in (200, 206):
                        return None
                    sacao = sresp.headers.get("Access-Control-Allow-Origin", "")
                    if not (sacao == "*" or "vito-iptv.ctrls.dev.br" in sacao):
                        return None
                    chunk = sresp.read(64)
                    if len(chunk) < 16:
                        return None

                return {
                    "iptvOrgId": cid,
                    "name": name,
                    "country": country,
                    "categories": cats,
                    "network": ch.get("network"),
                    "website": ch.get("website"),
                    "url": url,
                    "cors": acao,
                    "httpStatus": 200,
                    "codecs": flat_codecs[:6],
                    "resolutions": resolutions[:6],
                    "segmentVerified": True,
                }
        except Exception:
            return None

    verified = []
    with ThreadPoolExecutor(max_workers=28) as pool:
        futs = [pool.submit(deep_probe, item) for item in candidates]
        for fut in as_completed(futs):
            res = fut.result()
            if res:
                verified.append(res)

    verified.sort(key=lambda x: (0 if x["country"] == "BR" else 1, x["name"].lower()))
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(verified, f, ensure_ascii=False, indent=2)

    by_cat = {}
    for x in verified:
        c0 = x["categories"][0] if x["categories"] else "general"
        by_cat[c0] = by_cat.get(c0, 0) + 1

    print(f"R07_DEEP_VERIFIED_NEW: total={len(verified)} BR={sum(1 for x in verified if x['country']=='BR')} INTL={sum(1 for x in verified if x['country']!='BR')}")
    print("Por categoria primária:", json.dumps(by_cat, ensure_ascii=False))
    for x in verified[:60]:
        print(f"  [{x['country']}] {x['iptvOrgId']:30s} | {x['name'][:26]:26s} | cats={x['categories'][:2]} | res={x['resolutions'][:2]}")


if __name__ == "__main__":
    main()
