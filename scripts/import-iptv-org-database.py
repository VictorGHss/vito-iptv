#!/usr/bin/env python3
"""Expand catalog metadata from a local iptv-org/database channels.csv snapshot.

This only imports metadata and never imports stream URLs. Run after the curated
R03 generator so curated authorization and playback records remain authoritative.
"""
import argparse, csv, hashlib, json, pathlib, re

COUNTRIES = {'BR','US','CA','MX','AR','CL','CO','PT','ES','GB','UK','FR','DE','IT','JP','KR','AU','NZ','IN','ZA','QA'}
CATEGORY = {'general':'TV aberta','news':'Notícias','sports':'Esportes','movies':'Filmes','series':'Séries','documentary':'Documentários','kids':'Infantil','legislative':'TV aberta','entertainment':'Entretenimento','animation':'Infantil','music':'Entretenimento'}

def main():
    parser=argparse.ArgumentParser(); parser.add_argument('channels_csv',type=pathlib.Path); args=parser.parse_args()
    root=pathlib.Path(__file__).resolve().parents[1]; doc=json.loads((root/'data/catalog.metadata.json').read_text())
    known_org={c.get('iptvOrgId') for c in doc['channels'] if c.get('iptvOrgId')}; known_ids={c['channelId'] for c in doc['channels']}
    sha=hashlib.sha256(args.channels_csv.read_bytes()).hexdigest(); eligible=0; added=[]
    with args.channels_csv.open(encoding='utf-8',newline='') as handle:
        for row in csv.DictReader(handle):
            if row['country'] not in COUNTRIES or row['is_nsfw'].lower()=='true' or row['closed']: continue
            cats=[CATEGORY[v] for v in row['categories'].split(';') if v in CATEGORY]
            if not cats: continue
            eligible+=1
            org=row['id']
            if org in known_org: continue
            cid='iptvorg-'+re.sub('[^a-z0-9]+','-',org.lower()).strip('-')
            if cid in known_ids: cid += '-'+hashlib.sha1(org.encode()).hexdigest()[:6]
            known_ids.add(cid); known_org.add(org)
            added.append({'channelId':cid,'feedId':row['country']+'-NAT','iptvOrgId':org,'name':row['name'],'aliases':[x for x in row['alt_names'].split(';') if x],'country':row['country'],'category':cats[0],'languages':[],'network':row['network'] or None,'website':row['website'] or None,'modality':'aberta' if cats[0]=='TV aberta' else 'indefinida','epgId':None,'accessStatus':'official_link','note':'Metadados importados de iptv-org/database; a listagem não autoriza reprodução. Consulte o site oficial.','sources':['iptv-org/database (channels.csv)'],'updatedAt':doc['generatedAt']})
    doc['channels'].extend(added); doc['summary']['cataloged']=len(doc['channels']); doc['summary']['official_link']+=len(added); doc['iptvOrgSnapshot'].update(databaseChannels=eligible,databaseCsvSha256=sha,importedMetadataOnly=len(added))
    combined=doc['channels']; curated=[channel for channel in combined if channel.get('sources') != ['iptv-org/database (channels.csv)']]; extended=[channel for channel in combined if channel.get('sources') == ['iptv-org/database (channels.csv)']]
    doc['channels']=curated
    (root/'data/catalog.metadata.json').write_text(json.dumps(doc,ensure_ascii=False,indent=2)+'\n')
    (root/'apps/web/public/data/catalog.metadata.extended.json').write_text(json.dumps({'schemaVersion':doc['schemaVersion'],'generatedAt':doc['generatedAt'],'channels':extended},ensure_ascii=False,separators=(',',':'))+'\n')
    print(f'eligible={eligible} added={len(added)} total={len(curated)+len(extended)} source_sha256={sha}')
if __name__=='__main__': main()
