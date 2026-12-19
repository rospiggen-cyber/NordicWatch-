import {createHash} from 'node:crypto';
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
const scripts=new Set();
// A newly tracked script, dataset or test fixture must not become public by accident.
const approved=new Set(readFileSync('tools/staging-assets.txt','utf8').trim().split(/\r?\n/));
const files=git('ls-files','-z').split('\0').filter(path=>
  /^(?:[\w-]+\.(?:m?js|html)|data\/roslagen\.webp|data\/density-(?:01|08|09|10|legend)\.png|icon-(?:192|512)\.png|manifest\.webmanifest|(?:data|mock)\/[\w-]+\.json|vendor\/leaflet\/(?:images\/[\w-]+\.png|leaflet\.(?:css|js)|LICENSE))$/.test(path));
if([...approved].some(file=>!files.includes(file)))throw Error('Missing or invalid staging asset');
for(const file of files){
  if(!approved.has(file))continue;
  if(!lstatSync(file).isFile())throw Error('Unexpected asset type');
  let data=readFileSync(file);
  if(file==='special-mission-analysis.js'){
    // Proximity alone cannot establish support, eligibility or a score bonus.
    const source=data.toString();
    const start=source.indexOf(' if(roles.has("FIGHTER"))');
    const end=source.indexOf(' return {score,level:',start);
    if(start<0||end<0)throw Error('Review staging proximity policy');
    const isolated=inject(source.slice(0,start)+source.slice(end),
      'supported?"Possible supported ISR mission":"Mission geometry and location assessed from live aircraft data"',
      '"Support unknown. Nearby roles alone cannot establish coordination."');
    data=inject(isolated,'||supported)',')');
  }
  if(file==='index.html'){
    const original=data.toString().replace('content="strict-origin-when-cross-origin"','content="strict-origin"');
    if(original.split(flag).length!==3)throw Error('Review staging mode gates');
    data=original.replaceAll(flag,'true')
      .replaceAll('v1.2 · ADS-B STAGING','v5.4 STAGING · '+commit.slice(0,7))
      .replaceAll('NORDIC OSINT SITUATIONAL AWARENESS · v5.4 STAGING','v5.4 STAGING')
      .replace('NORDIC OSINT SITUATIONAL AWARENESS · v1.2','v5.4 STAGING · '+commit.slice(0,7))
      .replace('<title>NordicWatch v1.2</title>','<title>NordicWatch v5.4 STAGING</title>')
      .replace('ADS-B STAGING · CACHED 5-MIN SNAPSHOTS · PARTIAL SENSOR COVERAGE','TEST DATA & CACHED ADS-B · PARTIAL COVERAGE');
    data=inject(data,'<button id="morningBrief">','<button id="showDashboard" type="button">Dashboard</button><button id="morningBrief">');
    const archive='<button id="showInsights" type="button">Insights</button><button id="reportArchive" type="button">Archive</button>';
    data=inject(data,'<button id="intelligenceHistory">',archive+'<button id="intelligenceHistory">');
    data=inject(data,'NORDICWATCH DAILY BRIEF · v1.2','NORDICWATCH DAILY BRIEF · v5.4 STAGING');
    const card='<div class="card" id="adsbStagingCard"';
    data=inject(data,card,readFileSync('tools/command.html','utf8')+readFileSync('tools/briefing.html','utf8')+readFileSync('tools/watch.html','utf8')+readFileSync('tools/changes.html','utf8')+readFileSync('tools/baseline.html','utf8')+readFileSync('tools/staging-health.html','utf8')+readFileSync('tools/staging-sources.html','utf8')+readFileSync('tools/staging-news.html','utf8')+readFileSync('tools/ais-panel.html','utf8')+card);
    const accepted='rawAircraft=aircraft.filter(nordic);airFeedStatus="AVAILABLE";';
    data=inject(data,accepted,accepted+`
     window.NWAirSummary=[j,...aircraft].some(x=>!x||x.demo||x.mock||x.synthetic||x.test||x.traceTest||x.fixture)
       ?null:{at:Date.parse(j.snapshotAt),count:rawAircraft.length,age:j.snapshotAgeSeconds,
         times:rawAircraft.map(a=>NWTrace.positionTime(a))};
     window.NWSessionTrails?.receive(window.NWAirSummary?j:null,rawAircraft);
     document.dispatchEvent(new Event('nw-situation'));`);
    // Separate from the persistent trail engine and its assessment pipeline.
    data=inject(data,'control.disabled=true;control.title="Aircraft trails unavailable in cached staging";','control.disabled=false;');
    data=inject(data,'function renderAircraftTrails(){','function renderAircraftTrails(){if(ADSB_STAGING_MODE)return;');
    data=inject(data,'document.getElementById("adsbStatus").textContent=ADSB_STAGING_MODE', 'window.NWSessionTrails?.filter(ac);document.getElementById("adsbStatus").textContent=ADSB_STAGING_MODE');
    data=inject(data,'rawAircraft=[];airFeedStatus="UNAVAILABLE";G.military.clearLayers();','window.NWAirSummary=null;window.NWSessionTrails?.receive(null,[]);rawAircraft=[];airFeedStatus="UNAVAILABLE";G.military.clearLayers();');
    const scanRender="SC.render(document.getElementById('scanCards'),cards,{onOpen:openScanCard,semantic:STAGING_MAP_UX});";
    data=inject(data,scanRender,scanRender+"window.NWPublicationScan?.(cards);");
    data=inject(data,'<div id="scanCards" class="scan-grid">',readFileSync('tools/staging-scan.html','utf8')+'<div id="scanCards" class="scan-grid">');
    data=inject(data,'<div id="news"></div>','<button id="bulletinLegacy" type="button">View dated official publications ↗</button><div id="news"></div>');
    data=inject(data,'<h2>Nordic–Baltic news</h2>','<h2>Stored regional reporting</h2>');
    data=inject(data,'Loading current news…</div></div><span class="live">●</span>','Remote feeds paused</div></div>');
    // Keep local archive routing without attempting the blocked production or GDELT queries.
    const newsStart=data.indexOf('async function loadNews(){');
    const newsEnd=data.indexOf(',successful=results.filter(',newsStart);
    if(newsStart<0||newsEnd<newsStart)throw Error('Review staging news adapter');
    data=data.slice(0,newsStart)+`async function loadNews(){
 const status=document.getElementById('newsStatus');
 const results=[]`+data.slice(newsEnd);
    data=inject(data,"const c=selection.counters;document.getElementById('newsDebug')","status.textContent='GDELT and event feed paused · stored reports only';const c=selection.counters;document.getElementById('newsDebug')");
    const script='<script src="adsb-staging-panel.js"></script>';
    data=inject(data,'L.tileLayer("https://tile.openstreetmap.org/', 'if(window.NWLicense?.permits("osm","tiles"))L.tileLayer("https://tile.openstreetmap.org/');
    data=inject(data,script,'<script src="staging-sources.js"></script>'+script+'<script src="staging-health.js"></script>');
    data=inject(data,'NordicWatchADSBStagingPanel?.createReader()',
      'NordicWatchADSBStagingPanel?.createReader((...args)=>{if(!window.NWLicense?.permits("adsb","cache")||!window.NWHealth)throw Error("Staging access paused");return window.NWHealth.tracked(...args);})');
    data=inject(data,'</head>',readFileSync('tools/map-layout.html','utf8')+readFileSync('tools/staging-style.html','utf8')+readFileSync('tools/brief-layout.html','utf8')+'</head>');
    data=inject(data,'</body>',readFileSync('tools/map-controls.html','utf8')+readFileSync('tools/review.html','utf8')+
      '<script src="staging-trails.js"></script><script src="staging-map.js"></script><script src="staging-outlines.js"></script><script src="staging-geographic.js"></script><script src="staging-insights.js"></script><script src="staging-dashboard.js"></script><script src="staging-brief.js"></script><script src="staging-watch.js"></script><script src="staging-baseline.js"></script><script src="staging-ais.js"></script><script src="staging-news.js"></script><script src="staging-command.js"></script><script src="staging-changes.js"></script><script src="staging-briefing.js"></script><script src="staging-review.js"></script></body>');
    if(!data.includes(commit.slice(0,7)))throw Error('Missing build marker');
  }
  if(['index.html','situation-ui.js','infrastructure-watch.js','collector-swarm.js','maritime-core.js'].includes(file)){
    data=addTrace(file,data.toString());
  }
  // Closed beta requires an online authorization check on every app request.
  if(file==='sw.js')data=readFileSync('tools/staging-retire.js');
  if(file==='index.html'){
    const registration='if("serviceWorker" in navigator){try{swReg=await navigator.serviceWorker.register("sw.js",{updateViaCache:"none"}) }catch(e){console.warn("SW",e)}}';
    data=inject(data,registration,'');
  }
  if(file==='strategic-review.html'){
    // Keep the staging page independent of the production event worker.
    const head=data.toString().split('<section class="panel"');
    if(head.length<2||head[0].includes('<script'))throw Error('Review strategic staging template');
    data=head[0].replace('EXPERIMENTAL','v5.4 STAGING')
      .replace('Official publications → traceable signals → analytical review','Dated publication index · manual review')
      +readFileSync('tools/strategic-staging.html','utf8');
  }
  if(file==='index.html' && ['fixture','reviewed'].includes(process.env.NW_DIDM)){
    const live=process.env.NW_DIDM==='reviewed';
    const report=live?(await import('../didm/service.mjs')).seed():(await import('../didm/fixture.mjs')).preview();
    const btn=id=>'<button type="button" aria-haspopup="dialog" id="didm'+id+'">Defence Industrial Disruption'+(live?'':' · Demo')+'</button>';
    for(const [marker,id] of [['<button id="showInsights"','Open'],['<button id="deltaBaseline"','Delta']]){
      data=inject(data,marker,btn(id)+marker);
    }
    let demo=readFileSync('didm/view.html','utf8');
    if(live)demo=demo.replace('SYNTHETIC DEMO · OFFLINE','SOURCE MONITOR · PARTIAL COVERAGE')
      .replace(/Fictional examples only.*?Distinct approved/,'Screening partial public sources. Distinct approved')
      .replace('<!--context-->',readFileSync('didm/context.html','utf8'));
    const safe=JSON.stringify(report).replaceAll('<','\\u003c');
    data=inject(data,'</body>',inject(demo,'__DIDM_DATA__',safe)+'</body>');
  }
  if(process.env.NW_DIDM==='reviewed' && /\.(?:html|js)$/.test(file))data=data.toString().replaceAll('v5.4 STAGING','v5.6 STAGING').replaceAll('v5.4 · STAGING','v5.6 · STAGING');
  if(file.endsWith('.html')){
    data=data.toString().replace(/<\/body>/i,()=>'<script>'+readFileSync('tools/beta-session.js','utf8')+'</script></body>');
    // Match the exact inline blocks after all staging transformations.
    for(const [,body] of data.toString().matchAll(/<script>([\s\S]*?)<\/script>/gi)){
      const digest=createHash('sha256').update(body.replace(/\r\n?/g,'\n')).digest('base64');
      scripts.add("'sha256-"+digest+"'");
    }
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
  Referrer-Policy: strict-origin
  Permissions-Policy: camera=(), microphone=()
  X-Robots-Tag: noindex, nofollow
  X-Content-Type-Options: nosniff
  Content-Security-Policy: default-src 'self'; connect-src 'self' https://nordicwatch-adsb-cache-staging.rospiggen.workers.dev https://nordicwatch-ais-staging.rospiggen.workers.dev/ais https://nordicwatch-evidence-staging.rospiggen.workers.dev/publications; img-src 'self' data: blob: https://tile.openstreetmap.org; script-src 'self' ${[...scripts].join(' ')}; script-src-attr 'none'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'none'
`);
