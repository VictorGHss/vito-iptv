/**
 * Fixture local R04 para validação rápida do player HLS.js / Media3 e da UI de playlists particulares
 * enquanto o pipeline definitivo de catálogo evolui na branch agent/codex/r04-catalog.
 * Todas as URLs abaixo são transmissões HTTPS públicas/abertas verificadas com CORS em 01/01/2027.
 */
export const R04_SAMPLE_M3U_NAME = 'Lista Exemplo BR & Internacional (HTTPS)';

export const R04_SAMPLE_M3U_CONTENT = `#EXTM3U
#EXTINF:-1 tvg-id="TVCamara.br" tvg-country="BR" tvg-language="por" group-title="Legislativo & Público",TV Câmara
https://stream3.camara.gov.br/tv1/manifest.m3u8
#EXTINF:-1 tvg-id="CanalGov.br" tvg-country="BR" tvg-language="por" group-title="Legislativo & Público",Canal Gov (EBC)
https://canalgov-stream.ebc.com.br/index.m3u8
#EXTINF:-1 tvg-id="CanalEducacao.br" tvg-country="BR" tvg-language="por" group-title="Educação & Cultura",Canal Educação (EBC)
https://canaleducacao-stream.ebc.com.br/index.m3u8
#EXTINF:-1 tvg-id="TVBrasil.br" tvg-country="BR" tvg-language="por" group-title="Legislativo & Público",TV Brasil
https://cdn-6.nxplay.com.br/TV_BRASIL/index.m3u8
#EXTINF:-1 tvg-id="Catve2.br" tvg-country="BR" tvg-language="por" group-title="Paraná Regional",CATVE 2 (PR)
https://5b33b873179a2.streamlock.net:1443/catve2/catve2/playlist.m3u8
#EXTINF:-1 tvg-id="RecordNews.br" tvg-country="BR" tvg-language="por" group-title="Notícias",Record News
https://rnw-rn.otteravision.com/rnw/rn/rnw_rn.m3u8
#EXTINF:-1 tvg-id="EuronewsPortuguese.fr" tvg-country="FR" tvg-language="por" group-title="Internacional & FAST",Euronews Português
https://6e52fb8b.wurl.com/master/f36d25e7e52f1ba8d7e56eb859c636563214f541/UmxheHhUVi1ldV9FdXJvbmV3c1BvcnR1Z3Vlc19ITFM/playlist.m3u8
#EXTINF:-1 tvg-id="DW.de" tvg-country="DE" tvg-language="eng" group-title="Internacional & FAST",DW (Deutsche Welle)
https://dwamdstream103.akamaized.net/hls/live/2015526/dwstream103/master.m3u8
#EXTINF:-1 tvg-id="MuxQA" tvg-country="US" tvg-language="eng" group-title="Referência Técnica",Mux HLS Reference
https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8
`;
