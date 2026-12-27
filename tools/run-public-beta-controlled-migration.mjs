// One-use v2 migration runner. No Worker deployment, restore, deletion or manual ledger writes.
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {expected,verify} from './verify-public-beta-migrations.mjs';
import {migrationConfigs,validateMigration} from './prepare-public-beta-staging.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export const branch='refs/heads/codex/public-beta-phase1-access';
export const repository='rospiggen-cyber/NordicWatch-';
export const ticket='NW-PB-D1-V2-20261227';
export const cliVersion='4.177.0';
const migrationHashes=Object.freeze({
 'migrations/0001_access.sql':'c0cf1d31d27ad30475de6db52a8bd6e2fbd09f0e',
 'migrations/0002_analytics.sql':'5522dd63eae4f2d1aa1c2cd09d37054052f4fe19',
 'migrations/0003_feedback.sql':'9094e0d19d45336aaa440c007b0c469f32ad3b1f',
 'identity-migrations/0001_identity.sql':'62778ae0a1f8917959005af95c85297b0d0a8ab5'
});
export function checkRequest(request,env){
 if(env.GITHUB_REPOSITORY!==repository||env.GITHUB_REF!==branch||env.GITHUB_EVENT_NAME!=='push'||env.GITHUB_RUN_ATTEMPT!=='1')throw Error('Incorrect repository, branch, trigger or retry.');
 if(!request||Object.keys(request).sort().join(',')!=='changeTicket,operation'||request.changeTicket!==ticket||!['validate','apply'].includes(request.operation))throw Error('Unapproved migration request.');
 return request.operation;
}
export function checkMigrationFiles(){
 for(const [p,hash] of Object.entries(migrationHashes)){
  const b=readFileSync(join(root,'cloudflare/public-beta',p));
  const actual=createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
  if(actual!==hash)throw Error('Reviewed migration hash mismatch.');
 }
 if(JSON.stringify(expected('beta').files)!==JSON.stringify(['0001_access.sql','0002_analytics.sql','0003_feedback.sql'])||JSON.stringify(expected('identity').files)!==JSON.stringify(['0001_identity.sql']))throw Error('Unexpected migration inventory.');
}
export function checkMetadata(m,id,name){
 if(!m||m.uuid!==id||m.name!==name||m.jurisdiction!=='eu')throw Error('Provider resource does not match approved v2 EU identity.');
}
async function evidence(query,kind,mode){
 const q=expected(kind).queries;
 const schema=await query(q.schema);
 const ledgerExists=await query(q.ledgerExists);
 if(mode==='blank')return {schema,ledgerExists,ledger:[],counts:[],settings:null};
 if(ledgerExists.length!==1||ledgerExists[0].present!==1)throw Error('Migration ledger not found.');
 const ledger=await query(q.ledger),counts=[];
 for(const text of q.counts)counts.push(...await query(text));
 const settings=q.settings?await query(q.settings):null;
 return {schema,ledgerExists,ledger,counts,settings};
}
export async function execute({manifest,request,env,provider,migrate,log=()=>{}}){
 if(checkRequest(request,env)!=='apply')throw Error('Validation request cannot migrate.');
 checkMigrationFiles();
 if(manifest.changeTicket!==ticket)throw Error('Manifest ticket mismatch.');
 validateMigration(manifest);
 const targets=[
  {kind:'identity',name:'nordicwatch-identity-staging-v2',id:manifest.identityDatabaseId,binding:'IDENTITY_DB',config:'identity.migration.json'},
  {kind:'beta',name:'nordicwatch-beta-staging-v2',id:manifest.betaDatabaseId,binding:'BETA_DB',config:'beta.migration.json'}
 ];
 // Verify both remote resources and blank state before either write.
 for(const t of targets){
  checkMetadata(await provider.metadata(t.id),t.id,t.name);
  const r=verify(t.kind,await evidence(q=>provider.query(t.id,q),t.kind,'blank'),'blank');
  if(!r.passed)throw Error('Nonblank schema: stop before any writes.');
 }
 // Obtain a recoverable provider bookmark for each v2 DB before any change.
 // Only UTC timestamp is emitted, never the bookmark or any resource ID.
 const recoveryAt=new Date().toISOString();
 for(const t of targets){
  const b=await provider.bookmark(t.id,recoveryAt);
  if(typeof b!=='string'||b.length<10)throw Error('Recovery bookmark unavailable.');
 }
 log('Both EU v2 database identities, exact blank schemas, and pre-migration recovery bookmarks verified.');
 log('Recovery timestamp UTC: '+recoveryAt);
 for(const t of targets){
  // Recheck target identity and blank state immediately before its own apply.
  checkMetadata(await provider.metadata(t.id),t.id,t.name);
  if(!verify(t.kind,await evidence(q=>provider.query(t.id,q),t.kind,'blank'),'blank').passed)throw Error('Target drifted after preflight.');
  await migrate(t);
  const r=verify(t.kind,await evidence(q=>provider.query(t.id,q),t.kind,'migrated'),'migrated');
  if(!r.passed)throw Error('Post-migration schema, ledger, or initial state mismatch; HOLD.');
  log(t.kind+': exact schema, ordered migration ledger, and initial closed/empty state verified.');
 }
 log('Both v2 migrations verified. No Worker deployment or production access. Release remains HOLD pending SAT.');
}
function createProvider(account,token){
 const endpoint='https://api.cloudflare.com/client/v4/accounts/'+account+'/d1/database';
 async function api(url,method='GET',body){
  const r=await fetch(endpoint+url,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(30000)});
  if(!r.ok)throw Error('Provider request failed.');
  const x=await r.json();if(x.success!==true)throw Error('Provider response failed.');
  return x.result;
 }
 return {
  metadata:id=>api('/'+id),
  async query(id,sql){const r=await api('/'+id+'/query','POST',{sql});if(!Array.isArray(r)||r.length!==1||r[0].success!==true||!Array.isArray(r[0].results))throw Error('Unexpected SQL result.');return r[0].results;},
  async bookmark(id,timestamp){const b=await api('/'+id+'/time_travel/bookmark?timestamp='+encodeURIComponent(timestamp));return b?.bookmark;}
 };
}
function runCLI(executable,args,env){
 const p=spawnSync(executable,args,{env,encoding:'utf8',timeout:120000,maxBuffer:8*1024*1024,stdio:['ignore','pipe','pipe']});
 if(p.status!==0)throw Error('Wrangler command failed; sensitive raw output suppressed.');
 return p.stdout;
}
export async function main(env=process.env){
 const request=JSON.parse(readFileSync(join(root,'ops/public-beta-d1-migration.request.json'),'utf8'));
 const mode=checkRequest(request,env);checkMigrationFiles();
 if(mode==='validate'){console.log('Reviewed files and migration trigger validated. No credentials or remote writes.');return;}
 const token=env.NW_D1_MIGRATION_TOKEN,manifest=JSON.parse(env.NW_D1_MIGRATION_MANIFEST||'null');
 if(typeof token!=='string'||token.length<20||!manifest)throw Error('Required isolated environment secrets missing.');
 validateMigration(manifest);
 const exe=env.NW_WRANGLER_PATH;
 if(!exe||!resolve(exe).startsWith(resolve(env.RUNNER_TEMP)+ '/'))throw Error('Require the runner-local pinned CLI.');
 // No other inherited Cloudflare auth or config overrides.
 const childEnv={PATH:env.PATH,HOME:env.HOME,CI:'true',CLOUDFLARE_API_TOKEN:token,CLOUDFLARE_ACCOUNT_ID:manifest.accountId,WRANGLER_SEND_METRICS:'false'};
 const version=runCLI(exe,['--version'],{PATH:env.PATH,HOME:env.HOME,CI:'true',WRANGLER_SEND_METRICS:'false'});
 if(!new RegExp('(^|[^0-9])'+cliVersion.replaceAll('.','\\.')+'([^0-9]|$)').test(version))throw Error('Unexpected Wrangler version.');
 const temp=mkdtempSync(join(tmpdir(),'nw-d1-v2-'));
 try{
  const c=migrationConfigs(manifest,temp);
  for(const [name,value] of Object.entries(c))writeFileSync(join(temp,name),JSON.stringify(value),{mode:0o600,flag:'wx'});
  await execute({manifest,request,env,provider:createProvider(manifest.accountId,token),log:console.log,
    migrate:async t=>{runCLI(exe,['d1','migrations','apply',t.binding,'--remote','--config',join(temp,t.config)],childEnv);}
  });
 }finally{rmSync(temp,{recursive:true,force:true});}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 // Never emit raw provider exceptions, stdout/stderr, manifest, IDs or token to public logs.
 main().catch(()=>{console.error('Controlled migration stopped. HOLD; verify restricted provider state before any further attempt.');process.exitCode=1;});
}
