#!/usr/bin/env node
// Local qualification runner only. Never deploys, calls a provider, changes flags, or grants approval.
import {readFileSync,readdirSync,mkdirSync,writeFileSync,existsSync} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const source=resolve(process.env.NW_BETA_SOURCE_ROOT||root);
const out=process.env.NW_QUALIFICATION_OUTPUT?resolve(process.env.NW_QUALIFICATION_OUTPUT):null;
const betaDir=join(root,'cloudflare/public-beta');
const checks=[];
function check(name,condition,detail){checks.push({name,passed:!!condition,detail});}
const configs=readdirSync(betaDir).filter(x=>/^wrangler.*\.toml\.example$/.test(x)).sort();
check('four reviewed example templates',configs.length===4,configs);
for(const name of configs){
 const content=readFileSync(join(betaDir,name),'utf8'),active=content.split('\n').map(l=>l.trim()).filter(l=>l&&!l.startsWith('#')).join('\n');
 check(name+' private/default off',/^workers_dev\s*=\s*false$/m.test(active)&&/^preview_urls\s*=\s*false$/m.test(active)&&!/^\s*(?:routes?\s*=|\[\[routes?\]\])/.test(active)&&!/^\s*[A-Z][A-Z_]*_ENABLED\s*=\s*"(?!0")[^"]+"/m.test(active), 'Example only, not a deployed configuration');
 check(name+' no plaintext secret assignment',!/^\s*(?:OIDC_CLIENT_SECRET|BETA_PRIVATE_ORIGIN_KEY|CLOUDFLARE_API_TOKEN)\s*=/m.test(active),'Targeted config check, not a full secret scan');
}
const assetConfig=readFileSync(join(betaDir,'wrangler.private-app.staging.toml.example'),'utf8');
check('private static assets worker-first',/^run_worker_first = true$/m.test(assetConfig)&&/^html_handling = "none"$/m.test(assetConfig)&&/^not_found_handling = "none"$/m.test(assetConfig),'Mandatory reviewed template, not runtime proof');
const gateway=readFileSync(join(betaDir,'wrangler.staging.toml.example'),'utf8');
for(const key of ['BETA_GATEWAY_ENABLED','IDENTITY_ROUTES_ENABLED','PRODUCT_ROUTES_ENABLED','APP_SHELL_ENABLED','BETA_ADMIN_ENABLED','BETA_ACCOUNT_METRICS_ENABLED','BETA_PRODUCT_ANALYTICS_ENABLED','BETA_FEEDBACK_ENABLED','BETA_FEEDBACK_PURGE_ENABLED'])check('flag '+key,new RegExp('^'+key+' = "0"$','m').test(gateway),'Must remain disabled in committed example');
check('route allowlists empty',/^APPROVED_BETA_API_ROUTES = ""$/m.test(gateway)&&/^APPROVED_APP_ASSETS = ""$/m.test(gateway),'No automatic product route exposure');
const rtm=readFileSync(join(root,'docs/PUBLIC_BETA_RTM_v0.1.tsv'),'utf8').trim().split('\n').slice(1).map(l=>l.split('\t'));
const required=Object.entries({AUTH:10,TRIAL:13,AN:12,ADMIN:10,FB:7,NFR:16}).flatMap(([group,n])=>Array.from({length:n},(_,i)=>'NW-'+group+'-'+String(i+1).padStart(3,'0')));
check('RTM 68 unique canonical IDs',rtm.length===68&&new Set(rtm.map(r=>r[0])).size===68&&required.every(id=>rtm.some(r=>r[0]===id))&&rtm.every(r=>r.length===6&&['P0','P1'].includes(r[1])&&['LOCAL_PASS','PARTIAL','NOT_IMPLEMENTED'].includes(r[4])), 'Exact URS IDs; priority independently checked against supplied URS in Phase 3B');
const actualConfigs=readdirSync(betaDir).filter(x=>/^wrangler.*\.toml$/.test(x));
const tests= readdirSync(join(root,'tests')).filter(x=>/^public-beta-.*\.test\.mjs$/.test(x)).sort().map(x=>join(root,'tests',x));
const originalTests=readdirSync(join(source,'tests')).filter(x=>/\.test\.(?:mjs|js)$/.test(x)&&!x.startsWith('public-beta-')).sort().map(x=>join(source,'tests',x));
function run(label,files,cwd){
 if(!files.length)return {label,passed:false,reason:'No test files found'};
 const p=spawnSync(process.execPath,['--test','--test-reporter=spec',...files],{cwd,env:{...process.env,NW_BETA_SOURCE_ROOT:source},encoding:'utf8',timeout:180000,maxBuffer:16*1024*1024});
 const log=(p.stdout||'')+'\n'+(p.stderr||'');if(out)writeFileSync(join(out,label+'.log'),log,{flag:'wx'});
 const n=key=>Number(log.match(new RegExp('ℹ '+key+' (\\d+)'))?.[1]||0);
 const total=n('tests'),passed=n('pass'),fail=n('fail'),skipped=n('skipped');
 const localLoad=log.match(/LOCAL_LOAD (\{[^\n]+\})/)?.[1];
 return {label,files:files.length,total,passed,fail,skipped,ok:p.status===0&&total>0&&passed===total&&fail===0&&skipped===0,localLoad:localLoad?JSON.parse(localLoad):null,exitCode:p.status};
}
if(out){if(existsSync(out))throw Error('Choose a new qualification output directory; evidence is not overwritten.');mkdirSync(out,{recursive:true})}
const suites=[run('beta-tests',tests,root),run('original-regressions',originalTests,source)];
const localOk=checks.every(x=>x.passed)&&suites.every(x=>x.ok===true);
const report={schemaVersion:1,generatedAt:new Date().toISOString(),node:process.version,scope:'local synthetic qualification only',localOk,releaseDecision:'NO_GO',approval:'NOT_GRANTED',staging:'NOT_EXECUTED',actualConfigFiles:actualConfigs,checks,suites,rtm:{requirements:rtm.length,p0:rtm.filter(r=>r[1]==='P0').length,p0LocalPass:rtm.filter(r=>r[1]==='P0'&&r[4]==='LOCAL_PASS').length,p0Partial:rtm.filter(r=>r[1]==='P0'&&r[4]==='PARTIAL').length,p0NotImplemented:rtm.filter(r=>r[1]==='P0'&&r[4]==='NOT_IMPLEMENTED').length},releaseBlockers:['Live staging acceptance not executed','Legacy public and alternate origins not remediated','Identity provider and private source integrations not verified','Privacy, rights, retention and source permissions not approved','Live operations, restore, monitoring, load and device review not verified','Explicit owner release approval not granted']};
if(out)writeFileSync(join(out,'qualification.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(report,null,2));if(!localOk||process.argv.includes('--require-release'))process.exitCode=1;
