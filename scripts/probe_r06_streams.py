#!/usr/bin/env python3
"""
Vito IPTV R06 — Sondagem técnica de disponibilidade real (HTTPS, HTTP 200, CORS, #EXTM3U, codecs e resoluções)
priorizando emissoras públicas, legislativas, educativas, regionais brasileiras e feeds FAST/internacionais abertos.
"""

import json
import re
import ssl
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed

API_DIR = "/tmp/iptv-org-api"
OUT_PATH = "/tmp/r06_verified_streams.json"
UA = "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)"

# Emissoras comerciais de TV fechada conhecidas (catalogadas separadamente como subscription_required)
SUBSCRIPTION_NETWORKS = {
    "globonews", "sportv", "premiere", "combate", "multishow", "gnt", "gloob",
    "bandsports", "bandnews", "espn", "telecine", "hbo", "warner", "tnt",
    "discovery", "axn", "sony", "cartoon network", "nickelodeon", "disney",
    "paramount", "history", "a&e", "lifetime", "cinemax", "universal", "star channel",
    "comedy central", "mtv", "megapix", "canal brasil", "viva", "bis", "off",
}

INTL_PUBLIC_FAST_IDS = {
    "EuronewsPortuguese.fr", "DW.de", "DWEnglish.de", "NHKWorldJapan.jp",
    "AlJazeera.qa", "AlJazeeraEnglish.qa", "France24.fr", "France24English.fr",
    "RTPInternacional.pt", "RTP3.pt", "NASAPlus.us", "BloombergTV.us",
    "ABCNewsLive.us", "CBSNews.us", "NBCNewsNow.us", "ReutersTV.uk",
    "CGTN.cn", "TRTWorld.tr", "ArirangTV.kr", "RedBullTV.at",
}


def is_subscription_brand(name: str, cid: str) -> bool:
    low = f"{name} {cid}".lower()
    return any(brand in low for brand in SUBSCRIPTION_NETWORKS)


def main() -> None:
    channels = json.load(open(f"{API_DIR}/channels.json", encoding="utf-8"))
    streams = json.load(open(f"{API_DIR}/streams.json", encoding="utf-8"))
    blocklist = {b["channel"] for b in json.load(open(f"{API_DIR}/blocklist.json", encoding="utf-8"))}

    ch_map = {c["id"]: c for c in channels}

    candidates = []
    seen_url = set()
    for s in streams:
        cid = s.get("channel") or ""
        url = s.get("url") or ""
        if not cid or cid in blocklist or url in seen_url:
            continue
        if not url.startswith("https://") or s.get("http_referrer") or s.get("user_agent"):
            continue
        ch = ch_map.get(cid)
        if not ch or ch.get("closed") or ch.get("is_nsfw"):
            continue
        country = ch.get("country", "")
        name = ch.get("name", cid)
        if country == "BR":
            if is_subscription_brand(name, cid):
                continue
            seen_url.add(url)
            candidates.append((cid, name, country, ch, url))
        elif cid in INTL_PUBLIC_FAST_IDS:
            seen_url.add(url)
            candidates.append((cid, name, country, ch, url))

    br_c = sum(1 for c in candidates if c[2] == "BR")
    intl_c = len(candidates) - br_c
    print(f"Candidatos para sondagem: total={len(candidates)} BR={br_c} INTL={intl_c}")

    ctx = ssl.create_default_context()

    def probe(item):
        cid, name, country, ch, url = item
        try:
            req = urllib.request.Request(
                url,
                headers={"User-Agent": UA, "Origin": "https://vito-iptv.ctrls.dev.br"},
            )
            with urllib.request.urlopen(req, timeout=6, context=ctx) as resp:
                status = resp.status
                acao = resp.headers.get("Access-Control-Allow-Origin", "")
                body = resp.read(8192).decode("utf-8", errors="ignore")
                if status != 200 or "#EXTM3U" not in body:
                    return None
                if not (acao == "*" or "vito-iptv.ctrls.dev.br" in acao):
                    return None
                if "METHOD=SAMPLE-AES" in body or "urn:uuid:" in body.lower():
                    return None

                codecs_raw = re.findall(r'CODECS="([^"]+)"', body)
                flat_codecs = []
                for cstr in codecs_raw:
                    for tok in cstr.split(","):
                        tok = tok.strip()
                        if tok and tok not in flat_codecs:
                            flat_codecs.append(tok)

                resolutions = sorted(set(re.findall(r"RESOLUTION=(\d+x\d+)", body)))
                return {
                    "iptvOrgId": cid,
                    "name": name,
                    "country": country,
                    "categories": ch.get("categories", []),
                    "network": ch.get("network"),
                    "website": ch.get("website"),
                    "url": url,
                    "cors": acao,
                    "httpStatus": status,
                    "codecs": flat_codecs[:8],
                    "resolutions": resolutions[:6],
                    "isMaster": "#EXT-X-STREAM-INF" in body,
                }
        except Exception:
            return None

    verified = []
    with ThreadPoolExecutor(max_workers=24) as pool:
        futures = [pool.submit(probe, item) for item in candidates]
        for fut in as_completed(futures):
            res = fut.result()
            if res:
                verified.append(res)

    by_id = {}
    for r in verified:
        cid = r["iptvOrgId"]
        if cid not in by_id or (r["isMaster"] and not by_id[cid]["isMaster"]):
            by_id[cid] = r

    final = sorted(by_id.values(), key=lambda x: (0 if x["country"] == "BR" else 1, x["name"].lower()))
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(final, f, ensure_ascii=False, indent=2)

    br = [x for x in final if x["country"] == "BR"]
    intl = [x for x in final if x["country"] != "BR"]
    print(f"VERIFIED_LIVE_HTTPS_CORS: total={len(final)} BR={len(br)} INTL={len(intl)}")
    for x in br[:50]:
        print(f"  [BR] {x['iptvOrgId']:30s} | {x['name'][:28]:28s} | cats={x['categories']} | res={x['resolutions'][:2]}")
    print(f"  ... ({max(0, len(br) - 50)} canais BR adicionais)")
    for x in intl:
        print(f"  [{x['country']}] {x['iptvOrgId']:30s} | {x['name'][:28]:28s} | res={x['resolutions'][:2]}")


if __name__ == "__main__":
    main()
