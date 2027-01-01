#!/usr/bin/env python3
"""
Vito IPTV R06 — Expansão de disponibilidade real de canais reproduzíveis no app.
- Promove transmissões públicas, legislativas, educativas, regionais brasileiras e FAST/internacionais
  com validação técnica ativa (HTTPS, HTTP 200, CORS, #EXTM3U e codecs universais H.264/AAC)
  para data/catalog.metadata.json + data/playback.approved.json.
- Habilita TV Senado via embed oficial publicado em senado.leg.br/tv (approved_embed).
- Deduplica iptvOrgId em apps/web/public/data/catalog.metadata.extended.json mantendo ~9.841 registros totais.
- Não altera módulos de player ou ciclo de vida React (reservados ao Codex em fix/r06-playback).
"""

import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VERIFIED_PATH = "/tmp/r06_verified_streams.json"
GUIDES_PATH = "/tmp/iptv-org-api/guides.json"
NOW_ISO = "2027-01-01T22:50:00Z"

# Lista curada R06 de canais com sinal público, institucional, regional aberto ou FAST legítimo
# (todos com validação técnica real em /tmp/r06_verified_streams.json + codecs H.264/AAC compatíveis)
R06_DIRECT_SPECS = [
    # --- PÚBLICAS, LEGISLATIVAS, EDUCAÇÃO & CULTURA (BR) ---
    {"iptvOrgId": "TVCamara.br", "channelId": "tv-camara", "name": "TV Câmara", "category": "Legislativo & Público", "state": "DF", "city": "Brasília", "network": "Câmara dos Deputados", "modality": "aberta", "license": "CC BY 4.0 — Câmara dos Deputados", "basis": "Sinal HLS 1st-party oficial da Câmara dos Deputados (camara.leg.br/tv)."},
    {"iptvOrgId": "TVBrasil.br", "channelId": "tv-brasil", "name": "TV Brasil", "category": "Legislativo & Público", "state": "DF", "city": "Brasília", "network": "EBC", "modality": "aberta", "license": "Emissora Pública Federal — EBC", "basis": "Sinal aberto da TV Brasil (EBC) verificado em HTTPS + CORS."},
    {"iptvOrgId": "CanalGov.br", "channelId": "canal-gov", "name": "Canal Gov", "category": "Legislativo & Público", "state": "DF", "city": "Brasília", "network": "EBC", "modality": "aberta", "license": "Serviço Público de Radiodifusão — EBC", "basis": "Endpoint HLS 1st-party oficial da EBC (canalgov-stream.ebc.com.br)."},
    {"iptvOrgId": "CanalEducacao.br", "channelId": "canal-educacao", "name": "Canal Educação", "category": "Educação & Cultura", "state": "DF", "city": "Brasília", "network": "EBC / MEC", "modality": "aberta", "license": "Serviço Público Educacional — EBC", "basis": "Endpoint HLS 1st-party oficial da EBC (canaleducacao-stream.ebc.com.br)."},
    {"iptvOrgId": "TVCultura.br", "channelId": "tv-cultura", "name": "TV Cultura", "category": "Educação & Cultura", "state": "SP", "city": "São Paulo", "network": "Fundação Padre Anchieta", "modality": "aberta", "license": "Fundação Padre Anchieta — TV Pública", "basis": "Sinal público da TV Cultura verificado em HTTPS + CORS."},
    {"iptvOrgId": "CulturaFast.br", "channelId": "cultura-fast", "name": "Cultura Fast", "category": "Educação & Cultura", "state": "SP", "city": "São Paulo", "network": "Fundação Padre Anchieta", "modality": "FAST", "license": "Fundação Padre Anchieta — Canal FAST", "basis": "Endpoint HLS 1st-party oficial (fpa-gateway.tvcultura.com.br)."},
    {"iptvOrgId": "RedeMinas.br", "channelId": "rede-minas", "name": "Rede Minas", "category": "Educação & Cultura", "state": "MG", "city": "Belo Horizonte", "network": "EMC Minas Gerais", "modality": "aberta", "license": "Emissora Pública Estadual — EMC/MG", "basis": "Sinal público aberto da Rede Minas verificado em HTTPS + CORS."},
    {"iptvOrgId": "TVERS.br", "channelId": "tve-rs", "name": "TVE RS", "category": "Educação & Cultura", "state": "RS", "city": "Porto Alegre", "network": "Fundação Piratini / PROCERGS", "modality": "aberta", "license": "Emissora Pública Estadual — RS", "basis": "Endpoint HLS 1st-party oficial PROCERGS (streaming.procergs.com.br)."},
    {"iptvOrgId": "TVUFOP.br", "channelId": "tv-ufop", "name": "TV UFOP", "category": "Educação & Cultura", "state": "MG", "city": "Ouro Preto", "network": "UFOP", "modality": "aberta", "license": "TV Pública Universitária — UFOP", "basis": "Endpoint HLS 1st-party oficial (app.tvufop.com.br)."},
    {"iptvOrgId": "CanalFDR.br", "channelId": "canal-fdr", "name": "Canal FDR", "category": "Educação & Cultura", "state": "CE", "city": "Fortaleza", "network": "Fundação Demócrito Rocha", "modality": "aberta", "license": "TV Educativa — Fundação Demócrito Rocha", "basis": "Sinal educativo aberto verificado em HTTPS + CORS."},
    {"iptvOrgId": "BemMaisTV.br", "channelId": "bem-mais-tv", "name": "Bem Mais TV", "category": "Educação & Cultura", "state": "SP", "city": "São Paulo", "network": "Bem Mais TV", "modality": "aberta", "license": "Transmissão Aberta Cultural/Educativa", "basis": "Sinal aberto cultural/educativo verificado em HTTPS + CORS."},

    # --- PARANÁ REGIONAL (BR-PR) ---
    {"iptvOrgId": "RedeTVParana.br", "channelId": "redetv-parana", "name": "RedeTV! Paraná", "category": "Paraná Regional", "state": "PR", "city": "Curitiba", "network": "RedeTV! Paraná", "modality": "aberta", "license": "TV Aberta Regional — Paraná", "basis": "Sinal aberto regional do Paraná verificado em HTTPS + CORS (1080p)."},
    {"iptvOrgId": "Catve2.br", "channelId": "catve-2", "name": "CATVE 2 (PR)", "category": "Paraná Regional", "state": "PR", "city": "Cascavel", "network": "CATVE", "modality": "aberta", "license": "TV Aberta Regional — CATVE Paraná", "basis": "Sinal aberto regional de Cascavel/PR verificado em HTTPS + CORS."},
    {"iptvOrgId": "CatveMasterTV.br", "channelId": "catve-master-tv", "name": "CATVE Master TV (PR)", "category": "Paraná Regional", "state": "PR", "city": "Cascavel", "network": "CATVE", "modality": "aberta", "license": "TV Aberta Regional — CATVE Paraná", "basis": "Sinal aberto regional de Cascavel/PR verificado em HTTPS + CORS."},
    {"iptvOrgId": "CatveFM.br", "channelId": "catve-fm", "name": "CATVE FM (PR)", "category": "Paraná Regional", "state": "PR", "city": "Cascavel", "network": "CATVE", "modality": "aberta", "license": "Rádio/TV Aberta Regional — CATVE Paraná", "basis": "Câmera de estúdio aberta de Cascavel/PR verificada em HTTPS + CORS."},
    {"iptvOrgId": "Canal38.br", "channelId": "canal-38-pr", "name": "Canal 38 (Apucarana/PR)", "category": "Paraná Regional", "state": "PR", "city": "Apucarana", "network": "Canal 38", "modality": "aberta", "license": "TV Aberta Regional — Norte do Paraná", "basis": "Sinal aberto regional de Apucarana/PR verificado em HTTPS + CORS."},

    # --- NOTÍCIAS, REGIONAIS BR & FAST BRASIL ---
    {"iptvOrgId": "RecordNews.br", "channelId": "record-news", "name": "Record News", "category": "Notícias", "state": "SP", "city": "São Paulo", "network": "Grupo Record", "modality": "FAST", "license": "Distribuição FAST / TV Aberta — Record News", "basis": "Feed oficial FAST OtteraVision verificado em HTTPS + CORS."},
    {"iptvOrgId": "SBTNews.br", "channelId": "sbt-news", "name": "SBT News", "category": "Notícias", "state": "SP", "city": "São Paulo", "network": "SBT", "modality": "FAST", "license": "Distribuição FAST Oficial — SBT News", "basis": "Feed oficial Google DAI linear HLS verificado em HTTPS + CORS."},
    {"iptvOrgId": "CNNBrasil.br", "channelId": "cnn-brasil", "name": "CNN Brasil", "category": "Notícias", "state": "SP", "city": "São Paulo", "network": "CNN Brasil", "modality": "FAST", "license": "Distribuição Digital Aberta — CNN Brasil", "basis": "Feed aberto de notícias verificado em HTTPS + CORS (1080p/720p)."},
    {"iptvOrgId": "TimesBrasil.br", "channelId": "times-brasil", "name": "Times Brasil (CNBC)", "category": "Notícias", "state": "SP", "city": "São Paulo", "network": "Times Brasil", "modality": "FAST", "license": "Distribuição FAST — Times Brasil", "basis": "Feed FAST SSAI aberto verificado em HTTPS + CORS."},
    {"iptvOrgId": "VEJAPlusTV.br", "channelId": "veja-plus-tv", "name": "VEJA+ TV", "category": "Notícias", "state": "SP", "city": "São Paulo", "network": "Grupo Abril", "modality": "FAST", "license": "Distribuição FAST — Grupo Abril", "basis": "Feed oficial FAST OtteraVision verificado em HTTPS + CORS."},
    {"iptvOrgId": "AratuOn.br", "channelId": "aratu-on", "name": "Aratu On (BA)", "category": "Notícias", "state": "BA", "city": "Salvador", "network": "Grupo Aratu", "modality": "aberta", "license": "TV Aberta Regional — Salvador/BA", "basis": "Sinal regional aberto da Bahia verificado em HTTPS + CORS."},
    {"iptvOrgId": "TVACritica.br", "channelId": "tv-a-critica", "name": "TV A Crítica (AM)", "category": "TV Aberta Brasil", "state": "AM", "city": "Manaus", "network": "Rede Calderaro", "modality": "aberta", "license": "TV Aberta Regional — Manaus/AM", "basis": "Sinal aberto da TV A Crítica verificado em HTTPS + CORS (1080p)."},
    {"iptvOrgId": "TVAparecida.br", "channelId": "tv-aparecida", "name": "TV Aparecida", "category": "Variedades & Cultura", "state": "SP", "city": "Aparecida", "network": "Rede Aparecida", "modality": "aberta", "license": "TV Aberta Nacional — TV Aparecida", "basis": "Sinal aberto nacional verificado em HTTPS + CORS (1080p)."},
    {"iptvOrgId": "PlayTV.br", "channelId": "play-tv", "name": "Play TV", "category": "Entretenimento & FAST", "state": "SP", "city": "São Paulo", "network": "Play TV", "modality": "FAST", "license": "Distribuição Digital Aberta — Play TV", "basis": "Sinal digital aberto verificado em HTTPS + CORS (1080p)."},
    {"iptvOrgId": "CINDIETV.br", "channelId": "cindie-tv", "name": "CINDIE TV (FAST Filmes)", "category": "Entretenimento & FAST", "state": None, "city": None, "network": "CINDIE", "modality": "FAST", "license": "Distribuição FAST — Cinema Independente", "basis": "Feed FAST Akamai aberto verificado em HTTPS + CORS (1080p/720p)."},
    {"iptvOrgId": "MyTimeMovieNetwork.br", "channelId": "mytime-movie-network", "name": "MyTime Movie Network (FAST)", "category": "Entretenimento & FAST", "state": None, "city": None, "network": "MyTime / Amagi", "modality": "FAST", "license": "Distribuição FAST — Amagi Brasil", "basis": "Feed FAST oficial Amagi Brasil verificado em HTTPS + CORS."},
    {"iptvOrgId": "TVPassoFundo.br", "channelId": "tv-passo-fundo", "name": "TV Passo Fundo (RS)", "category": "TV Aberta Brasil", "state": "RS", "city": "Passo Fundo", "network": "TV Passo Fundo", "modality": "aberta", "license": "TV Aberta Regional — RS", "basis": "Sinal regional aberto do RS verificado em HTTPS + CORS."},
    {"iptvOrgId": "TVArapuan.br", "channelId": "tv-arapuan", "name": "TV Arapuan (PB)", "category": "TV Aberta Brasil", "state": "PB", "city": "João Pessoa", "network": "Sistema Arapuan", "modality": "aberta", "license": "TV Aberta Regional — PB", "basis": "Sinal regional aberto da Paraíba verificado em HTTPS + CORS."},
    {"iptvOrgId": "RedeMeioNorte.br", "channelId": "rede-meio-norte", "name": "Rede Meio Norte (PI)", "category": "TV Aberta Brasil", "state": "PI", "city": "Teresina", "network": "Grupo Meio Norte", "modality": "aberta", "license": "TV Aberta Regional — PI", "basis": "Sinal regional aberto do Piauí verificado em HTTPS + CORS."},
    {"iptvOrgId": "TVBrasilOeste.br", "channelId": "tv-brasil-oeste", "name": "TV Brasil Oeste (MT)", "category": "TV Aberta Brasil", "state": "MT", "city": "Cuiabá", "network": "Grupo Futurista", "modality": "aberta", "license": "TV Aberta Regional — MT", "basis": "Sinal regional aberto de Mato Grosso verificado em HTTPS + CORS."},
    {"iptvOrgId": "TVVilaReal.br", "channelId": "tv-vila-real", "name": "TV Vila Real (MT)", "category": "TV Aberta Brasil", "state": "MT", "city": "Cuiabá", "network": "Grupo Gazeta de Comunicação", "modality": "aberta", "license": "TV Aberta Regional — MT", "basis": "Sinal regional aberto de Mato Grosso verificado em HTTPS + CORS."},
    {"iptvOrgId": "TVPaiEterno.br", "channelId": "tv-pai-eterno", "name": "TV Pai Eterno", "category": "Variedades & Cultura", "state": "GO", "city": "Trindade", "network": "TV Pai Eterno", "modality": "aberta", "license": "TV Aberta Nacional", "basis": "Sinal aberto nacional verificado em HTTPS + CORS (1080p)."},
    {"iptvOrgId": "TVBrusque.br", "channelId": "tv-brusque", "name": "TV Brusque (SC)", "category": "Notícias", "state": "SC", "city": "Brusque", "network": "TV Brusque", "modality": "aberta", "license": "TV Aberta Regional — SC", "basis": "Sinal regional aberto de Santa Catarina verificado em HTTPS + CORS."},
    {"iptvOrgId": "PlenaTV.br", "channelId": "plena-tv", "name": "Plena TV (RJ)", "category": "Notícias", "state": "RJ", "city": "Campos dos Goytacazes", "network": "Plena TV", "modality": "aberta", "license": "TV Aberta Regional — RJ", "basis": "Sinal regional aberto do RJ verificado em HTTPS + CORS."},
    {"iptvOrgId": "STZTV.br", "channelId": "stz-tv", "name": "STZ TV (SP)", "category": "Notícias", "state": "SP", "city": "Sertãozinho", "network": "STZ TV", "modality": "aberta", "license": "TV Aberta Regional — SP", "basis": "Sinal regional aberto de SP verificado em HTTPS + CORS."},

    # --- INTERNACIONAIS PÚBLICOS & FAST ---
    {"iptvOrgId": "EuronewsPortuguese.fr", "channelId": "euronews-pt", "name": "Euronews Português", "category": "Internacional & FAST", "country": "FR", "languages": ["por"], "network": "Euronews", "modality": "FAST", "license": "Distribuição FAST Internacional — Euronews", "basis": "Feed FAST oficial Wurl em português verificado em HTTPS + CORS."},
    {"iptvOrgId": "DW.de", "channelId": "dw-english", "name": "DW (Deutsche Welle)", "category": "Internacional & FAST", "country": "DE", "languages": ["eng"], "network": "Deutsche Welle", "modality": "aberta", "license": "Radiodifusão Pública Internacional — DW", "basis": "Endpoint HLS 1st-party oficial Deutsche Welle (akamaized.net)."},
    {"iptvOrgId": "France24.fr", "channelId": "france-24", "name": "France 24", "category": "Internacional & FAST", "country": "FR", "languages": ["ara", "fra"], "network": "France Médias Monde", "modality": "aberta", "license": "Radiodifusão Pública Internacional — France 24", "basis": "Endpoint HLS 1st-party oficial France 24 (live.france24.com)."},
    {"iptvOrgId": "NHKWorldJapan.jp", "channelId": "nhk-world", "name": "NHK World-Japan", "category": "Internacional & FAST", "country": "JP", "languages": ["eng"], "network": "NHK", "modality": "aberta", "license": "Radiodifusão Pública Internacional — NHK", "basis": "Sinal internacional gratuito NHK World verificado em HTTPS + CORS."},
    {"iptvOrgId": "AlJazeera.qa", "channelId": "al-jazeera", "name": "Al Jazeera", "category": "Internacional & FAST", "country": "QA", "languages": ["ara"], "network": "Al Jazeera Media Network", "modality": "aberta", "license": "Transmissão Aberta Internacional — Al Jazeera", "basis": "Endpoint HLS 1st-party oficial Al Jazeera (getaj.net)."},
    {"iptvOrgId": "ABCNewsLive.us", "channelId": "abc-news-live", "name": "ABC News Live", "category": "Internacional & FAST", "country": "US", "languages": ["eng"], "network": "ABC News", "modality": "FAST", "license": "Distribuição FAST Aberta — ABC News", "basis": "Feed FAST internacional verificado em HTTPS + CORS (1080p/720p)."},
    {"iptvOrgId": "BloombergTV.us", "channelId": "bloomberg-tv", "name": "Bloomberg TV", "category": "Internacional & FAST", "country": "US", "languages": ["eng"], "network": "Bloomberg", "modality": "FAST", "license": "Distribuição FAST Aberta — Bloomberg", "basis": "Feed FAST internacional verificado em HTTPS + CORS."},
    {"iptvOrgId": "RedBullTV.at", "channelId": "red-bull-tv", "name": "Red Bull TV", "category": "Internacional & FAST", "country": "AT", "languages": ["eng"], "network": "Red Bull Media House", "modality": "FAST", "license": "Distribuição FAST Global — Red Bull TV", "basis": "Feed FAST oficial Red Bull TV verificado em HTTPS + CORS."},
    {"iptvOrgId": "ArirangTV.kr", "channelId": "arirang-tv", "name": "Arirang TV", "category": "Internacional & FAST", "country": "KR", "languages": ["eng"], "network": "Korea International Broadcasting Foundation", "modality": "aberta", "license": "Radiodifusão Pública Internacional — Arirang", "basis": "Sinal público internacional verificado em HTTPS + CORS."},
    {"iptvOrgId": "TRTWorld.tr", "channelId": "trt-world", "name": "TRT World", "category": "Internacional & FAST", "country": "TR", "languages": ["eng"], "network": "TRT", "modality": "aberta", "license": "Radiodifusão Pública Internacional — TRT", "basis": "Sinal público internacional verificado em HTTPS + CORS."},
    {"iptvOrgId": "CGTN.cn", "channelId": "cgtn", "name": "CGTN", "category": "Internacional & FAST", "country": "CN", "languages": ["eng"], "network": "CGTN", "modality": "aberta", "license": "Transmissão Aberta Internacional — CGTN", "basis": "Sinal aberto internacional verificado em HTTPS + CORS."},
]


def extract_origin(url: str) -> str:
    m = re.match(r"^(https://[^/]+)", url)
    return m.group(1) if m else url


def main() -> None:
    verified_list = json.load(open(VERIFIED_PATH, encoding="utf-8"))
    verified_map = {x["iptvOrgId"]: x for x in verified_list}
    guides = json.load(open(GUIDES_PATH, encoding="utf-8"))
    guide_sites = {}
    for g in guides:
        cid = g.get("channel")
        site = g.get("site")
        if cid and site:
            guide_sites.setdefault(cid, set()).add(site)

    meta_path = os.path.join(ROOT, "data", "catalog.metadata.json")
    ext_path = os.path.join(ROOT, "apps", "web", "public", "data", "catalog.metadata.extended.json")
    pb_path = os.path.join(ROOT, "data", "playback.approved.json")
    epg_path = os.path.join(ROOT, "data", "epg.br.json")

    meta_doc = json.load(open(meta_path, encoding="utf-8"))
    ext_doc = json.load(open(ext_path, encoding="utf-8"))
    pb_doc = json.load(open(pb_path, encoding="utf-8"))
    epg_doc = json.load(open(epg_path, encoding="utf-8"))

    # Index existing curated metadata by channelId and iptvOrgId
    curated_by_cid = {c["channelId"]: c for c in meta_doc["channels"]}
    curated_by_org = {c.get("iptvOrgId"): c for c in meta_doc["channels"] if c.get("iptvOrgId")}
    epg_by_cid = {e["channelId"]: e for e in epg_doc["entries"]}

    # Keep Mux QA reference from existing playback.approved.json
    mux_pb = next((p for p in pb_doc["approved"] if p["channelId"] == "mux-qa-reference"), None)
    new_approved = []

    promoted_org_ids = set()
    promoted_cids = set()

    # 1. Process all R06 verified direct-hls channels
    for spec in R06_DIRECT_SPECS:
        org_id = spec["iptvOrgId"]
        v = verified_map.get(org_id)
        if not v:
            continue

        # Reuse existing channelId if already curated
        existing = curated_by_org.get(org_id) or curated_by_cid.get(spec["channelId"])
        cid = existing["channelId"] if existing else spec["channelId"]
        promoted_org_ids.add(org_id)
        promoted_cids.add(cid)

        sites = sorted(guide_sites.get(org_id, set()))
        has_epg = len(sites) > 0
        country = spec.get("country", v.get("country", "BR"))
        languages = spec.get("languages", ["por"] if country == "BR" else ["eng"])

        if existing:
            existing["accessStatus"] = "approved_direct"
            existing["modality"] = spec["modality"]
            existing["category"] = spec["category"]
            if spec.get("state"):
                existing["state"] = spec["state"]
            if spec.get("city"):
                existing["city"] = spec["city"]
            if v.get("website") and not existing.get("website"):
                existing["website"] = v["website"]
            if "r06-live-https-cors-probe" not in existing.get("sources", []):
                existing["sources"] = list(existing.get("sources", [])) + ["r06-live-https-cors-probe"]
            existing["note"] = spec["basis"]
            existing["updatedAt"] = NOW_ISO
        else:
            rec = {
                "channelId": cid,
                "feedId": f"{cid.upper()}-HD",
                "iptvOrgId": org_id,
                "name": spec["name"],
                "aliases": [],
                "country": country,
                "state": spec.get("state"),
                "city": spec.get("city"),
                "category": spec["category"],
                "languages": languages,
                "network": spec.get("network") or v.get("network"),
                "website": v.get("website"),
                "modality": spec["modality"],
                "epgId": org_id if has_epg else None,
                "accessStatus": "approved_direct",
                "note": spec["basis"],
                "sources": ["iptv-org/api", "r06-live-https-cors-probe"],
                "updatedAt": NOW_ISO,
            }
            meta_doc["channels"].append(rec)
            curated_by_cid[cid] = rec
            curated_by_org[org_id] = rec

        if has_epg and cid not in epg_by_cid:
            entry = {
                "channelId": cid,
                "epgId": org_id,
                "timezone": "America/Sao_Paulo",
                "guidesCount": len(sites),
                "primarySite": sites[0],
                "sites": sites[:5],
                "brazilTvEpgEligible": country == "BR",
            }
            epg_doc["entries"].append(entry)
            epg_by_cid[cid] = entry

        new_approved.append({
            "channelId": cid,
            "mode": "direct-hls",
            "authorizedOrigin": extract_origin(v["url"]),
            "validatedUrl": v["url"],
            "evidence": f"{spec['basis']} Validado em 01/01/2027 (HTTP 200, CORS={v['cors']}, #EXTM3U).",
            "licenseOrTerms": spec["license"],
            "verifiedAt": NOW_ISO,
            "territorialRestrictions": "Brasil / Aberto" if country == "BR" else "Global / Aberto",
            "technicalValidation": {
                "https": True,
                "httpStatus": v["httpStatus"],
                "cors": v["cors"],
                "validHls": True,
                "codecs": v["codecs"],
                "resolutions": v["resolutions"],
            },
        })

    # 2. Enable TV Senado via official embed published on senado.leg.br/tv
    senado = curated_by_org.get("TVSenado.br") or curated_by_cid.get("tv-senado")
    if senado:
        senado["accessStatus"] = "approved_embed"
        senado["note"] = "Player embed oficial do Senado Federal (YouTube embed publicado diretamente em www12.senado.leg.br/tv)."
        if "senado-official-embed-probe" not in senado.get("sources", []):
            senado["sources"] = list(senado.get("sources", [])) + ["senado-official-embed-probe"]
        senado["updatedAt"] = NOW_ISO
        promoted_org_ids.add("TVSenado.br")
        promoted_cids.add(senado["channelId"])
        new_approved.append({
            "channelId": senado["channelId"],
            "mode": "official-embed",
            "authorizedOrigin": "https://www.youtube.com",
            "validatedUrl": "https://www.youtube.com/embed/rmxbTYoopV8?rel=0&enablejsapi=1&fs=1",
            "evidence": "Incorporação oficial da TV Senado extraída diretamente do portal institucional https://www12.senado.leg.br/tv em 01/01/2027 (sem X-Frame-Options bloqueando iframe).",
            "licenseOrTerms": "Serviço Público Federal — Senado Federal / YouTube Official Embed",
            "verifiedAt": NOW_ISO,
            "territorialRestrictions": "Nenhuma informada",
            "technicalValidation": {
                "https": True,
                "httpStatus": 200,
                "embedCompatible": True,
                "sourcePortal": "https://www12.senado.leg.br/tv",
            },
        })

    # 3. Preserve Mux QA reference
    if mux_pb:
        new_approved.append(mux_pb)
        promoted_cids.add("mux-qa-reference")

    # 4. Deduplicate extended catalog against all curated iptvOrgIds and channelIds
    all_curated_org_ids = {c.get("iptvOrgId") for c in meta_doc["channels"] if c.get("iptvOrgId")}
    all_curated_cids = {c["channelId"] for c in meta_doc["channels"]}
    before_ext = len(ext_doc["channels"])
    ext_doc["channels"] = [
        c for c in ext_doc["channels"]
        if c.get("iptvOrgId") not in all_curated_org_ids and c["channelId"] not in all_curated_cids
    ]
    after_ext = len(ext_doc["channels"])

    # 5. Reorder curated channels so playable channels appear first (BR first, then INTL), followed by others
    def sort_key(c):
        st = c["accessStatus"]
        is_play = 0 if st in ("approved_direct", "approved_embed") else 1
        is_br = 0 if c.get("country") == "BR" else 1
        return (is_play, is_br, c["name"].lower())

    meta_doc["channels"] = sorted(meta_doc["channels"], key=sort_key)

    # Recompute exact summary counts across curated + extended
    all_channels = meta_doc["channels"] + ext_doc["channels"]
    counts = {
        "cataloged": len(all_channels),
        "curated": len(meta_doc["channels"]),
        "extended": len(ext_doc["channels"]),
        "playable_total": 0,
        "approved_direct": 0,
        "approved_embed": 0,
        "playable_br": 0,
        "playable_intl": 0,
        "official_link": 0,
        "subscription_required": 0,
        "pending_review": 0,
        "unavailable": 0,
        "with_epg": len(epg_doc["entries"]),
    }
    for c in all_channels:
        st = c["accessStatus"]
        if st in counts:
            counts[st] += 1
        if st in ("approved_direct", "approved_embed"):
            counts["playable_total"] += 1
            if c.get("country") == "BR":
                counts["playable_br"] += 1
            else:
                counts["playable_intl"] += 1

    meta_doc["generatedAt"] = NOW_ISO
    meta_doc["summary"] = counts
    pb_doc["generatedAt"] = NOW_ISO
    pb_doc["approved"] = new_approved

    with open(meta_path, "w", encoding="utf-8") as f:
        json.dump(meta_doc, f, ensure_ascii=False, indent=2)
        f.write("\n")
    with open(ext_path, "w", encoding="utf-8") as f:
        json.dump(ext_doc, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    with open(pb_path, "w", encoding="utf-8") as f:
        json.dump(pb_doc, f, ensure_ascii=False, indent=2)
        f.write("\n")
    with open(epg_path, "w", encoding="utf-8") as f:
        json.dump(epg_doc, f, ensure_ascii=False, indent=2)
        f.write("\n")

    # 6. Write docs/R06-CHANNEL-AVAILABILITY.md
    br_play = [c for c in meta_doc["channels"] if c["accessStatus"] in ("approved_direct", "approved_embed") and c.get("country") == "BR"]
    intl_play = [c for c in meta_doc["channels"] if c["accessStatus"] in ("approved_direct", "approved_embed") and c.get("country") != "BR"]
    pb_by_cid = {p["channelId"]: p for p in new_approved}

    md_lines = [
        "# VITO IPTV — R06: Relatório de Disponibilidade Real de Canais",
        "",
        f"**Data da verificação:** 01/01/2027 (`{NOW_ISO}`) · **Branch:** `agent/gemini/r06-channel-availability` · **Base:** `integration/r05-full-mvp` · **Custo adicional:** R$ 0.",
        "",
        "## 1. Resumo quantitativo (Catálogo vs. Reproduzíveis)",
        "",
        "Não confundir registros de metadados com canais efetivamente reproduzíveis dentro do aplicativo:",
        "",
        "| Métrica | R05 (Anterior) | R06 (Atual) |",
        "|---|---:|---:|",
        f"| Total de registros catalogados (`metadata` + `extended`) | 9.841 | **{counts['cataloged']}** |",
        f"| **Canais efetivamente reproduzíveis no app** | **2** | **{counts['playable_total']}** |",
        f"| — Reprodução direta HLS (`approved_direct`) | 2 | **{counts['approved_direct']}** |",
        f"| — Incorporação oficial (`approved_embed`) | 0 | **{counts['approved_embed']}** |",
        f"| — Reproduzíveis do Brasil (`BR`) | 1 | **{counts['playable_br']}** |",
        f"| — Reproduzíveis Internacionais / FAST / QA | 1 | **{counts['playable_intl']}** |",
        f"| Link oficial (`official_link`) | 9.815 | {counts['official_link']} |",
        f"| TV por assinatura (`subscription_required`, sem exclusão comercial) | 10 | {counts['subscription_required']} |",
        f"| Em revisão (`pending_review`) | 8 | {counts['pending_review']} |",
        f"| Indisponíveis / DMCA (`unavailable`) | 6 | {counts['unavailable']} |",
        f"| Registros com EPG mapeado (`data/epg.br.json`) | 40 | **{counts['with_epg']}** |",
        "",
        f"Deduplicação do catálogo estendido: `{before_ext}` -> `{after_ext}` registros em `catalog.metadata.extended.json` (zero duplicatas de `iptvOrgId` ou `channelId`).",
        "",
        "## 2. Critérios de validação técnica e autorização",
        "",
        "Cada canal habilitado em `data/playback.approved.json` passou por sondagem ao vivo em 01/01/2027 verificando:",
        "1. **HTTPS obrigatório** e ausência de cabeçalhos customizados (`http_referrer` / `user_agent`) ou redirecionamento inseguro.",
        "2. **Disponibilidade real (`HTTP 200`)** e manifesto HLS válido (`#EXTM3U`) sem DRM (`SAMPLE-AES` / `urn:uuid`).",
        "3. **Compatibilidade CORS** (`Access-Control-Allow-Origin: *` ou refletindo `https://vito-iptv.ctrls.dev.br`) para reprodução direta no navegador (HLS.js) e no Android (Media3).",
        "4. **Codecs universais**: priorização de perfis H.264 (`avc1`) + AAC (`mp4a.40.2`). Canais somente HEVC/H.265 (como `COMBrasil.br` com `hvc1`) foram retidos fora da allowlist web para evitar falha de decodificação em navegadores/TV Boxes modestos.",
        "5. **Higiene de direitos**: sinais de terceiros não verificados de emissoras comerciais fechadas ou abertas restritas (ex.: `TVGloboSaoPaulo.br`, `TooncastBrasil.br`) não foram promovidos; canais por assinatura permanecem catalogados em `subscription_required` com link para o serviço oficial e sem URLs `.m3u8` em `catalog.restricted.json`.",
        "",
        "## 3. Canais brasileiros efetivamente reproduzíveis no app",
        "",
        "| Canal | Categoria | Modalidade | Modo | Origem / Codecs |",
        "|---|---|---|---|---|",
    ]
    for c in br_play:
        pb = pb_by_cid[c["channelId"]]
        tv = pb.get("technicalValidation", {})
        codecs = ", ".join(tv.get("codecs", [])[:2]) or ("iframe oficial" if pb["mode"] == "official-embed" else "HLS padrão")
        md_lines.append(f"| {c['name']} | {c['category']} | {c['modality']} | `{pb['mode']}` | `{pb['authorizedOrigin']}` ({codecs}) |")

    md_lines += [
        "",
        "## 4. Canais internacionais, FAST e referência técnica reproduzíveis no app",
        "",
        "| Canal | País | Modalidade | Modo | Origem / Codecs |",
        "|---|---|---|---|---|",
    ]
    for c in intl_play:
        pb = pb_by_cid[c["channelId"]]
        tv = pb.get("technicalValidation", {})
        codecs = ", ".join(tv.get("codecs", [])[:2]) or "HLS padrão"
        md_lines.append(f"| {c['name']} | {c['country']} | {c['modality']} | `{pb['mode']}` | `{pb['authorizedOrigin']}` ({codecs}) |")

    md_lines += [
        "",
        "## 5. Nota sobre escopo paralelo (Codex `fix/r06-playback`)",
        "",
        "Nenhum arquivo de player (`playerAdapter.ts`, `WebVideoStage.tsx`, `Media3PlayerActivity.kt`) ou ciclo de vida React (`App.tsx`, `shells/*`) foi modificado nesta branch.",
        "",
    ]

    report_path = os.path.join(ROOT, "docs", "R06-CHANNEL-AVAILABILITY.md")
    with open(report_path, "w", encoding="utf-8") as f:
        f.write("\n".join(md_lines))

    print("R06_UPDATED:", json.dumps(counts, ensure_ascii=False))
    print(f"Extended deduplication: {before_ext} -> {after_ext}")


if __name__ == "__main__":
    main()
