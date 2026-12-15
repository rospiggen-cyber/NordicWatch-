import {execFileSync} from 'node:child_process';
import {mkdirSync,readFileSync,writeFileSync,lstatSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {card} from './opensky-staging.mjs';

const out=process.argv[2];
if(!out)throw Error('Provide a new output directory');
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const commit=git('rev-parse','HEAD');
mkdirSync(out);
const flag='new URLSearchParams(location.search).get("adsbStaging")==="1"';
const files=git('ls-files','-z').split('\0').filter(path=>
  /^(?:[\w-]+\.(?:m?js|html)|icon-(?:192|512)\.png|manifest\.webmanifest|(?:data|mock)\/[\w-]+\.json|vendor\/leaflet\/(?:images\/[\w-]+\.png|leaflet\.(?:css|js)))$/.test(path));
for(const file of files){
  if(!lstatSync(file).isFile())throw Error('Unexpected asset type');
  let data=readFileSync(file);
  if(file==='index.html'){
    const original=data.toString();
    if(original.split(flag).length!==3)throw Error('Review staging mode gates');
    const marker='<div class="card" id="adsbGeoCard"';
    if(!original.includes(marker))throw Error("Missing staging sidebar");
    const report=JSON.parse(readFileSync('staging/opensky.json','utf8'));
    data=original.replace(marker,card(report)+marker).replaceAll(flag,'true')
      .replace('v1.2 · ADS-B STAGING";','v1.2 · ADS-B STAGING · '+commit.slice(0,7)+'";')
      .replace('ADS-B STAGING · CACHED 5-MIN SNAPSHOTS · PARTIAL SENSOR COVERAGE','STAGING · '+commit.slice(0,7)+' · TEST DATA & CACHED ADS-B · PARTIAL COVERAGE');
    if(!data.includes(commit.slice(0,7)))throw Error('Missing build marker');
  }
  if(file==='manifest.webmanifest'){
    data=JSON.stringify({...JSON.parse(data),name:'NordicWatch Staging',short_name:'NW Staging'});
  }
  mkdirSync(dirname(join(out,file)),{recursive:true});
  writeFileSync(join(out,file),data);
}
writeFileSync(join(out,'version.json'),JSON.stringify({environment:'staging',commit}));
writeFileSync(join(out,'_headers'),`/*
  Cache-Control: no-store
  X-Robots-Tag: noindex, nofollow
  X-Content-Type-Options: nosniff
  Content-Security-Policy: default-src 'self'; connect-src 'self' https://nordicwatch-adsb-cache-staging.rospiggen.workers.dev; img-src 'self' data: blob: https://tile.openstreetmap.org; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'none'
`);
