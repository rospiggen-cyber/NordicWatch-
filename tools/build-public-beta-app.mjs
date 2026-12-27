// Build a staging-only derivative of the reviewed existing NordicWatch map. Never deploy this folder via public Pages.
import {readFile,mkdir,writeFile,stat} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {ASSETS,assetTypes} from '../cloudflare/public-beta/private-app/assets.mjs';
const here=dirname(fileURLToPath(import.meta.url));const defaultRoot=resolve(here,'..');
const manifest=JSON.parse(await readFile(join(defaultRoot,'cloudflare/public-beta/private-app/source-manifest.json'),'utf8'));
const once=(text,pattern,replacement,label)=>{const count=typeof pattern==='string'?text.split(pattern).length-1:[...text.matchAll(new RegExp(pattern.source,pattern.flags.includes('g')?pattern.flags:pattern.flags+'g'))].length;if(count!==1)throw Error(`migration anchor ${label}: expected 1, found ${count}`);return text.replace(pattern,()=>replacement)};
function line(text,pattern,replacement,label){return once(text,pattern,replacement,label)}
export async function build({source=defaultRoot,out=join(defaultRoot,'dist/public-beta-app')}={}){
  const original=new Map();for(const [path,expected] of Object.entries(manifest)){const data=await readFile(join(source,path));const actual=createHash('sha256').update(data).digest('hex');if(actual!==expected)throw Error(`Source changed: ${path}; re-review and pin before build`);original.set(path,data)}
  const assets=new Map();let html=original.get('index.html').toString('utf8');let main;
  html=once(html,/<script>\r?\n[\s\S]*?<\/script>/, '<script defer src="/app/assets/app-main.js"></script>','main script');
  main=original.get('index.html').toString().match(/<script>\r?\n([\s\S]*?)<\/script>/)[1];
  // Preserve the original script order. Private runtime owns storage; Teach/labs are omitted.
  html=html.replace(/<script src="([^"]+)"><\/script>/g,(_,src)=>src.startsWith('teach-')||src==='storage-safe.js'?'':`<script defer src="/app/assets/${src.split('?')[0]}"></script>`);
  html=once(html,'<script defer src="/app/assets/mobile-intel.js"></script>','<script defer src="/app/assets/beta-runtime.js"></script>\n<script defer src="/app/assets/mobile-intel.js"></script>','runtime order');
  const styles=[...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(x=>x[1]);if(styles.length!==2)throw Error('unexpected style blocks');html=html.replace(/<style>[\s\S]*?<\/style>/g,'');
  html=once(html,'<link rel="stylesheet" href="vendor/leaflet/leaflet.css">','<link rel="stylesheet" href="/app/assets/vendor/leaflet/leaflet.css"><link rel="stylesheet" href="/app/assets/app-style.css">','styles');
  html=once(html,'<link rel="manifest" href="manifest.webmanifest">','','PWA manifest');
  html=html.replaceAll('href="icon-192.png"','href="/app/assets/icon-192.png"').replaceAll('src="icon-192.png"','src="/app/assets/icon-192.png"');
  html=html.replace(/<a href="\.\/(?:earth-observation|cascade-lab|strategic-review|validation-lab)\.html"[^>]*>[^<]*<\/a>/g,'');
  html=once(html,/<div class="drawer" id="teachDrawer"[\s\S]*?(?=<script[^>]+src=)/,'','Teach drawer');
  html=html.replace(/<button id="teachOpen"[^>]*>[^<]*<\/button>/,'');
  html=once(html,'<html lang="en">','<html lang="en" data-nw-locked>','initial lock');
  html=once(html,'</header>','</header><div class="beta-access"><span>PRIVATE BETA · Session-only history · Approved feeds only</span><a href="/beta/welcome">Account</a><form id="betaLogout" action="/auth/logout" method="post"><button type="submit">Sign out</button></form></div>','account controls');
  for(const id of ['importMaritimeBtn','mockMaritimeBtn','importSituation','maritimeFile','situationFile','alertsBtn','eventStartAlerts'])html=once(html,`id="${id}"`,`id="${id}" disabled hidden`,`disable ${id}`);
  // All browser data requests stay same-origin. Remove direct fallback code, not just hide UI.
  main=once(main,/L\.tileLayer\("https:\/\/tile\.openstreetmap\.org\/\{z\}\/\{x\}\/\{y\}\.png"[^\n]*\n/,'const betaTiles=L.tileLayer("/api/tiles/{z}/{x}/{y}.png",{maxZoom:10,attribution:"&copy; OpenStreetMap contributors (if approved)"}).addTo(map);\n betaTiles.on("tileerror",()=>{const el=document.getElementById("betaBasemap");if(el)el.textContent="Basemap unavailable or not approved"});\n','tiles');
  html=once(html,'<label><input type="checkbox" data-l="uav" checked> UAV incidents ◇</label>','<label><input type="checkbox" data-l="uav" disabled> UAV fixture feed withheld</label>','UAV availability');
  html=once(html,'<div class="beta-access">','<div class="beta-access"><span id="betaBasemap">Basemap: approved provider only</span>','basemap status');
  main=line(main,/^\s*const backgroundWorkerBase=.*$/m,'const backgroundWorkerBase=()=>"";','background origin');
  main=once(main,/async function syncBackgroundPush\(on\)\{[\s\S]*?\n\}/,'async function syncBackgroundPush(){return false}','push off');
  main=line(main,/^function openTrailDb\(\).*$/m,'function openTrailDb(){return Promise.reject(Error("Persistent trail storage disabled in beta"))}','no IndexedDB');
  main=once(main,/async function initAlerts\(\)\{[\s\S]*?\ninitAlerts\(\);/,'async function initAlerts(){alertState.textContent="Not available in beta";alertsBtn.disabled=true}\ninitAlerts();','notifications off');
  main=line(main,/^\s*const eventWorkerBase=.*$/m,'const eventWorkerBase=()=>"/api";','events origin');
  main=line(main,/^\s*const infrastructureWorkerBase=.*$/m,'const infrastructureWorkerBase=()=>"/api";','infra origin');
  main=line(main,/^async function initExternalReports\(\).*$/m,'async function initExternalReports(){/* External report fixtures are not beta data. */}','external fixture');
  main=line(main,/^\s*try\{seed=\(await fetchJSON\("mock\/events\.json".*$/m,' // No bundled seed data in beta.','event fixture');
  main=once(main,'event feed unavailable; using validated seed','event feed unavailable; no fallback','event warning');
  main=once(main,'`${activeEvents.length} active${degraded?" · seed fallback":" · official feed"}`','degraded?"Feed unavailable · coverage unknown":`${activeEvents.length} active · official feed`','event coverage');
  main=line(main,/^async function initUAVIncidents\(\).*$/m,'async function initUAVIncidents(){/* No unapproved UAV fixtures. */ await checkEventFollowups()}','UAV fixture');
  main=once(main,/async function importMaritimeFile\(file\)\{[\s\S]*?\nfunction initMaritimeSignals\(\)\{/,'function initMaritimeSignals(){','maritime import and mock');
  main=line(main,/^\s*document\.getElementById\("importMaritimeBtn"\)\.onclick=.*$/m,'','maritime import click');
  main=line(main,/^\s*document\.getElementById\("maritimeFile"\)\.onchange=.*$/m,'','maritime import file');
  main=line(main,/^\s*document\.getElementById\("mockMaritimeBtn"\)\.onclick=.*$/m,'','maritime mock click');
  main=once(main,/ const status=document\.getElementById\('newsStatus'\),endpoint=new URL\('https:\/\/api\.gdeltproject\.org\/api\/v2\/doc\/doc'\);[\s\S]*?const results=\[\.\.\.gdeltResults,await workerRequest\],/,' const status=document.getElementById("newsStatus");status.textContent="Evaluating approved feed…";\n const results=await Promise.allSettled([fetchJSON("/api/news",12000)]),','news only');
  main=line(main,/^\s*let verified=\[\];try\{const capture=await fetchJSON\("data\/verified-posture-reports\.json".*$/m,' let verified=[]; // Unapproved static snapshots withheld.','news snapshots');
  main=once(main,/\s*\/\/ Optional future proxy: set localStorage[^\n]*\n\s*const proxy="[^"]+";\n\s*const urls=\[[^\n]+/,'\n const urls=["/api/air"];','ADS-B gateway');
  main=line(main,/^\s*const eventStartAlerts=document\.getElementById\("eventStartAlerts"\).*$/m,' // Event notifications unavailable in beta.','event notifications');
  main=main.replaceAll('using localStorage','using session memory').replaceAll('localStorage','session memory');
  // Revise individual modules only in generated artifact; original repository files remain unchanged.
  for(const path of ASSETS){if(['app-main.js','app-style.css','beta-runtime.js'].includes(path))continue;let bytes=original.get(path);if(!bytes)throw Error(`unreviewed asset ${path}`);let src=bytes.toString('utf8');
    if(path==='storage-safe.js')src='/* Storage implemented by beta-runtime.js; no persistent storage. */';
    else if(path==='fintraffic-ais.js')src=once(src,'https://nordicwatch-maritime.rospiggen.workers.dev/fintraffic/ais','/api/fintraffic/ais','AIS endpoint');
    else if(path==='event-state-ui.js')src=line(src,/^\s*try\{const evidence=await fetchJSON\('data\/verified-event-followups\.json'.*$/m,' // No static follow-up snapshots in beta.','follow-up snapshot');
    else if(path==='germany-ui.js'){src=line(src,/^\s*const endpoint=new URL\('https:\/\/api\.gdeltproject\.org.*$/m,'','Germany direct URL');src=line(src,/^\s*endpoint\.search=new URLSearchParams.*$/m,'','Germany direct query');src=once(src,"fetchJSON(endpoint.href,20000),fetchJSON(eventWorkerBase()+'/germany-infrastructure',12000)","fetchJSON('/api/germany-infrastructure',12000)",'Germany gateway')}
    else if(path==='infrastructure-watch.js'){src=once(src,/  function endpoint\(\)\{[\s\S]*?\n  \}/,'  function endpoint(){throw Error("Direct fallback disabled")}','infra URL');src=once(src,/        if\(Date\.now\(\)-lastDirectFallback>=15\*60\*1000\)\{[\s\S]*?\n        \}/,'        // Direct browser fallback disabled in protected beta.','infra fallback')}
    else if(path==='news-source-health.js')src=once(src,"['GDELT · Nordic/Baltic','GDELT · Black Sea','GDELT · Swedish naval','Cloudflare event feed']","['Approved NordicWatch event feed']",'news source label');
    else if(path==='situation-ui.js'){src=line(src,/^\s*document\.getElementById\('importSituation'\)\.onclick=.*$/m,'','situation import click');src=line(src,/^\s*document\.getElementById\('situationFile'\)\.onchange=.*$/m,'','situation import file')}
    if(path.endsWith('.js')&&path!=='vendor/leaflet/leaflet.js')bytes=Buffer.from(src);assets.set(path,bytes)
  }
  assets.set('app-main.js',Buffer.from(main));assets.set('app-style.css',Buffer.from(styles.join('\n')+'\n[data-nw-locked] body{visibility:hidden}.beta-access{display:flex;flex-wrap:wrap;gap:12px;align-items:center;padding:5px 12px;color:#8ab9cc;background:#0d2433;font-size:12px}.beta-access form{margin:0}.beta-access a{color:#8bd5f0}#teachOpen,#importMaritimeBtn,#mockMaritimeBtn,#importSituation,#maritimeFile,#situationFile,#alertsBtn,#eventStartAlerts{display:none!important}\n'));
  assets.set('beta-runtime.js',await readFile(join(defaultRoot,'cloudflare/public-beta/private-app/beta-runtime.js')));
  // No direct source URLs, inline JS, PWA registration, persistent API calls, or sample data in output.
  for(const [path,content] of assets)if(path.endsWith('.js')&&path!=='vendor/leaflet/leaflet.js'&&/workers\.dev|api\.adsb\.lol|api\.gdeltproject\.org|navigator\.serviceWorker\.register|indexedDB\.open|\blocalStorage\.|(?:mock|data)\/[\w-]+\.json/.test(content.toString()))throw Error(`blocked browser surface: ${path}`);
  if(/<script(?:\s[^>]*)?>\s*[^<\s]/.test(html)||/<link[^>]*rel="manifest"|\son\w+=/i.test(html))throw Error('unsafe HTML');
  if(assets.size!==ASSETS.length)throw Error('asset inventory mismatch');
  try{await stat(out);throw Error('Output already exists; choose an empty new build directory')}catch(e){if(e.code!=='ENOENT')throw e}
  await mkdir(join(out,'app/assets'),{recursive:true});await writeFile(join(out,'app/index.html'),html);
  for(const [path,content] of assets){const target=join(out,'app/assets',path);await mkdir(dirname(target),{recursive:true});await writeFile(target,content)}
  await writeFile(join(out,'asset-manifest.json'),JSON.stringify({paths:Object.keys(assetTypes),approvedAssetsValue:Object.keys(assetTypes).join(',')},null,2));
  return {out,assets:assets.size};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){const [source,out]=process.argv.slice(2);console.log(await build({...(source?{source:resolve(source)}:{}),...(out?{out:resolve(out)}:{})}))}
