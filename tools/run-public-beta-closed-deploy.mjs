// Phase 3F: closed Worker deployment only. No DNS, signup, migrations, secrets provisioning or live feed access.
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {prepare,validate,databaseNames} from './prepare-public-beta-staging.mjs';
import {branch,repository,cliVersion,checkMetadata,checkMigrationFiles} from './run-public-beta-controlled-migration.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export const ticket='NW-PB-WORKERS-CLOSED-20261227';
export const targets=Object.freeze({'identity.wrangler.json':'nordicwatch-identity-staging','private-app.wrangler.json':'nordicwatch-private-app-staging','gateway.wrangler.json':'nordicwatch-public-beta-staging'});
export function requestMode(r,e){
 if(e.GITHUB_REPOSITORY!==repository||e.GITHUB_REF!==branch||e.GITHUB_EVENT_NAME!=='push'||e.GITHUB_RUN_ATTEMPT!=='1')throw Error('Incorrect execution context');
 if(!r||Object.keys(r).sort().join(',')!=='changeTicket,operation'||r.changeTicket!==ticket||!['validate','deploy-closed'].includes(r.operation))throw Error('Invalid closed deployment request');
 return r.operation;
}
export function checkConfig(c,name,m){
 const configKeys=['name','main','account_id','compatibility_date','workers_dev','preview_urls','vars'];
 if(name===targets['identity.wrangler.json'])configKeys.push('d1_databases');
 else if(name===targets['private-app.wrangler.json'])configKeys.push('assets');
 else if(name===targets['gateway.wrangler.json'])configKeys.push('d1_databases','services');
 else throw Error('Invalid Worker');
 if(Object.keys(c).sort().join(',')!==configKeys.sort().join(',')||c.name!==name||c.account_id!==m.accountId||c.workers_dev!==false||c.preview_urls!==false)throw Error('Unexpected config key, account or public exposure');
 for(const [k,v] of Object.entries(c.vars))if(k.endsWith('_ENABLED')&&v!=='0'||k.startsWith('APPROVED_')&&v!=='')throw Error('Nonclosed flag or allowlist');
 if(c.vars.OIDC_CLIENT_SECRET||c.vars.BETA_PRIVATE_ORIGIN_KEY||c.vars.CLOUDFLARE_API_TOKEN)throw Error('Plaintext secret');
 if(name===targets['identity.wrangler.json']&& (c.vars.IDENTITY_ADAPTER_ENABLED!=='0'||c.d1_databases.length!==1||c.d1_databases[0].binding!=='IDENTITY_DB'||c.d1_databases[0].database_name!==databaseNames.identity||c.d1_databases[0].database_id!==m.identityDatabaseId))throw Error('Unexpected identity binding');
 if(name===targets['gateway.wrangler.json']){
  const flags=['BETA_GATEWAY_ENABLED','IDENTITY_ROUTES_ENABLED','PRODUCT_ROUTES_ENABLED','APP_SHELL_ENABLED','BETA_ADMIN_ENABLED','BETA_ACCOUNT_METRICS_ENABLED','BETA_PRODUCT_ANALYTICS_ENABLED','BETA_FEEDBACK_ENABLED','BETA_FEEDBACK_PURGE_ENABLED'];
  if(flags.some(k=>c.vars[k]!=='0')||c.vars.PUBLIC_ORIGIN!=='https://beta-staging.nordicwatch.eu'||c.vars.BETA_DATA_ENVIRONMENT!=='staging'||c.vars.APPROVED_BETA_API_ROUTES!==''||c.vars.APPROVED_APP_ASSETS!==''||c.d1_databases.length!==1||c.d1_databases[0].binding!=='BETA_DB'||c.d1_databases[0].database_name!==databaseNames.beta||c.d1_databases[0].database_id!==m.betaDatabaseId||JSON.stringify(c.services)!==JSON.stringify([{binding:'IDENTITY',service:targets['identity.wrangler.json']},{binding:'PRIVATE_APP',service:targets['private-app.wrangler.json']}]))throw Error('Unexpected gateway binding or flag');
 }
 if(name===targets['private-app.wrangler.json']&&(c.vars.PRIVATE_APP_ENABLED!=='0'||c.assets.directory!=='./app-assets'||c.assets.binding!=='ASSETS'||c.assets.run_worker_first!==true||c.assets.html_handling!=='none'||c.assets.not_found_handling!=='none'))throw Error('Unexpected asset boundary');
}
export function qualificationManifest(){return {accountId:'0'.repeat(32),betaDatabaseId:'00000000-0000-4000-8000-000000000001',identityDatabaseId:'00000000-0000-4000-8000-000000000002',retiredBetaDatabaseId:'00000000-0000-4000-8000-000000000003',retiredIdentityDatabaseId:'00000000-0000-4000-8000-000000000004',databaseGeneration:2,changeTicket:ticket,resourceInventoryVerified:true,migrationReconciled:true,publicOrigin:'https://beta-staging.nordicwatch.eu',oidcIssuer:'https://synthetic-stage.eu.auth0.com/',oidcClientId:'SYNTHETIC_CLIENT_ID'}};
export async function execute({mode,manifest,provider,run,source=root,log=()=>{}}){
 if(!['validate','deploy-closed'].includes(mode))throw Error('Invalid mode');
 validate(manifest);checkMigrationFiles();if(manifest.changeTicket!==ticket||manifest.publicOrigin!=='https://beta-staging.nordicwatch.eu')throw Error('Unapproved stage ticket or origin');
 const parent=mkdtempSync(join(tmpdir(),'nw-worker-closed-'));const out=join(parent,'private');
 try{
  await prepare({input:manifest,out,source});
  for(const [file,name] of Object.entries(targets))checkConfig(JSON.parse(readFileSync(join(out,file))),name,manifest);
  for(const file of Object.keys(targets)){await run(['deploy','--dry-run','--config',join(out,file),'--outdir',join(parent,'dry-'+file)],false);log('Dry-run passed: '+targets[file]);}
  if(mode==='validate')return;
  // Read only; never overwrite existing Workers or deploy on a partial retry.
  const inventory=await provider.inventory();if(!Array.isArray(inventory)||inventory.some(n=>typeof n!=='string')||Object.values(targets).some(n=>inventory.includes(n)))throw Error('Target already exists or inventory invalid; stop');
  checkMetadata(await provider.metadata(manifest.identityDatabaseId),manifest.identityDatabaseId,databaseNames.identity);
  checkMetadata(await provider.metadata(manifest.betaDatabaseId),manifest.betaDatabaseId,databaseNames.beta);
  for(const [file,name] of Object.entries(targets)){
   if((await provider.inventory()).includes(name))throw Error('Target appeared after preflight; stop');
   await run(['deploy','--config',join(out,file)],true);log('Created closed staging Worker: '+name);
  }
  const final=await provider.inventory();if(!Object.values(targets).every(n=>final.includes(n))||!inventory.every(n=>final.includes(n)))throw Error('Post-deploy Worker inventory mismatch');
  log('Closed Worker creation finished. Independent route/binding inspection required; no host, secrets or feature activation. Release HOLD.');
 }finally{rmSync(parent,{recursive:true,force:true});}
}
function cloudflare(m,token){const base='https://api.cloudflare.com/client/v4/accounts/'+m.accountId;async function get(path){const r=await fetch(base+path,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('Cloudflare inventory request failed');const body=await r.json();if(body.success!==true)throw Error('Cloudflare inventory response failed');return body;}
 return {metadata:async id=>(await get('/d1/database/'+id)).result,inventory:async()=>{const r=await get('/workers/scripts');if(!Array.isArray(r.result)||r.result.length===0||r.result_info?.total_count>r.result.length)throw Error('Incomplete Worker inventory');return r.result.map(s=>s.id);}};}
async function main(e=process.env){const mode=requestMode(JSON.parse(readFileSync(join(root,'ops/public-beta-worker-closed.request.json'))),e);const exe=e.NW_WRANGLER_PATH;if(!exe||!resolve(exe).startsWith(resolve(e.RUNNER_TEMP)+'/'))throw Error('Require runner-local Wrangler');const offline={PATH:e.PATH,HOME:e.HOME,CI:'true',WRANGLER_SEND_METRICS:'false'};
 function invoke(args,env){const p=spawnSync(exe,args,{env,encoding:'utf8',timeout:180000,maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe']});if(p.status!==0)throw Error('Wrangler command failed; provider output suppressed');return p.stdout;}
 if(!invoke(['--version'],offline).includes(cliVersion))throw Error('Incorrect Wrangler version');
 const token=mode==='deploy-closed'?e.NW_WORKER_DEPLOY_TOKEN:null;
 const manifest=mode==='validate'?qualificationManifest():JSON.parse(e.NW_WORKER_DEPLOY_MANIFEST||'null');
 if(mode==='deploy-closed'&&(!token||!manifest))throw Error('Protected inputs missing');
 await execute({mode,manifest,provider:token?cloudflare(manifest,token):null,log:console.log,run:async(args,remote)=>invoke(args,remote?{...offline,CLOUDFLARE_API_TOKEN:token,CLOUDFLARE_ACCOUNT_ID:manifest.accountId}:offline)});
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(e=>{console.error('Closed deployment stopped; inspect reviewed stage and provider state before any new authorization.');process.exitCode=1;});
