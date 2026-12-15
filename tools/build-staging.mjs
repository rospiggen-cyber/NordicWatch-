import {execFileSync} from 'node:child_process';
import {mkdirSync,readFileSync,writeFileSync,lstatSync} from 'node:fs';
import {addTrace} from './trace-build.mjs';
import {dirname,join} from 'node:path';

const out=process.argv[2];
if(!out)throw Error('Provide a new output directory');
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const commit=git('rev-parse','HEAD');
mkdirSync(out);
const flag='new URLSearchParams(location.search).get("adsbStaging")==="1"';
function inject(html,marker,replacement){
  if(html.split(marker).length!==2)throw Error('Review staging health integration: '+marker);
  return html.replace(marker,()=>replacement);
}
const files=git('ls-files','-z').split('\0').filter(path=>
  /^(?:[\w-]+\.(?:m?js|html)|icon-(?:192|512)\.png|manifest\.webmanifest|(?:data|mock)\/[\w-]+\.json|vendor\/leaflet\/(?:images\/[\w-]+\.png|leaflet\.(?:css|js)))$/.test(path));
for(const file of files){
  if(!lstatSync(file).isFile())throw Error('Unexpected asset type');
  let data=readFileSync(file);
  if(file==='index.html'){
    const original=data.toString();
    if(original.split(flag).length!==3)throw Error('Review staging mode gates');
    data=original.replaceAll(flag,'true')
      .replaceAll('v1.2 · ADS-B STAGING','v1.9 STAGING · '+commit.slice(0,7))
      .replaceAll('NORDIC OSINT SITUATIONAL AWARENESS · v1.9 STAGING','v1.9 STAGING')
      .replace('NORDIC OSINT SITUATIONAL AWARENESS · v1.2','v1.9 STAGING · '+commit.slice(0,7))
      .replace('<title>NordicWatch v1.2</title>','<title>NordicWatch v1.9 STAGING</title>')
      .replace('ADS-B STAGING · CACHED 5-MIN SNAPSHOTS · PARTIAL SENSOR COVERAGE','TEST DATA & CACHED ADS-B · PARTIAL COVERAGE');
    data=inject(data,'<button id="morningBrief">','<button id="showDashboard" type="button">Dashboard</button><button id="morningBrief">');
    const archive='<button id="showInsights" type="button">Insights</button><button id="reportArchive" type="button">Archive</button>';
    data=inject(data,'<button id="intelligenceHistory">',archive+'<button id="intelligenceHistory">');
    data=inject(data,'NORDICWATCH DAILY BRIEF · v1.2','NORDICWATCH DAILY BRIEF · v1.9 STAGING');
    const card='<div class="card" id="adsbStagingCard"';
    data=inject(data,card,readFileSync('tools/staging-health.html','utf8')+card);
    const script='<script src="adsb-staging-panel.js"></script>';
    data=inject(data,script,script+'<script src="staging-health.js"></script>');
    data=inject(data,'NordicWatchADSBStagingPanel?.createReader()',
      'NordicWatchADSBStagingPanel?.createReader(window.NWHealth?.tracked)');
    data=inject(data,'</head>',readFileSync('tools/map-layout.html','utf8')+readFileSync('tools/staging-style.html','utf8')+readFileSync('tools/brief-layout.html','utf8')+'</head>');
    data=inject(data,'</body>',readFileSync('tools/map-controls.html','utf8')+
      '<script src="staging-map.js"></script><script src="staging-outlines.js"></script><script src="staging-geographic.js"></script><script src="staging-insights.js"></script><script src="staging-dashboard.js"></script><script src="staging-brief.js"></script></body>');
    if(!data.includes(commit.slice(0,7)))throw Error('Missing build marker');
  }
  if(['index.html','situation-ui.js','infrastructure-watch.js','collector-swarm.js','maritime-core.js'].includes(file)){
    data=addTrace(file,data.toString());
  }
  // Retire cached staging pages containing the withdrawn test report.
  if(file==='sw.js'){
    data=data.toString().replace('const CACHE="nordicwatch-', 'const CACHE="nordicwatch-staging-dashboard1-')
      .replace('APP_SHELL.push(', 'APP_SHELL.push("./staging-dashboard.js","./staging-geographic.js","./staging-outlines.js","./staging-insights.js","./staging-brief.js","./staging-trace.js","./staging-health.js","./staging-map.js",');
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
