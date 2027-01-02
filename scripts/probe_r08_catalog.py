#!/usr/bin/env python3
"""
Vito IPTV R08 — Catalog Expansion Probe & Logo Enrichment Script.

Fetches official iptv-org APIs (channels, logos, streams, guides, blocklist)
using Python stdlib only, builds a strictly validated HTTPS logoUrl map by
iptvOrgId, and runs a strict 3-stage HLS technical probe on prioritized open,
FAST, and Brazilian regional/educational entertainment candidates:
  Stage 1: Master #EXTM3U over HTTPS (non-private) + CORS + no DRM + AVC-compat
  Stage 2: Variant media playlist (#EXTINF) HTTP 200 + HTTPS + CORS + no DRM
  Stage 3: First segment Range: bytes=0-511 HTTP 200/206 + HTTPS + CORS + bytes

Outputs scratch artifacts (not committed) to /tmp/r08_probe_results.json and
/tmp/r08_logo_map.json.
"""

from __future__ import annotations

import argparse
import ipaddress
import json
import re
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

API_BASE = "https://iptv-org.github.io/api"
API_FILES = ("channels.json", "logos.json", "streams.json", "guides.json", "blocklist.json")
API_DIR = Path("/tmp/iptv-org-api")
OUT_PROBE_PATH = Path("/tmp/r08_probe_results.json")
OUT_LOGO_PATH = Path("/tmp/r08_logo_map.json")

REPO_ROOT = Path(__file__).resolve().parent.parent
ORIGIN_HEADER = "https://vito-iptv.ctrls.dev.br"
UA = "VitoIPTV-R08-CatalogProbe/1.0 (+https://vito-iptv.ctrls.dev.br)"

TARGET_CATS = {
    "kids", "animation", "movies", "series", "classic", "sports", "outdoor",
    "documentary", "science", "travel", "music", "entertainment", "comedy",
    "lifestyle", "cooking", "education", "culture", "auto", "family",
}

TARGET_COUNTRIES = {
    "BR", "PT", "US", "GB", "CA", "FR", "DE", "ES", "MX", "AR",
    "CO", "CL", "IT", "JP", "KR", "AT", "AU", "NZ", "CH", "NL",
}

# Commercial pay-TV brands — NEVER promote unauthorized rebroadcasts.
PAYTV_BRANDS = (
    "cartoon network", "tooncast", "hbo", "tnt", "warner", "discovery",
    "animal planet", "national geographic", "nat geo", "espn", "sportv",
    "telecine", "nickelodeon", "nick jr", "nicktoons", "cartoonito", "axn",
    "sony channel", "sony movies", "sony pix", "globonews", "premiere",
    "combate", "multishow", "gnt", "gloob", "bandsports", "bandnews",
    "disney", "star channel", "star life", "cinemax", "universal tv",
    "universal cinema", "studio universal", "paramount", "history",
    "a&e", "a+e", "lifetime", "megapix", "canal brasil", "canal viva",
    "canal off", "canal bis", "comedy central", "mtv", "fox sports",
    "fox news", "syfy", "boomerang", "dreamworks", "baby tv", "amc",
    "curta!", "arte1", "tc action", "tc cult", "tc fun", "tc pipoca",
    "tc premium", "tc touch", "tcm", "tbs", "trutv", "fx ", "space ",
    "hgtv", "tlc", "food network", "investigação discovery", "id ",
    "eurochannel", "cnn", "cnbc", "msnbc", "sky sports", "dazn",
    "showtime", "starz", "peacock", "apple tv", "prime video", "netflix",
)

# Major Brazilian commercial broadcast networks — skip generic/unverified hosts.
BR_MAJOR_COMMERCIAL_NETWORKS = (
    "rede globo", "tv globo", "globo ", "rpc tv", "sbt", "record tv",
    "recordtv", "rede record", "redetv", "rede tv", "bandeirantes",
    "tv band", "band ",
)

# Recognized legitimate FAST / public broadcaster CDN domains.
TRUSTED_FAST_OR_PUBLIC_DOMAINS = (
    "amagi.tv", "wurl.com", "otteravision.com", "cloudfront.net",
    "mediatailor.", "akamaized.net", "dai.google.com", "fastly.net",
    "pluto.tv", "its-newid.net", "plex.tv", "xumo.com", "rakuten.tv",
    "uplynk.com", "llnwd.net", "redbull.tv", "france24.com", "getaj.net",
    "stingray.com", "vevo.com", "distro.tv", "samsungtvplus", "lgchannels",
    "ebc.com.br", "tvcultura.com.br", "camara.gov.br", "senado.leg.br",
    "procergs.com.br", "al.pr.leg.br", "tvufop.com.br", "usp.br", "unesp.br",
    "unicamp.br", "ufrj.br", "ufmg.br", "ufsc.br", "ufrgs.br", "unb.br",
    "rtve.es", "cbc.ca", "pbs.org", "rai.it", "arte.tv", "dw.com", "nhk",
)

# Brazilian regional/public/educational HLS hosts frequently used by open stations.
BR_OPEN_HOSTS = (
    "jmvstream.com", "streamlock.net", "cloudecast.com", "zoeweb.tv",
    "logicahost.com.br", "wisestream.io", "ciclano.io", "cdn.jmvstream.com",
    "live.tv", "video.tvcultura", "ebc.com.br", "camara.gov.br",
    "procergs.com.br", "alep", "assembleia", "unicamp", "usp.br", "univesp",
    "tvbrasil", "gov.br", "leg.br", "edu.br", "org.br",
)

# Block shady/ephemeral hosts or religious/non-target categories.
EXCLUDED_CATEGORIES = {"religious", "shop", "xxx", "weather"}
EXCLUDED_CHANNEL_IDS = {
    "record.br", "boasnovas.br", "pureflixtv.us", "redesptv.br",
    "sonyonefavoris.fr", "sonyonehitsaction.fr", "sonyonehitscomedie.fr",
}
SUSPICIOUS_URL_TOKENS = (
    "token=", "signature=", "expires=", "auth=", "hdnea=", "wmhash=",
    "eyjhbGci".lower(), "127.0.0.1", "localhost", "0.0.0.0", "utfpr",
    "iptv.", "restream", "jmp2.uk",
)

# Logo URL validation preferences.
LOGO_FORMAT_RANK = {"PNG": 0, "WEBP": 1, "SVG": 2, "JPEG": 3, "JPG": 3}
ALLOWED_LOGO_FORMATS = set(LOGO_FORMAT_RANK.keys())
ALLOWED_LOGO_EXTS = (".png", ".webp", ".svg", ".jpg", ".jpeg")


def is_public_https_url(url: str) -> bool:
    if not url or not isinstance(url, str):
        return False
    if any(ch in url for ch in (" ", "\n", "\r", "\t")):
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
    if not host:
        return False
    if host in ("localhost", "localhost.localdomain") or host.endswith(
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


def is_valid_logo_url(url: str, fmt: str | None) -> bool:
    if not is_public_https_url(url):
        return False
    low = url.lower()
    if low.startswith(("data:", "javascript:", "blob:")) or "utfpr" in low:
        return False
    if len(url) > 260:
        return False
    parsed = urllib.parse.urlparse(url)
    path_low = parsed.path.lower()
    fmt_up = (fmt or "").upper()
    if fmt_up and fmt_up not in ALLOWED_LOGO_FORMATS:
        return False
    if not fmt_up and not path_low.endswith(ALLOWED_LOGO_EXTS):
        return False
    # Reject obviously dynamic query-parameterized tracking images
    if any(tok in low for tok in ("proxy", "redirect", "token=")):
        return False
    return True


def fetch_api_files(refresh: bool) -> None:
    API_DIR.mkdir(parents=True, exist_ok=True)
    for name in API_FILES:
        dest = API_DIR / name
        if dest.exists() and not refresh and dest.stat().st_size > 100:
            continue
        url = f"{API_BASE}/{name}"
        print(f"Downloading {url} ...")
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=30) as resp:
            dest.write_bytes(resp.read())


def build_logo_map(logos_raw: list[dict]) -> dict[str, str]:
    candidates: dict[str, list[tuple[tuple, str]]] = {}
    for item in logos_raw:
        cid = item.get("channel")
        url = (item.get("url") or "").strip()
        fmt = item.get("format")
        if not cid or not is_valid_logo_url(url, fmt):
            continue
        if "utfpr" in cid.lower():
            continue
        in_use = bool(item.get("in_use", False))
        feed = item.get("feed")
        tags = {str(t).lower() for t in (item.get("tags") or [])}
        width = item.get("width") or 0
        height = item.get("height") or 0
        fmt_up = (fmt or "").upper()
        if not fmt_up:
            for ext in ALLOWED_LOGO_EXTS:
                if urllib.parse.urlparse(url).path.lower().endswith(ext):
                    fmt_up = ext.lstrip(".").upper()
                    break
        fmt_rank = LOGO_FORMAT_RANK.get(fmt_up, 9)

        # Prefer in_use, non-feed-specific, color/white/transparent (avoid pure black on dark UI),
        # PNG/WebP/SVG, reasonable dimensions, and reliable CDNs.
        host = (urllib.parse.urlparse(url).hostname or "").lower()
        cdn_rank = 0 if host in (
            "i.imgur.com", "upload.wikimedia.org", "images.pluto.tv",
            "provider-static.plex.tv", "d2n0069hmnqmmx.cloudfront.net",
            "dtil.tmsimg.com", "thumb.wikimedia.org",
        ) else 1
        dim_rank = 0 if (120 <= width <= 1200 or 120 <= height <= 1200 or width == 0) else 1
        black_penalty = 1 if ("black" in tags and "color" not in tags and "white" not in tags) else 0
        score = (
            0 if in_use else 1,
            0 if not feed else 1,
            black_penalty,
            fmt_rank,
            cdn_rank,
            dim_rank,
            len(url),
            url,
        )
        candidates.setdefault(cid, []).append((score, url))

    logo_map: dict[str, str] = {}
    for cid, entries in candidates.items():
        entries.sort(key=lambda pair: pair[0])
        logo_map[cid] = entries[0][1]
    return logo_map


def is_paytv_or_blocked_brand(name: str, cid: str, network: str | None) -> bool:
    low = f" {name} {cid} {network or ''} ".lower()
    if "utfpr" in low:
        return True
    if any(b in low for b in PAYTV_BRANDS):
        return True
    return False


def is_br_major_commercial_on_generic_host(name: str, cid: str, network: str | None, url: str) -> bool:
    low_meta = f" {name} {cid} {network or ''} ".lower()
    if any(b in low_meta for b in BR_MAJOR_COMMERCIAL_NETWORKS):
        host = (urllib.parse.urlparse(url).hostname or "").lower()
        official_domains = ("globo.com", "sbt.com.br", "recordtv", "redetv.uol.com.br", "band.uol.com.br")
        if not any(d in host for d in official_domains):
            return True
    return False


def is_trusted_source(url: str, country: str) -> bool:
    low = url.lower()
    if any(tok in low for tok in SUSPICIOUS_URL_TOKENS):
        return False
    if country == "BR":
        return any(d in low for d in TRUSTED_FAST_OR_PUBLIC_DOMAINS) or any(d in low for d in BR_OPEN_HOSTS)
    return any(d in low for d in TRUSTED_FAST_OR_PUBLIC_DOMAINS)


def has_disallowed_drm(manifest_text: str) -> bool:
    low = manifest_text.lower()
    if any(tok in low for tok in (
        "urn:uuid:",
        "com.apple.streamingkeydelivery",
        "com.widevine",
        "com.microsoft.playready",
        "fairplay",
        "widevine",
        "playready",
    )):
        return True
    for line in manifest_text.splitlines():
        stripped = line.strip()
        if stripped.startswith("#EXT-X-KEY:") or stripped.startswith("#EXT-X-SESSION-KEY:"):
            m = re.search(r"METHOD=([^,\s]+)", stripped, re.IGNORECASE)
            if not m or m.group(1).upper() != "NONE":
                return True
    return False


def resolve_first_uri(base_url: str, playlist_text: str) -> str | None:
    for line in playlist_text.splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        return urllib.parse.urljoin(base_url, line)
    return None


def cors_allowed(acao: str) -> bool:
    val = (acao or "").strip()
    return val == "*" or ORIGIN_HEADER in val


def probe_candidate(item: dict, ctx: ssl.SSLContext) -> tuple[dict | None, str]:
    url = item["url"]
    headers = {"User-Agent": UA, "Origin": ORIGIN_HEADER}
    try:
        # Stage 1: Master / root playlist
        req = urllib.request.Request(url, headers=headers)
        with urllib.request.urlopen(req, timeout=5, context=ctx) as resp:
            final_url = resp.geturl()
            if not is_public_https_url(final_url):
                return None, "stage1_redirect_insecure"
            if resp.status != 200:
                return None, f"stage1_http_{resp.status}"
            acao = resp.headers.get("Access-Control-Allow-Origin", "")
            if not cors_allowed(acao):
                return None, "stage1_no_cors"
            body = resp.read(24576).decode("utf-8", errors="ignore")
            if "#EXTM3U" not in body:
                return None, "stage1_not_m3u8"
            if has_disallowed_drm(body):
                return None, "stage1_drm"

            codecs_raw = re.findall(r'CODECS="([^"]+)"', body)
            flat_codecs: list[str] = []
            for cstr in codecs_raw:
                for tok in cstr.split(","):
                    tok = tok.strip()
                    if tok and tok not in flat_codecs:
                        flat_codecs.append(tok)
            has_hevc = any(c.startswith(("hvc1", "hev1")) for c in flat_codecs)
            has_avc = any(c.startswith("avc1") for c in flat_codecs)
            if has_hevc and not has_avc:
                return None, "stage1_hevc_only"

            resolutions = sorted(set(re.findall(r"RESOLUTION=(\d+x\d+)", body)))

            # Stage 2: Variant playlist (#EXTINF)
            media_url = final_url
            media_body = body
            variant_status = resp.status
            if "#EXT-X-STREAM-INF" in body:
                # Prefer an AVC/H.264 variant if multiple exist; fallback to first URI
                variant_url = None
                lines = [ln.strip() for ln in body.splitlines() if ln.strip()]
                for idx, ln in enumerate(lines):
                    if ln.startswith("#EXT-X-STREAM-INF:") and ("avc1" in ln.lower() or "codecs=" not in ln.lower()):
                        for nxt in lines[idx + 1:]:
                            if not nxt.startswith("#"):
                                variant_url = urllib.parse.urljoin(final_url, nxt)
                                break
                        if variant_url:
                            break
                if not variant_url:
                    variant_url = resolve_first_uri(final_url, body)
                if not variant_url or not is_public_https_url(variant_url):
                    return None, "stage2_invalid_variant_url"
                vreq = urllib.request.Request(variant_url, headers=headers)
                with urllib.request.urlopen(vreq, timeout=5, context=ctx) as vresp:
                    vfinal = vresp.geturl()
                    if not is_public_https_url(vfinal):
                        return None, "stage2_redirect_insecure"
                    variant_status = vresp.status
                    if vresp.status != 200:
                        return None, f"stage2_http_{vresp.status}"
                    vacao = vresp.headers.get("Access-Control-Allow-Origin", "")
                    if not cors_allowed(vacao):
                        return None, "stage2_no_cors"
                    media_url = vfinal
                    media_body = vresp.read(24576).decode("utf-8", errors="ignore")
                    if "#EXTINF" not in media_body:
                        return None, "stage2_no_extinf"
                    if has_disallowed_drm(media_body):
                        return None, "stage2_drm"
            elif "#EXTINF" not in body:
                return None, "stage2_no_extinf"

            # Stage 3: First segment Range: bytes=0-511
            seg_url = resolve_first_uri(media_url, media_body)
            if not seg_url or not is_public_https_url(seg_url):
                return None, "stage3_invalid_seg_url"
            sreq = urllib.request.Request(seg_url, headers={**headers, "Range": "bytes=0-511"})
            with urllib.request.urlopen(sreq, timeout=5, context=ctx) as sresp:
                if not is_public_https_url(sresp.geturl()):
                    return None, "stage3_redirect_insecure"
                if sresp.status not in (200, 206):
                    return None, f"stage3_http_{sresp.status}"
                sacao = sresp.headers.get("Access-Control-Allow-Origin", "")
                if not cors_allowed(sacao):
                    return None, "stage3_no_cors"
                chunk = sresp.read(64)
                if len(chunk) < 16:
                    return None, "stage3_short_segment"
                seg_status = sresp.status

        result = {
            **item,
            "url": url,
            "httpStatus": 200,
            "variantStatus": variant_status,
            "segmentStatus": seg_status,
            "cors": acao,
            "codecs": flat_codecs[:6],
            "resolutions": resolutions[:6],
            "segmentVerified": True,
        }
        return result, "ok"
    except urllib.error.HTTPError as err:
        return None, f"http_err_{err.code}"
    except Exception:
        return None, "network_or_timeout"


def main() -> None:
    parser = argparse.ArgumentParser(description="Vito IPTV R08 catalog probe & logo enricher")
    parser.add_argument("--refresh", action="store_true", help="Re-download iptv-org API snapshots")
    parser.add_argument("--max-candidates", type=int, default=480, help="Max streams to probe")
    parser.add_argument("--workers", type=int, default=32, help="Concurrent HTTP probe workers")
    args = parser.parse_args()

    t0 = time.monotonic()
    fetch_api_files(refresh=args.refresh)

    channels_raw = json.loads((API_DIR / "channels.json").read_text(encoding="utf-8"))
    logos_raw = json.loads((API_DIR / "logos.json").read_text(encoding="utf-8"))
    streams_raw = json.loads((API_DIR / "streams.json").read_text(encoding="utf-8"))
    guides_raw = json.loads((API_DIR / "guides.json").read_text(encoding="utf-8"))
    blocklist_raw = json.loads((API_DIR / "blocklist.json").read_text(encoding="utf-8"))

    logo_map = build_logo_map(logos_raw)
    OUT_LOGO_PATH.write_text(json.dumps(logo_map, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Built validated HTTPS logo map: {len(logo_map)} channels -> {OUT_LOGO_PATH}")

    guides_by_channel: dict[str, set[str]] = {}
    for g in guides_raw:
        cid = g.get("channel")
        site = g.get("site")
        if cid and site:
            guides_by_channel.setdefault(cid, set()).add(site)

    ch_map = {c["id"]: c for c in channels_raw if c.get("id")}
    blocklist = {b["channel"] for b in blocklist_raw if b.get("channel")}

    curated_meta = json.loads((REPO_ROOT / "data/catalog.metadata.json").read_text(encoding="utf-8"))
    playback_doc = json.loads((REPO_ROOT / "data/playback.approved.json").read_text(encoding="utf-8"))
    restricted_doc = json.loads((REPO_ROOT / "data/catalog.restricted.json").read_text(encoding="utf-8"))

    approved_cids = {p["channelId"] for p in playback_doc["approved"]}
    approved_orgs = {
        c.get("iptvOrgId")
        for c in curated_meta["channels"]
        if c["channelId"] in approved_cids and c.get("iptvOrgId")
    }
    restricted_orgs = {r.get("iptvOrgId") for r in restricted_doc["restricted"] if r.get("iptvOrgId")}

    candidates: list[dict] = []
    seen_ch: set[str] = set()
    for s in streams_raw:
        cid = (s.get("channel") or "").strip()
        url = (s.get("url") or "").strip()
        if not cid or cid in blocklist or cid in approved_orgs or cid in restricted_orgs or cid in seen_ch:
            continue
        if cid.lower() in EXCLUDED_CHANNEL_IDS:
            continue
        if s.get("http_referrer") or s.get("referrer") or s.get("user_agent"):
            continue
        if not is_public_https_url(url):
            continue
        ch = ch_map.get(cid)
        if not ch or ch.get("closed") or ch.get("is_nsfw"):
            continue
        site_low = (ch.get("website") or "").lower()
        if any(tok in site_low for tok in ("rederecord", "boasnovas", "pureflix", "sbt.com.br", "globo.com", "utfpr")):
            continue
        country = (ch.get("country") or "").upper()
        if country not in TARGET_COUNTRIES:
            continue
        cats = set(ch.get("categories") or [])
        if cats and cats.issubset(EXCLUDED_CATEGORIES):
            continue
        if "religious" in cats or "xxx" in cats:
            continue
        name = (ch.get("name") or cid).strip()
        network = ch.get("network")
        if is_paytv_or_blocked_brand(name, cid, network):
            continue
        if country == "BR" and is_br_major_commercial_on_generic_host(name, cid, network, url):
            continue
        is_target_cat = bool(cats & TARGET_CATS) or ("anime" in name.lower())
        if country != "BR" and not is_target_cat:
            continue
        if not is_trusted_source(url, country):
            continue

        seen_ch.add(cid)
        sites = sorted(guides_by_channel.get(cid, set()))
        has_epg = len(sites) > 0
        has_logo = cid in logo_map

        # Priority: BR first, then Anime/Kids, Movies/Series, Sports, Docs/Music, Entertainment/Culture
        # Within each tier, prefer channels that have BOTH logo + EPG!
        if country == "BR" and (is_target_cat or bool(cats & {"news", "general", "legislative"})):
            tier = 1
        elif country == "BR":
            tier = 2
        elif "anime" in name.lower() or bool(cats & {"kids", "animation"}):
            tier = 3
        elif bool(cats & {"movies", "series", "classic"}):
            tier = 4
        elif bool(cats & {"sports", "outdoor"}):
            tier = 5
        elif bool(cats & {"documentary", "science", "music"}):
            tier = 6
        else:
            tier = 7

        candidates.append({
            "priority": (tier, 0 if has_epg else 1, 0 if has_logo else 1, name.lower()),
            "iptvOrgId": cid,
            "name": name,
            "country": country,
            "categories": sorted(cats),
            "network": network,
            "website": ch.get("website") if is_public_https_url(ch.get("website") or "") else None,
            "quality": s.get("quality"),
            "url": url,
            "hasEpg": has_epg,
            "epgSites": sites[:5],
            "guidesCount": len(sites),
            "logoUrl": logo_map.get(cid),
        })

    candidates.sort(key=lambda c: c["priority"])
    selected = candidates[: args.max_candidates]
    for item in selected:
        item.pop("priority", None)

    print(f"Total clean candidates found: {len(candidates)}; probing top {len(selected)} with {args.workers} workers...")

    ctx = ssl.create_default_context()
    verified: list[dict] = []
    reasons: Counter[str] = Counter()

    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futs = [pool.submit(probe_candidate, item, ctx) for item in selected]
        for fut in as_completed(futs):
            res, reason = fut.result()
            reasons[reason] += 1
            if res is not None:
                verified.append(res)

    verified.sort(key=lambda x: (0 if x["country"] == "BR" else 1, 0 if x["hasEpg"] else 1, x["name"].lower()))
    elapsed = round(time.monotonic() - t0, 1)

    by_country = dict(Counter(x["country"] for x in verified).most_common())
    by_primary_cat = dict(Counter((x["categories"][0] if x["categories"] else "general") for x in verified).most_common())

    payload = {
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "elapsedSeconds": elapsed,
        "stats": {
            "totalLogoMappings": len(logo_map),
            "cleanCandidatesPool": len(candidates),
            "probedCount": len(selected),
            "verifiedCount": len(verified),
            "verifiedBR": sum(1 for x in verified if x["country"] == "BR"),
            "verifiedIntl": sum(1 for x in verified if x["country"] != "BR"),
            "verifiedWithEpg": sum(1 for x in verified if x["hasEpg"]),
            "verifiedWithLogo": sum(1 for x in verified if x["logoUrl"]),
            "outcomeBreakdown": dict(reasons.most_common()),
            "verifiedByCountry": by_country,
            "verifiedByPrimaryCategory": by_primary_cat,
        },
        "verified": verified,
    }
    OUT_PROBE_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(payload["stats"], ensure_ascii=False, indent=2))
    print(f"Saved {len(verified)} verified results to {OUT_PROBE_PATH} in {elapsed}s")


if __name__ == "__main__":
    main()
