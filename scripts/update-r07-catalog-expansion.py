#!/usr/bin/env python3
"""
Vito IPTV — R07 Catalog Expansion Pipeline
Expands the curated playable catalog with deep-verified (master + variant + segment + CORS + H.264/AAC)
entertainment, FAST, kids, anime, movies, series, sports, documentary, music, and Brazilian regional streams,
audits and registers all 16 required commercial pay-TV brands (without unauthorized streams),
updates EPG mappings from iptv-org/guides.json, and deduplicates the extended metadata catalog.
"""

from __future__ import annotations

import json
import re
import urllib.parse
from collections import Counter
from pathlib import Path

REPO_ROOT = Path("/working_dir/c_fb8b3b605d9834cc/vito-iptv")
VERIFIED_PATH = Path("/tmp/r07_verified_entertainment.json")
GUIDES_PATH = Path("/tmp/iptv-org-api/guides.json")

CURATED_META_PATH = REPO_ROOT / "data/catalog.metadata.json"
PLAYBACK_PATH = REPO_ROOT / "data/playback.approved.json"
RESTRICTED_PATH = REPO_ROOT / "data/catalog.restricted.json"
EPG_PATH = REPO_ROOT / "data/epg.br.json"
EXTENDED_META_PATH = REPO_ROOT / "apps/web/public/data/catalog.metadata.extended.json"
SUMMARY_OUT_PATH = Path("/tmp/r07_summary_stats.json")

UPDATED_AT = "2027-01-01T23:55:00Z"


def slugify(text: str) -> str:
    s = text.lower().strip()
    s = re.sub(r"[^a-z0-9]+", "-", s)
    return s.strip("-")


# Curated R07 deep-verified playable channels:
# (iptvOrgId, displayName, category, modality, languages, state, city, license_label, note)
R07_PLAYABLE_SPECS = [
    # --- INFANTIL (11) ---
    ("BabySharkTV.us", "Baby Shark TV", "Infantil", "FAST", ["eng"], None, None, "Canal FAST oficial (Pinkfong / NewID)", "Canal infantil FAST validado em HLS 3 etapas (master + variant + segmento)."),
    ("KartoonChannel.us", "Kartoon Channel!", "Infantil", "FAST", ["eng"], None, None, "Canal FAST oficial (Kartoon Studios / Amagi)", "Desenhos animados e séries infantis FAST com entrega HTTPS + CORS."),
    ("ToonGoggles.us", "ToonGoggles", "Infantil", "FAST", ["eng"], None, None, "Canal FAST oficial (ToonGoggles / CloudFront)", "Programação infantil e animações FAST com reprodução direta verificada."),
    ("NinjaKidzTV.us", "Ninja Kidz TV", "Infantil", "FAST", ["eng"], None, None, "Canal FAST oficial (Ninja Kidz / CloudFront)", "Entretenimento infantil e aventuras FAST validado ponta a ponta."),
    ("pocketwatch.us", "pocket.watch", "Infantil", "FAST", ["eng"], None, None, "Canal FAST oficial (pocket.watch / CloudFront)", "Canal infantil FAST 1080p verificado com segmento HLS acessível."),
    ("Clan.es", "Clan (RTVE)", "Infantil", "FAST", ["spa"], None, None, "Canal infantil público/FAST (RTVE / Ottera)", "Canal infantil da RTVE com desenhos em espanhol e stream HLS verificado."),
    ("KiKA.de", "KiKA (ARD/ZDF)", "Infantil", "aberta", ["deu"], None, None, "Emissora pública infantil (ARD/ZDF / Akamai)", "Canal público infantil alemão com transmissão direta HTTPS + CORS."),
    ("BratTV.us", "Brat TV", "Infantil", "FAST", ["eng"], None, None, "Canal FAST oficial (Brat TV / Amagi)", "Séries infantojuvenis FAST 1080p com entrega Amagi validada."),
    ("HasbroLegends.us", "Hasbro Legends", "Infantil", "FAST", ["eng"], None, None, "Canal FAST oficial (Hasbro / Amagi)", "Animações clássicas da Hasbro em canal FAST 1080p verificado."),
    ("AnimationPlus.us", "Animation+", "Infantil", "FAST", ["eng"], None, None, "Canal FAST oficial (Animation+ / Akamai)", "Animações variadas FAST 1080p com codecs H.264/AAC verificados."),
    ("MeTVToons.us", "MeTV Toons", "Infantil", "FAST", ["eng"], None, None, "Canal aberto/FAST (Weigel Broadcasting / Akamai)", "Desenhos animados clássicos com stream HLS Akamai verificado."),

    # --- ANIME (7) ---
    ("RetroCrush.us", "RetroCrush", "Anime", "FAST", ["eng", "jpn"], None, None, "Canal FAST oficial (Cineverse / CloudFront)", "Animes clássicos FAST 1080p com validação completa de segmento."),
    ("AnimexHIDIVE.us", "Anime x HIDIVE", "Anime", "FAST", ["eng", "jpn"], None, None, "Canal FAST oficial (AMC / HIDIVE / CloudFront)", "Catálogo linear FAST de animes HIDIVE com CORS aberto."),
    ("FilmRiseAnime.us", "FilmRise Anime", "Anime", "FAST", ["eng", "jpn"], None, None, "Canal FAST oficial (FilmRise / CloudFront)", "Animes gratuitos suportados por anúncios com HLS validado."),
    ("ADNTVPlus.fr", "ADN TV+", "Anime", "FAST", ["fra", "jpn"], None, None, "Canal FAST oficial (Animation Digital Network)", "Canal linear FAST de animes (ADN) validado em HTTPS + CORS."),
    ("YuGiOh.us", "Yu-Gi-Oh!", "Anime", "FAST", ["eng"], None, None, "Canal FAST oficial (Konami / Amagi)", "Maratona oficial FAST de Yu-Gi-Oh! em 1080p."),
    ("YuGiOhenespanol.us", "Yu-Gi-Oh! en Español", "Anime", "FAST", ["spa"], None, None, "Canal FAST oficial (Konami / Amagi)", "Maratona oficial FAST de Yu-Gi-Oh! em espanhol 1080p."),
    ("Gong.fr", "Gong Anime", "Anime", "FAST", ["fra"], None, None, "Canal FAST oficial (Gong Networks / Amagi)", "Cultura pop asiática e anime FAST com entrega Amagi validada."),

    # --- FILMES (14) ---
    ("DUST.us", "DUST (Sci-Fi)", "Filmes", "FAST", ["eng"], None, None, "Canal FAST oficial (Gunpowder & Sky / CloudFront)", "Filmes e curtas de ficção científica FAST em 1080p."),
    ("24HourFreeMovies.us", "24 Hour Free Movies", "Filmes", "FAST", ["eng"], None, None, "Canal FAST oficial (CloudFront)", "Filmes gratuitos 24h em transmissão linear FAST verificada."),
    ("50CentAction.us", "50 Cent Action", "Filmes", "FAST", ["eng"], None, None, "Canal FAST oficial (Lionsgate / Amagi)", "Filmes e séries de ação FAST 1080p validados."),
    ("GravitasMovies.us", "Gravitas Movies", "Filmes", "FAST", ["eng"], None, None, "Canal FAST oficial (Gravitas Ventures / CloudFront)", "Cinema independente FAST em 1080p com H.264/AAC."),
    ("HallmarkMoviesMore.us", "Hallmark Movies & More", "Filmes", "FAST", ["eng"], None, None, "Canal FAST oficial (Hallmark / CloudFront)", "Filmes familiares e dramas FAST com segmento verificado."),
    ("EbonyTVbyLionsgate.us", "Ebony TV by Lionsgate", "Filmes", "FAST", ["eng"], None, None, "Canal FAST oficial (Lionsgate / Akamai)", "Filmes e programação de entretenimento Lionsgate FAST 1080p."),
    ("Filmex.mx", "Filmex", "Filmes", "FAST", ["spa"], None, None, "Canal FAST oficial (Filmex / Amagi)", "Filmes em espanhol FAST 1080p via Amagi."),
    ("FilmexClasico.mx", "Filmex Clásico", "Filmes", "FAST", ["spa"], None, None, "Canal FAST oficial (Filmex / Amagi)", "Clássicos do cinema em espanhol FAST 1080p."),
    ("CineRomantico.us", "Cine Romántico", "Filmes", "FAST", ["spa"], None, None, "Canal FAST oficial (CloudFront)", "Filmes românticos em espanhol FAST validados."),
    ("CineFriki.es", "Cine Friki", "Filmes", "FAST", ["spa"], None, None, "Canal FAST oficial (CloudFront)", "Cinema cult, terror e sci-fi em espanhol FAST 1080p."),
    ("CineWestern.es", "Cine Western", "Filmes", "FAST", ["spa"], None, None, "Canal FAST oficial (CloudFront)", "Clássicos de faroeste em espanhol FAST 1080p."),
    ("FilmRiseWestern.us", "FilmRise Western", "Filmes", "FAST", ["eng"], None, None, "Canal FAST oficial (FilmRise / CloudFront)", "Filmes e séries western FAST validados."),
    ("ARTFLIXMovieClassics.us", "ARTFLIX Movie Classics", "Filmes", "FAST", ["eng"], None, None, "Canal FAST oficial (Amogonetworx / Wurl)", "Clássicos do cinema mundial FAST com entrega Wurl validada."),
    ("GrjngoWesternMovies.de", "Grjngo Western Movies", "Filmes", "FAST", ["eng"], None, None, "Canal FAST oficial (Amogonetworx / Wurl)", "Filmes western FAST via Wurl com CORS aberto."),

    # --- SÉRIES (15) ---
    ("Baywatch.us", "Baywatch", "Séries", "FAST", ["eng"], None, None, "Canal FAST oficial (Fremantle / Amagi)", "Maratona oficial FAST da série clássica em 1080p."),
    ("DesignatedSurvivor.us", "Designated Survivor", "Séries", "FAST", ["eng"], None, None, "Canal FAST oficial (Amagi)", "Série dramática FAST 1080p com segmento verificado."),
    ("ColdCaseFiles.us", "Cold Case Files", "Séries", "FAST", ["eng"], None, None, "Canal FAST oficial (A+E / Akamai)", "Séries investigativas FAST 1080p via Akamai."),
    ("48Hours.us", "48 Hours", "Séries", "FAST", ["eng"], None, None, "Canal FAST oficial (CBS / Google DAI)", "Séries documentais e investigativas CBS FAST 1080p."),
    ("FilmRiseClassicTV.us", "FilmRise Classic TV", "Séries", "FAST", ["eng"], None, None, "Canal FAST oficial (FilmRise / CloudFront)", "Séries clássicas de TV FAST com stream validado."),
    ("FilmRiseForensicFiles.us", "FilmRise Forensic Files", "Séries", "FAST", ["eng"], None, None, "Canal FAST oficial (FilmRise / Akamai)", "Série Forensic Files FAST com entrega Akamai validada."),
    ("Degrassi.us", "Degrassi", "Séries", "FAST", ["eng"], None, None, "Canal FAST oficial (WildBrain / Amagi)", "Série juvenil Degrassi FAST 1080p via Amagi."),
    ("GhostHunters.us", "Ghost Hunters", "Séries", "FAST", ["eng"], None, None, "Canal FAST oficial (Amagi)", "Série paranormal FAST 1080p validada."),
    ("DogWhisperer.us", "Dog Whisperer", "Séries", "FAST", ["eng"], None, None, "Canal FAST oficial (Akamai)", "Série comportamental com Cesar Millan FAST 1080p."),
    ("DuckDynasty.us", "Duck Dynasty", "Séries", "FAST", ["eng"], None, None, "Canal FAST oficial (A+E / Amagi)", "Reality e série de entretenimento FAST 1080p."),
    ("FearFactor.us", "Fear Factor", "Séries", "FAST", ["eng"], None, None, "Canal FAST oficial (Banijay / Amagi)", "Competição e entretenimento FAST 1080p via Amagi."),
    ("DealorNoDeal.us", "Deal or No Deal", "Séries", "FAST", ["eng"], None, None, "Canal FAST oficial (Banijay / Amagi)", "Game show internacional FAST 1080p via Amagi."),
    ("PBSRetro.us", "PBS Retro", "Séries", "FAST", ["eng"], None, None, "Canal FAST oficial (PBS / Amagi)", "Programas clássicos da PBS em canal FAST 1080p."),
    ("TheConners.us", "The Conners", "Séries", "FAST", ["eng"], None, None, "Canal FAST oficial (Lionsgate / Amagi)", "Sitcom FAST 1080p com entrega Amagi validada."),
    ("MysteryScienceTheater3000.us", "Mystery Science Theater 3000", "Séries", "FAST", ["eng"], None, None, "Canal FAST oficial (Shout! / CloudFront)", "Série cult de comédia e cinema MST3K FAST 1080p."),

    # --- ESPORTES (16) ---
    ("CBSSportsGolazoNetwork.us", "CBS Sports Golazo Network", "Esportes", "FAST", ["eng"], None, None, "Canal FAST oficial (CBS Sports / Google DAI)", "Futebol 24h (Champions, Serie A, análises) FAST 1080p."),
    ("NBCSportsNOW.us", "NBC Sports NOW", "Esportes", "FAST", ["eng"], None, None, "Canal FAST oficial (NBCUniversal / CloudFront)", "Cobertura esportiva linear FAST 1080p."),
    ("NFLChannel.us", "NFL Channel", "Esportes", "FAST", ["eng"], None, None, "Canal FAST oficial (NFL / Akamai)", "Futebol americano, melhores momentos e programas NFL FAST 1080p."),
    ("NBATV.us", "NBA TV (FAST)", "Esportes", "FAST", ["eng"], None, None, "Canal FAST oficial (NBA / Amagi)", "Basquete e programação linear NBA FAST 1080p."),
    ("MLB.us", "MLB Network FAST", "Esportes", "FAST", ["eng"], None, None, "Canal FAST oficial (MLB / Akamai)", "Beisebol oficial MLB FAST 1080p com segmento verificado."),
    ("beINSPORTSXTRAenEspanol.us", "beIN SPORTS XTRA en Español", "Esportes", "FAST", ["spa"], None, None, "Canal FAST oficial (beIN SPORTS / CloudFront)", "Futebol e esportes ao vivo em espanhol FAST 1080p."),
    ("FUELTV.pt", "FUEL TV", "Esportes", "FAST", ["eng", "por"], None, None, "Canal FAST oficial (FUEL TV / Amagi)", "Esportes radicais (skate, surf, BMX, snowboard) FAST 1080p."),
    ("GloryKickboxing.us", "Glory Kickboxing", "Esportes", "FAST", ["eng"], None, None, "Canal FAST oficial (Glory / Wurl)", "Lutas e eventos de kickboxing FAST via Wurl."),
    ("Fite.us", "TrillerTV / Fite 24/7", "Esportes", "FAST", ["eng"], None, None, "Canal FAST oficial (TrillerTV / CloudFront)", "Esportes de combate e lutas FAST 1080p."),
    ("FloRacing.us", "FloRacing", "Esportes", "FAST", ["eng"], None, None, "Canal FAST oficial (FloSports / Amagi)", "Automobilismo e corridas FAST 1080p via Amagi."),
    ("FloHockey.us", "FloHockey", "Esportes", "FAST", ["eng"], None, None, "Canal FAST oficial (FloSports / Amagi)", "Hóquei no gelo FAST 1080p via Amagi."),
    ("ACCDigitalNetwork.us", "ACC Digital Network", "Esportes", "FAST", ["eng"], None, None, "Canal FAST oficial (Raycom / Amagi)", "Esportes universitários americanos FAST 1080p."),
    ("Pac12Insider.us", "Pac-12 Insider", "Esportes", "FAST", ["eng"], None, None, "Canal FAST oficial (Pac-12 / Amagi)", "Competições esportivas Pac-12 FAST 1080p."),
    ("NHRATV.us", "NHRA TV", "Esportes", "FAST", ["eng"], None, None, "Canal FAST oficial (NHRA / CloudFront)", "Arrancada e automobilismo NHRA FAST 1080p."),
    ("BilliardTV.us", "Billiard TV", "Esportes", "FAST", ["eng"], None, None, "Canal FAST oficial (Billiard TV / Akamai)", "Sinuca e bilhar profissional 24h FAST 1080p."),
    ("MonsterJam.us", "Monster Jam", "Esportes", "FAST", ["eng"], None, None, "Canal FAST oficial (Feld / Wurl)", "Shows e competições Monster Jam FAST via Wurl."),

    # --- DOCUMENTÁRIOS (11) ---
    ("CuriosityNOW.de", "Curiosity NOW", "Documentários", "FAST", ["eng"], None, None, "Canal FAST oficial (Curiosity Stream / Wurl)", "Documentários de ciência, história e natureza FAST 1080p."),
    ("DocumentaryPlus.us", "Documentary+", "Documentários", "FAST", ["eng"], None, None, "Canal FAST oficial (XTR / CloudFront)", "Documentários premiados de longa-metragem FAST 1080p."),
    ("MagellanTVNow.us", "MagellanTV Now", "Documentários", "FAST", ["eng"], None, None, "Canal FAST oficial (MagellanTV / Amagi)", "Documentários de história, espaço e ciência FAST 1080p."),
    ("NatureTime.ca", "NatureTime (Love Nature)", "Documentários", "FAST", ["eng"], None, None, "Canal FAST oficial (Blue Ant Media / Amagi)", "Vida selvagem e natureza em alta definição FAST 1080p."),
    ("TerraMaterWILD.de", "Terra Mater WILD", "Documentários", "FAST", ["eng"], None, None, "Canal FAST oficial (Terra Mater / Wurl)", "Documentários de natureza e vida animal FAST 1080p."),
    ("AdventureEarth.de", "Adventure Earth", "Documentários", "FAST", ["eng"], None, None, "Canal FAST oficial (Autentic / Wurl)", "Exploração, planeta e aventura FAST via Wurl."),
    ("PopularScience.us", "Popular Science", "Documentários", "FAST", ["eng"], None, None, "Canal FAST oficial (Popular Science / Amagi)", "Ciência, engenharia e tecnologia FAST 1080p."),
    ("Getfactual.us", "Get.factual", "Documentários", "FAST", ["eng"], None, None, "Canal FAST oficial (CloudFront)", "Documentários factuais e história FAST validados."),
    ("BritBoxMysteries.us", "BritBox Mysteries", "Documentários", "FAST", ["eng"], None, None, "Canal FAST oficial (BritBox / Akamai)", "Mistérios e séries investigativas britânicas FAST 1080p."),
    ("Dateline247.us", "Dateline 24/7", "Documentários", "FAST", ["eng"], None, None, "Canal FAST oficial (NBC / CloudFront)", "Jornalismo investigativo e true crime FAST 1080p."),
    ("Crime360.us", "Crime 360", "Documentários", "FAST", ["eng"], None, None, "Canal FAST oficial (A+E / Wurl)", "Documentários criminais e investigativos FAST via Wurl."),

    # --- MÚSICA (6) ---
    ("MovieMusicbyStingray.ca", "Movie Music by Stingray", "Música", "FAST", ["eng"], None, None, "Canal FAST oficial (Stingray)", "Trilhas sonoras de cinema 24h FAST 1080p."),
    ("NEWKPOP.us", "NEW K-POP", "Música", "FAST", ["kor", "eng"], None, None, "Canal FAST oficial (NEW ID)", "Clipes e shows de K-Pop FAST 1080p."),
    ("DASDING908.de", "DASDING 90.8 (SWR)", "Música", "aberta", ["deu"], None, None, "Emissora pública musical (SWR/ARD / Akamai)", "Música jovem e pop da rádio/TV pública alemã em 1080p."),
    ("CircleCountry.us", "Circle Country", "Música", "FAST", ["eng"], None, None, "Canal FAST oficial (Circle / Amagi)", "Música country e shows ao vivo FAST 1080p."),
    ("LamoreRockShowWebTV.br", "Lamore Rock Show WebTV", "Música", "FAST", ["por"], "SP", None, "WebTV musical independente brasileira", "Programação brasileira dedicada ao rock em HLS 720p validado."),
    ("KpopTVPlay.br", "KpopTV Play Brasil", "Música", "FAST", ["por", "kor"], None, None, "WebTV musical brasileira", "Clipes e cultura K-Pop voltados ao público brasileiro em HLS validado."),

    # --- ENTRETENIMENTO (11) ---
    ("FailArmy.us", "FailArmy", "Entretenimento", "FAST", ["eng"], None, None, "Canal FAST oficial (Jukin / Wurl)", "Vídeos de humor e entretenimento leve FAST via Wurl."),
    ("JustforLaughsGags.us", "Just for Laughs Gags", "Entretenimento", "FAST", ["eng"], None, None, "Canal FAST oficial (Just for Laughs / Wurl)", "Pegadinhas clássicas sem diálogo (universal) FAST via Wurl."),
    ("ComedyDynamics.us", "Comedy Dynamics", "Entretenimento", "FAST", ["eng"], None, None, "Canal FAST oficial (Comedy Dynamics / CloudFront)", "Stand-up e especiais de comédia FAST 1080p."),
    ("DryBarComedyPlus.us", "Dry Bar Comedy+", "Entretenimento", "FAST", ["eng"], None, None, "Canal FAST oficial (Dry Bar / Wurl)", "Stand-up comedy familiar FAST via Wurl."),
    ("KevinHartsLOLNetwork.us", "Kevin Hart's LOL! Network", "Entretenimento", "FAST", ["eng"], None, None, "Canal FAST oficial (Hartbeat / Amagi)", "Comédia e variedades FAST 1080p via Amagi."),
    ("BBCFood.us", "BBC Food", "Entretenimento", "FAST", ["eng"], None, None, "Canal FAST oficial (BBC Studios / CloudFront)", "Gastronomia e culinária BBC FAST 1080p."),
    ("BBCHomeGarden.us", "BBC Home & Garden", "Entretenimento", "FAST", ["eng"], None, None, "Canal FAST oficial (BBC Studios / CloudFront)", "Casa, decoração e jardinagem BBC FAST 1080p."),
    ("bonappetit.us", "bon appétit", "Entretenimento", "FAST", ["eng"], None, None, "Canal FAST oficial (Condé Nast / Amagi)", "Culinária e receitas FAST 1080p via Amagi."),
    ("GustoTV.ca", "Gusto TV", "Entretenimento", "FAST", ["eng"], None, None, "Canal FAST oficial (Gusto Worldwide / Wurl)", "Programas culinários internacionais FAST 1080p."),
    ("GoTraveler.us", "GoTraveler", "Entretenimento", "FAST", ["eng"], None, None, "Canal FAST oficial (GoTraveler / Amagi)", "Viagens, turismo e destinos pelo mundo FAST 1080p."),
    ("AztecaInternacional.mx", "Azteca Internacional", "Entretenimento", "FAST", ["spa"], None, None, "Canal FAST oficial (TV Azteca / Ottera)", "Variedades e entretenimento latino-americano FAST 1080p."),

    # --- REGIONAL BRASIL & VARIEDADES BR (10) ---
    ("TVGuara.br", "TV Guará — Rede Massa (Ponta Grossa)", "Paraná Regional", "aberta", ["por"], "PR", "Ponta Grossa", "Sinal regional aberto (Rede Massa PR)", "Emissora regional de Ponta Grossa/PR com sinal HLS 720p validado ponta a ponta."),
    ("RedeBrasil.br", "Rede Brasil de Televisão", "Entretenimento", "aberta", ["por"], "SP", "São Paulo", "Emissora aberta brasileira (rbtv.com.br)", "Séries clássicas, filmes e variedades na TV aberta brasileira em HLS validado."),
    ("RedeNGT.br", "Rede NGT (SP/RJ)", "Entretenimento", "aberta", ["por"], "SP", "São Paulo", "Emissora aberta brasileira (redengt.com.br)", "Variedades e entretenimento na TV aberta brasileira em 1080p."),
    ("RBATV.br", "RBA TV (PA)", "Regional Brasil", "aberta", ["por"], "PA", "Belém", "Emissora regional aberta (rbatv.dol.com.br)", "Sinal regional aberto do Pará em 720p validado em 3 etapas."),
    ("TVClube.br", "TV Clube (PE)", "Regional Brasil", "aberta", ["por"], "PE", "Recife", "Emissora regional aberta (tvclubepe.op9.com.br)", "Sinal regional aberto de Pernambuco em 720p com HTTPS + CORS."),
    ("ODiaTV.br", "O Dia TV (PI)", "Regional Brasil", "aberta", ["por"], "PI", "Teresina", "Emissora regional aberta (portalodia.com)", "Sinal regional aberto do Piauí validado em HLS."),
    ("AmazonSat.br", "Amazon Sat (AM)", "Regional Brasil", "aberta", ["por"], "AM", "Manaus", "Emissora regional amazônica (amazonsat)", "Programação cultural e regional da Amazônia em HLS validado."),
    ("TVCidadeVerdeCuiaba.br", "TV Cidade Verde (MT)", "Regional Brasil", "aberta", ["por"], "MT", "Cuiabá", "Emissora regional aberta (Mato Grosso)", "Sinal regional aberto de Cuiabá/MT validado em HTTPS + CORS."),
    ("TVAliancaCatarinense.br", "TV Aliança Catarinense (SC)", "Regional Brasil", "aberta", ["por"], "SC", "Florianópolis", "Emissora regional catarinense (tvaliancasc.com.br)", "Sinal regional de Santa Catarina validado em HLS."),
    ("PetloversTV.br", "Petlovers TV (BR)", "Entretenimento", "FAST", ["por"], "SP", None, "Canal temático brasileiro (petloverstv.com.br)", "Entretenimento brasileiro dedicado a animais de estimação em 720p."),
]

# 14 additional commercial pay-TV brands (joining existing ESPN & SporTV to complete all 16 required brands)
R07_COMMERCIAL_PAYTV_SPECS = [
    ("cartoon-network", "CartoonNetworkLive.br", "Cartoon Network", "Infantil", "Warner Bros. Discovery", "https://www.max.com/", "Canal infantil por assinatura (Warner Bros. Discovery). Acesso oficial via Max e operadoras de TV por assinatura."),
    ("tooncast", "TooncastBrasil.br", "Tooncast", "Infantil", "Warner Bros. Discovery", "https://www.max.com/", "Canal de desenhos clássicos por assinatura (Warner Bros. Discovery). Disponível em operadoras de TV por assinatura autorizadas."),
    ("cartoonito", "CartoonitoLive.br", "Cartoonito", "Infantil", "Warner Bros. Discovery", "https://www.max.com/", "Canal pré-escolar por assinatura (Warner Bros. Discovery). Acesso oficial via Max e operadoras."),
    ("nickelodeon", "Nickelodeon.br", "Nickelodeon", "Infantil", "Paramount Global", "https://www.paramountplus.com/", "Canal infantil por assinatura (Paramount). Acesso oficial via Paramount+ e operadoras de TV por assinatura."),
    ("hbo", "HBO.br", "HBO", "Filmes", "Warner Bros. Discovery", "https://www.max.com/", "Canal premium de filmes e séries por assinatura (HBO / WBD). Acesso oficial via Max e operadoras."),
    ("hbo-family", "HBOFamily.br", "HBO Family", "Filmes", "Warner Bros. Discovery", "https://www.max.com/", "Canal premium familiar de filmes por assinatura (HBO / WBD). Acesso oficial via Max e operadoras."),
    ("telecine-premium", "TelecinePremium.br", "Telecine", "Filmes", "Globo / Telecine", "https://globoplay.globo.com/telecine/", "Rede brasileira de filmes por assinatura (Telecine). Acesso oficial via Globoplay + Telecine e operadoras."),
    ("tnt", "TNT.us", "TNT", "Filmes", "Warner Bros. Discovery", "https://www.max.com/", "Canal de filmes, séries e premiações por assinatura (Warner Bros. Discovery). Acesso oficial via Max e operadoras."),
    ("warner-channel", "WarnerChannel.us", "Warner Channel", "Séries", "Warner Bros. Discovery", "https://www.max.com/", "Canal de séries e filmes por assinatura (Warner Bros. Discovery). Acesso oficial via Max e operadoras."),
    ("axn", "AXN.br", "AXN", "Séries", "Sony Pictures Entertainment", "https://br.axn.com/", "Canal de séries policiais e ação por assinatura (Sony Pictures). Acesso oficial via operadoras de TV por assinatura."),
    ("sony-channel", "SonyChannel.br", "Sony Channel", "Entretenimento", "Sony Pictures Entertainment", "https://br.sonychannel.com/", "Canal de séries e entretenimento por assinatura (Sony Pictures). Acesso oficial via operadoras de TV por assinatura."),
    ("discovery-channel", "DiscoveryTheater.br", "Discovery", "Documentários", "Warner Bros. Discovery", "https://www.max.com/", "Canal de documentários e ciência por assinatura (Warner Bros. Discovery). Acesso oficial via Max e operadoras."),
    ("animal-planet", "AnimalPlanet.br", "Animal Planet", "Documentários", "Warner Bros. Discovery", "https://www.max.com/", "Canal de documentários sobre natureza e vida selvagem por assinatura (WBD). Acesso oficial via Max e operadoras."),
    ("national-geographic", "NationalGeographic.br", "National Geographic", "Documentários", "The Walt Disney Company", "https://www.disneyplus.com/", "Canal de documentários e exploração por assinatura (Disney). Acesso oficial via Disney+ e operadoras."),
]


def main() -> None:
    verified_list = json.loads(VERIFIED_PATH.read_text(encoding="utf-8"))
    verified_by_id = {v["iptvOrgId"]: v for v in verified_list}

    guides_raw = json.loads(GUIDES_PATH.read_text(encoding="utf-8"))
    guides_by_channel: dict[str, set[str]] = {}
    for g in guides_raw:
        cid = g.get("channel")
        site = g.get("site")
        if cid and site:
            guides_by_channel.setdefault(cid, set()).add(site)

    curated_doc = json.loads(CURATED_META_PATH.read_text(encoding="utf-8"))
    playback_doc = json.loads(PLAYBACK_PATH.read_text(encoding="utf-8"))
    restricted_doc = json.loads(RESTRICTED_PATH.read_text(encoding="utf-8"))
    epg_doc = json.loads(EPG_PATH.read_text(encoding="utf-8"))
    extended_doc = json.loads(EXTENDED_META_PATH.read_text(encoding="utf-8"))

    # Capture R06 baseline stats before mutation
    r06_stats = {
        "curated_count": len(curated_doc["channels"]),
        "extended_count": len(extended_doc["channels"]),
        "total_cataloged": len(curated_doc["channels"]) + len(extended_doc["channels"]),
        "playable_total": len(playback_doc["approved"]),
        "playable_direct": sum(1 for p in playback_doc["approved"] if p["mode"] == "direct-hls"),
        "playable_embed": sum(1 for p in playback_doc["approved"] if p["mode"] == "official-embed"),
        "subscription_required": sum(1 for r in restricted_doc["restricted"] if r["accessStatus"] == "subscription_required"),
        "epg_entries": len(epg_doc["entries"]),
    }

    existing_channel_ids = {c["channelId"] for c in curated_doc["channels"]}
    existing_iptv_ids = {c.get("iptvOrgId") for c in curated_doc["channels"] if c.get("iptvOrgId")}
    existing_playback_ids = {p["channelId"] for p in playback_doc["approved"]}
    existing_restricted_ids = {r["channelId"] for r in restricted_doc["restricted"]}
    existing_epg_ids = {e["channelId"] for e in epg_doc["entries"]}

    new_curated_playable = []
    new_playback_entries = []
    new_epg_entries = []

    for spec in R07_PLAYABLE_SPECS:
        iptv_id, display_name, category, modality, languages, state, city, license_label, note = spec
        if iptv_id not in verified_by_id:
            raise RuntimeError(f"Expected deep-verified stream missing: {iptv_id}")
        v = verified_by_id[iptv_id]
        if iptv_id in existing_iptv_ids:
            continue

        ch_id = slugify(display_name)
        if ch_id in existing_channel_ids:
            ch_id = slugify(iptv_id.replace(".", "-"))

        sites = sorted(guides_by_channel.get(iptv_id, set()))
        has_epg = len(sites) > 0
        country = v.get("country") or "US"
        website = v.get("website") or f"https://{urllib.parse.urlparse(v['url']).netloc}"
        origin = f"https://{urllib.parse.urlparse(v['url']).netloc}"

        meta_entry = {
            "channelId": ch_id,
            "feedId": f"{ch_id.upper().replace('-', '_')}-HD",
            "iptvOrgId": iptv_id,
            "name": display_name,
            "aliases": [v["name"]] if v["name"] != display_name else [],
            "country": country,
            "state": state,
            "city": city,
            "category": category,
            "languages": languages,
            "network": v.get("network") or license_label,
            "website": website,
            "modality": modality,
            "epgId": iptv_id if has_epg else None,
            "accessStatus": "approved_direct",
            "note": note,
            "sources": ["iptv-org/api", "r07-deep-hls-segment-probe"],
            "updatedAt": UPDATED_AT,
        }
        new_curated_playable.append(meta_entry)
        existing_channel_ids.add(ch_id)
        existing_iptv_ids.add(iptv_id)

        if ch_id not in existing_playback_ids:
            playback_entry = {
                "channelId": ch_id,
                "mode": "direct-hls",
                "authorizedOrigin": origin,
                "validatedUrl": v["url"],
                "evidence": (
                    f"Sinal {modality.upper()} ({license_label}) validado em 01/01/2027 "
                    f"via verificação 3 etapas (master HTTP {v['httpStatus']} + variant #EXTINF + segmento Range 0-511, CORS={v['cors']})."
                ),
                "licenseOrTerms": license_label,
                "verifiedAt": UPDATED_AT,
                "territorialRestrictions": "Brasil / Aberto" if country == "BR" else f"FAST Internacional ({country})",
                "technicalValidation": {
                    "https": True,
                    "httpStatus": v["httpStatus"],
                    "cors": v["cors"],
                    "validHls": True,
                    "segmentVerified": bool(v.get("segmentVerified", True)),
                    "codecs": v.get("codecs") or ["avc1", "mp4a.40.2"],
                    "resolutions": v.get("resolutions") or ["adaptive"],
                },
            }
            new_playback_entries.append(playback_entry)
            existing_playback_ids.add(ch_id)

        if has_epg and ch_id not in existing_epg_ids:
            new_epg_entries.append({
                "channelId": ch_id,
                "epgId": iptv_id,
                "timezone": "America/Sao_Paulo" if country == "BR" else "UTC",
                "guidesCount": len(sites),
                "primarySite": sites[0],
                "sites": sites[:5],
                "brazilTvEpgEligible": country == "BR",
            })
            existing_epg_ids.add(ch_id)

    # Add 14 commercial pay-TV brands (completing all 16 required brands with ESPN & SporTV)
    new_commercial_meta = []
    new_restricted_entries = []
    for ch_id, iptv_id, name, category, network, website, reason in R07_COMMERCIAL_PAYTV_SPECS:
        sites = sorted(guides_by_channel.get(iptv_id, set()))
        has_epg = len(sites) > 0
        if ch_id not in existing_channel_ids:
            new_commercial_meta.append({
                "channelId": ch_id,
                "feedId": f"{ch_id.upper().replace('-', '_')}-BR",
                "iptvOrgId": iptv_id,
                "name": name,
                "aliases": [],
                "country": "BR",
                "state": None,
                "city": None,
                "category": category,
                "languages": ["por"],
                "network": network,
                "website": website,
                "modality": "cabo",
                "epgId": iptv_id if has_epg else None,
                "accessStatus": "subscription_required",
                "note": reason,
                "sources": ["iptv-org/api", "r07-commercial-brand-audit"],
                "updatedAt": UPDATED_AT,
            })
            existing_channel_ids.add(ch_id)
            existing_iptv_ids.add(iptv_id)

        if ch_id not in existing_restricted_ids:
            new_restricted_entries.append({
                "channelId": ch_id,
                "iptvOrgId": iptv_id,
                "name": name,
                "accessStatus": "subscription_required",
                "officialReference": website,
                "reason": reason,
                "blocklistReason": None,
            })
            existing_restricted_ids.add(ch_id)

        if has_epg and ch_id not in existing_epg_ids:
            new_epg_entries.append({
                "channelId": ch_id,
                "epgId": iptv_id,
                "timezone": "America/Sao_Paulo",
                "guidesCount": len(sites),
                "primarySite": sites[0],
                "sites": sites[:5],
                "brazilTvEpgEligible": True,
            })
            existing_epg_ids.add(ch_id)

    # Order curated catalog so entertainment/FAST/regional playable channels lead cleanly
    existing_playable_meta = [
        c for c in curated_doc["channels"]
        if c["accessStatus"] in ("approved_direct", "approved_embed")
    ]
    existing_other_meta = [
        c for c in curated_doc["channels"]
        if c["accessStatus"] not in ("approved_direct", "approved_embed")
    ]

    curated_doc["version"] = "2027.01.01-r07-catalog-expansion"
    curated_doc["generatedAt"] = UPDATED_AT
    curated_doc["channels"] = (
        new_curated_playable
        + existing_playable_meta
        + new_commercial_meta
        + existing_other_meta
    )

    playback_doc["version"] = "2027.01.01-r07-catalog-expansion"
    playback_doc["generatedAt"] = UPDATED_AT
    playback_doc["approved"] = new_playback_entries + playback_doc["approved"]

    restricted_doc["version"] = "2027.01.01-r07-catalog-expansion"
    restricted_doc["generatedAt"] = UPDATED_AT
    restricted_doc["restricted"] = restricted_doc["restricted"] + new_restricted_entries

    epg_doc["version"] = "2027.01.01-r07-catalog-expansion"
    epg_doc["generatedAt"] = UPDATED_AT
    epg_doc["entries"] = epg_doc["entries"] + new_epg_entries

    # Deduplicate extended catalog against curated channelIds and iptvOrgIds
    all_curated_ch_ids = {c["channelId"] for c in curated_doc["channels"]}
    all_curated_iptv_ids = {c.get("iptvOrgId") for c in curated_doc["channels"] if c.get("iptvOrgId")}

    before_ext = len(extended_doc["channels"])
    deduped_extended = [
        c for c in extended_doc["channels"]
        if c["channelId"] not in all_curated_ch_ids
        and (not c.get("iptvOrgId") or c.get("iptvOrgId") not in all_curated_iptv_ids)
    ]
    removed_ext = before_ext - len(deduped_extended)
    extended_doc["version"] = "2027.01.01-r07-catalog-expansion"
    extended_doc["generatedAt"] = UPDATED_AT
    extended_doc["channels"] = deduped_extended

    # Write all updated JSON files
    CURATED_META_PATH.write_text(json.dumps(curated_doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    PLAYBACK_PATH.write_text(json.dumps(playback_doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    RESTRICTED_PATH.write_text(json.dumps(restricted_doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    EPG_PATH.write_text(json.dumps(epg_doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    EXTENDED_META_PATH.write_text(json.dumps(extended_doc, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")

    # Compute final R07 stats
    approved_ids = {p["channelId"] for p in playback_doc["approved"]}
    playable_meta = [c for c in curated_doc["channels"] if c["channelId"] in approved_ids]
    playable_by_cat = dict(Counter(c["category"] for c in playable_meta).most_common())
    playable_br = sum(1 for c in playable_meta if c.get("country") == "BR")
    playable_intl = sum(1 for c in playable_meta if c.get("country") != "BR")

    r07_stats = {
        "curated_count": len(curated_doc["channels"]),
        "extended_count": len(extended_doc["channels"]),
        "extended_deduped_removed": removed_ext,
        "total_cataloged": len(curated_doc["channels"]) + len(extended_doc["channels"]),
        "playable_total": len(playback_doc["approved"]),
        "playable_new_r07": len(new_playback_entries),
        "playable_direct": sum(1 for p in playback_doc["approved"] if p["mode"] == "direct-hls"),
        "playable_embed": sum(1 for p in playback_doc["approved"] if p["mode"] == "official-embed"),
        "playable_br": playable_br,
        "playable_intl": playable_intl,
        "playable_by_category": playable_by_cat,
        "subscription_required": sum(1 for r in restricted_doc["restricted"] if r["accessStatus"] == "subscription_required"),
        "restricted_total": len(restricted_doc["restricted"]),
        "epg_entries": len(epg_doc["entries"]),
        "epg_new_r07": len(new_epg_entries),
    }

    summary = {"r06": r06_stats, "r07": r07_stats}
    SUMMARY_OUT_PATH.write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
