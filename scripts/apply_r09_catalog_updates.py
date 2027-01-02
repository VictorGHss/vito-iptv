#!/usr/bin/env python3
"""Merge R09 empirical channel health and verified Brasil First additions cleanly.

Idempotent script that:
1. Attaches empirical R09 healthStatus / healthDetails to playback.approved.json.
2. Downgrades unavailable / access_denied streams out of playback.approved.json
   while keeping all channel metadata intact in catalog.metadata.json.
3. Adds newly verified BR / PT-language channels from data/catalog.brasil.r09.json
   without overwriting restricted pay-TV records or creating duplicates against
   apps/web/public/data/catalog.metadata.extended.json.
4. Sorts approved channels prioritizing verified_playback and BR/PT sources.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
EXTENDED_PATH = ROOT / "apps" / "web" / "public" / "data" / "catalog.metadata.extended.json"


def load_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def save_json(path: Path, payload: dict[str, Any]) -> None:
    path.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def health_details_from_probe(rec: dict[str, Any]) -> dict[str, Any]:
    return {
        "videoWidth": rec.get("videoWidth"),
        "videoHeight": rec.get("videoHeight"),
        "readyState": rec.get("readyState"),
        "durationVerifiedSec": rec.get("durationVerifiedSec"),
        "startupMs": rec.get("startupMs"),
        "engine": rec.get("engine"),
        "errorCode": rec.get("errorCode"),
        "checkedAt": rec.get("checkedAt"),
    }


def is_br_or_pt(channel: dict[str, Any]) -> bool:
    if (channel.get("country") or "").upper() == "BR":
        return True
    langs = [str(x).lower() for x in (channel.get("languages") or [])]
    return any(l.startswith("pt") or l == "por" for l in langs)


def main() -> None:
    meta_doc = load_json(DATA_DIR / "catalog.metadata.json")
    playback_doc = load_json(DATA_DIR / "playback.approved.json")
    restricted_doc = load_json(DATA_DIR / "catalog.restricted.json")
    epg_doc = load_json(DATA_DIR / "epg.br.json")
    health_doc = load_json(DATA_DIR / "channel.health.r09.json")
    brasil_doc = load_json(DATA_DIR / "catalog.brasil.r09.json")
    extended_doc = load_json(EXTENDED_PATH)

    restricted_ids = {item["channelId"] for item in restricted_doc.get("restricted", [])}
    health_by_id = {item["channelId"]: item for item in health_doc.get("channels", [])}
    brasil_ch_by_id = {item["channelId"]: item for item in brasil_doc.get("channels", [])}
    brasil_ap_by_id = {item["channelId"]: item for item in brasil_doc.get("approved", [])}

    channels: list[dict[str, Any]] = list(meta_doc.get("channels", []))
    meta_by_id = {c["channelId"]: c for c in channels}

    approved: list[dict[str, Any]] = []
    downgraded_ids: list[str] = []

    for rec in playback_doc.get("approved", []):
        cid = rec["channelId"]
        probe = health_by_id.get(cid)
        br_ap = brasil_ap_by_id.get(cid)
        br_ch = brasil_ch_by_id.get(cid)

        updated = dict(rec)
        if probe:
            status = probe["healthStatus"]
            updated["healthStatus"] = status
            updated["healthVerifiedAt"] = probe.get("checkedAt")
            updated["healthDetails"] = health_details_from_probe(probe)
        elif br_ap and br_ap.get("healthStatus"):
            status = br_ap["healthStatus"]
            updated["healthStatus"] = status
            updated["healthVerifiedAt"] = br_ap.get("healthVerifiedAt")
            updated["healthDetails"] = br_ap.get("healthDetails")
        else:
            status = updated.get("healthStatus", "source_available")

        # Refresh verified HTTPS logo if existing entry had none and Brasil report verified one
        meta_entry = meta_by_id.get(cid)
        if meta_entry and not meta_entry.get("logoUrl") and br_ch and br_ch.get("logoUrl"):
            meta_entry["logoUrl"] = br_ch["logoUrl"]

        if status in ("unavailable", "access_denied"):
            downgraded_ids.append(cid)
            if meta_entry:
                meta_entry["accessStatus"] = "unavailable"
                note = meta_entry.get("note") or ""
                tag = f"R09 probe: {status}"
                if tag not in note:
                    meta_entry["note"] = (note + f" | {tag}").strip(" |")
                meta_entry["updatedAt"] = "2027-01-02"
            continue

        approved.append(updated)

    approved_ids = {rec["channelId"] for rec in approved}
    added_ids: list[str] = []

    for br_ch in brasil_doc.get("channels", []):
        cid = br_ch["channelId"]
        if cid in restricted_ids:
            continue
        br_ap = brasil_ap_by_id.get(cid)
        if not br_ap:
            continue
        if br_ap.get("healthStatus") != "verified_playback":
            continue

        if cid not in meta_by_id:
            new_meta = dict(br_ch)
            new_meta["accessStatus"] = "approved_embed" if br_ap.get("mode") == "official-embed" else "approved_direct"
            new_meta["updatedAt"] = new_meta.get("updatedAt") or "2027-01-02"
            channels.append(new_meta)
            meta_by_id[cid] = new_meta
            added_ids.append(cid)
        else:
            # Ensure promoted existing metadata switches accessStatus cleanly if it wasn't restricted
            if meta_by_id[cid].get("accessStatus") not in ("subscription_required",):
                meta_by_id[cid]["accessStatus"] = (
                    "approved_embed" if br_ap.get("mode") == "official-embed" else "approved_direct"
                )

        if cid not in approved_ids and cid not in downgraded_ids:
            new_ap = dict(br_ap)
            if "technicalValidation" not in new_ap and new_ap.get("mode") == "direct-hls":
                details = new_ap.get("healthDetails") or {}
                new_ap["technicalValidation"] = {
                    "segmentVerified": True,
                    "videoWidth": details.get("videoWidth"),
                    "videoHeight": details.get("videoHeight"),
                    "readyState": details.get("readyState"),
                    "durationVerifiedSec": details.get("durationVerifiedSec"),
                }
            approved.append(new_ap)
            approved_ids.add(cid)

    # Deduplicate extended catalog against promoted curated IDs
    curated_id_set = {c["channelId"] for c in channels}
    ext_channels_before = list(extended_doc.get("channels", []))
    ext_channels_after = [c for c in ext_channels_before if c["channelId"] not in curated_id_set]
    removed_from_ext = len(ext_channels_before) - len(ext_channels_after)

    # Sort approved deterministically: verified_playback first, BR/PT first, then channelId
    health_rank = {
        "verified_playback": 0,
        "source_available": 1,
        "unconfirmed_compat": 2,
        "unavailable": 3,
        "access_denied": 4,
    }
    approved.sort(
        key=lambda rec: (
            health_rank.get(rec.get("healthStatus", "source_available"), 9),
            0 if is_br_or_pt(meta_by_id.get(rec["channelId"], {})) else 1,
            rec["channelId"],
        )
    )

    # Update summaries and versions
    meta_doc["version"] = "2027.01.02-r09"
    meta_doc["generatedAt"] = "2027-01-02T07:30:00Z"
    meta_doc["channels"] = channels
    summary = dict(meta_doc.get("summary") or {})
    summary["totalCurated"] = len(channels)
    summary["approvedPlayable"] = len(approved)
    summary["brazilCount"] = sum(1 for c in channels if (c.get("country") or "").upper() == "BR")
    summary["r09AddedCount"] = len(added_ids)
    summary["r09DowngradedCount"] = len(downgraded_ids)
    meta_doc["summary"] = summary

    playback_doc["version"] = "2027.01.02-r09"
    playback_doc["generatedAt"] = "2027-01-02T07:30:00Z"
    playback_doc["approved"] = approved

    # Ensure zero restricted IDs slipped into approved
    assert not (restricted_ids & {r["channelId"] for r in approved}), "Restricted ID leaked into approved!"

    save_json(DATA_DIR / "catalog.metadata.json", meta_doc)
    save_json(DATA_DIR / "playback.approved.json", playback_doc)
    if removed_from_ext > 0:
        extended_doc["channels"] = ext_channels_after
        if isinstance(extended_doc.get("summary"), dict):
            extended_doc["summary"]["totalExtended"] = len(ext_channels_after)
        save_json(EXTENDED_PATH, extended_doc)

    # Re-check EPG integrity count
    epg_count = len(epg_doc.get("entries", []))
    br_verified = sum(
        1
        for r in approved
        if r.get("healthStatus") == "verified_playback"
        and (meta_by_id.get(r["channelId"], {}).get("country") or "").upper() == "BR"
    )
    total_verified = sum(1 for r in approved if r.get("healthStatus") == "verified_playback")
    print(
        json.dumps(
            {
                "curatedTotal": len(channels),
                "approvedTotal": len(approved),
                "verifiedPlaybackTotal": total_verified,
                "brazilVerifiedPlayback": br_verified,
                "addedNewChannels": len(added_ids),
                "downgradedUnavailable": downgraded_ids,
                "removedDuplicatesFromExtended": removed_from_ext,
                "extendedTotal": len(ext_channels_after),
                "epgEntries": epg_count,
                "restrictedTotal": len(restricted_ids),
            },
            indent=2,
            ensure_ascii=False,
        )
    )


if __name__ == "__main__":
    main()
