import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync,backup} from 'node:sqlite';
import {createGateway} from '../cloudflare/public-beta/gateway.mjs';
import {createIdentity} from '../cloudflare/public-beta/identity.mjs';
import {assetTypes} from '../cloudflare/public-beta/private-app/assets.mjs';
const origin='https://qualification.example.test',issuer='https://identity.example.test/',now=Date.parse('2026-12-27T12:00:00Z');
const sqlFile=f=>readFileSync(new URL('../cloudflare/public-beta/'+f,import.meta.url),'utf8');
const migrations=['0001_access.sql','0002_analytics.sql','0003_feedback.sql'];
const adapter=sql=>({withSession(){return {prepare(q){return {first:async()=>sql.prepare(q).get()??null,bind(...v){return {first:async()=>sql.prepare(q).get(...v)??null,all:async()=>({results:sql.prepare(q).all(...v)}),run:async()=>({meta:{changes:Number(sql.prepare(q).run(...v).changes)}})}}}},async batch(stmts){sql.exec('BEGIN');try{const out=[];for(const stmt of stmts)out.push(await stmt.run());sql.exec('COMMIT');return out}catch(e){sql.exec('ROLLBACK');throw e}}}}});
function schema(sql,n=3){sql.exec('PRAGMA foreign_keys=ON');for(const file of migrations.slice(0,n))sql.exec(sqlFile('migrations/'+file))}
function add(sql,id,start=now){sql.prepare("INSERT INTO accounts(id,issuer,subject,email,role,status,verified_at,created_at) VALUES(?,?,?,?,?,?,?,?)").run(id,issuer,id,id+'@example.test','BETA_USER','ACTIVE',start,start)}
function open(sql,cap=100){sql.prepare("UPDATE beta_settings SET signup_open=1,signup_cap=?,version=1,actor_id='owner',reason='qualification'").run(cap)}
function fixture(){
 const sql=new DatabaseSync(':memory:');schema(sql);addOwner(sql);open(sql);add(sql,'active');add(sql,'expired',now-14*86400000);
 let clock=now,upstreamCalls=0;
 const feed={fetch:async()=>{upstreamCalls++;return Response.json({events:[]})}};
 const env={PUBLIC_ORIGIN:origin,BETA_GATEWAY_ENABLED:'1',IDENTITY_ROUTES_ENABLED:'1',IDENTITY_ISSUER:issuer,BETA_DB:adapter(sql),IDENTITY:{fetch:async r=>{const name=r.headers.get('cookie')?.split('=')[1];if(!name)return new Response(null,{status:401});return Response.json({issuer,subject:name==='no-mfa'?'owner':name,email:(name==='no-mfa'?'owner':name)+'@example.test',verified:true,mfa:name==='owner'})}},BETA_ADMIN_ENABLED:'1',APP_SHELL_ENABLED:'1',APPROVED_APP_ASSETS:Object.keys(assetTypes).join(','),PRIVATE_APP:{fetch:async r=>{upstreamCalls++;const path=new URL(r.url).pathname;return new Response('synthetic',{headers:{'content-type':path==='/app/'?'text/html':assetTypes[path]}})}},BETA_PRIVATE_ORIGIN_KEY:'A'.repeat(43),PRODUCT_ROUTES_ENABLED:'1',APPROVED_BETA_API_ROUTES:'/api/events,/api/air,/api/tiles',EVENT_FEED:feed,AIR_FEED:feed,TILE_FEED:{fetch:async()=>{upstreamCalls++;return new Response(new Uint8Array([0]),{headers:{'content-type':'image/png'}})}},BETA_FEEDBACK_ENABLED:'1',BETA_FEEDBACK_MAX_LENGTH:'2000',BETA_DATA_ENVIRONMENT:'staging'};
 const gateway=createGateway({clock:()=>clock});
 const req=(path,who,method='GET',body,headers={})=>gateway.fetch(new Request(origin+path,{method,headers:{...(who?{cookie:'sid='+who}:{}),...(method==='POST'?{origin,'content-type':'application/json'}:{}),...headers},body:body==null?undefined:JSON.stringify(body)}),env);
 return {sql,env,req,clock:t=>clock=t,upstream:()=>upstreamCalls};
}
function addOwner(sql){sql.prepare("INSERT INTO accounts(id,issuer,subject,email,role,status,verified_at,created_at) VALUES(?,?,?,?,?,?,?,?)").run('owner',issuer,'owner','owner@example.test','OWNER_ADMIN','ACTIVE',now,now)}
test('Q-01 gateway authorization matrix: anonymous, expired, wrong role, no MFA, disabled flags and unknown routes',async()=>{
 const f=fixture();try{
 const protectedPaths=['/app/','/app/assets/app-main.js','/api/events','/api/air','/api/tiles/3/2/3.png'];
 for(const path of protectedPaths){assert.equal((await f.req(path,null)).status,401,path);assert.equal((await f.req(path,'expired')).status,403,path);assert.equal((await f.req(path,'no-mfa')).status,403,path)}
 assert.equal(f.upstream(),0);
 for(const path of protectedPaths){const r=await f.req(path,'active');assert.equal(r.status,200,path);assert.match(r.headers.get('cache-control'),/no-store/)}
 for(const path of ['/admin','/admin.js','/beta/admin/overview','/beta/admin/users','/beta/admin/audit','/beta/admin/feedback','/beta/admin/settings']){assert.equal((await f.req(path,'active')).status,403,path);assert.equal((await f.req(path,'no-mfa')).status,403,path);assert.equal((await f.req(path,'owner')).status,200,path)}
 for(const path of ['/index.html','/sw.js','/manifest.webmanifest','/data/events.json','/validation-lab.html','/api/kv-diagnostics','/api/air?target=x','/app/assets/not-approved.js','/api/tiles/3/8/1.png'])assert.notEqual((await f.req(path,'active')).status,200,path);
 assert.equal((await f.req('/beta/admin/settings','owner','POST',{version:1,open:false,cap:100,reason:'x'},{origin:'https://other.example.test'})).status,403);
 f.env.BETA_GATEWAY_ENABLED='0';for(const p of protectedPaths)assert.equal((await f.req(p,'owner')).status,503);
 }finally{f.sql.close()}
});
test('Q-02 isolated migration rehearsal: populated v1 to v3 preserves trial, audit and uniqueness',()=>{
 const sql=new DatabaseSync(':memory:');try{schema(sql,1);addOwner(sql);open(sql);add(sql,'legacy');const old=sql.prepare('SELECT * FROM entitlements WHERE account_id=?').get('legacy');const audit=sql.prepare('SELECT * FROM admin_audit').all();for(const f of migrations.slice(1))sql.exec(sqlFile('migrations/'+f));assert.deepEqual(sql.prepare('SELECT * FROM entitlements WHERE account_id=?').get('legacy'),old);assert.deepEqual(sql.prepare('SELECT * FROM admin_audit').all(),audit);assert.equal(sql.prepare("SELECT account_type FROM accounts WHERE id='legacy'").get().account_type,'EXTERNAL');assert.equal(sql.prepare('SELECT count(*) n FROM lifecycle_events').get().n,2);assert.equal(sql.prepare('PRAGMA integrity_check').get().integrity_check,'ok');assert.equal(sql.prepare('PRAGMA foreign_key_check').all().length,0);assert.throws(()=>add(sql,'legacy'));assert.throws(()=>sql.exec('DELETE FROM admin_audit'));}finally{sql.close()}
});
test('Q-03 backup/restore and safe rollback: restored older grants remain inaccessible with gateway closed',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'nw-qual-')),path=join(directory,'backup.sqlite'),f=fixture();let restored;
 try{await backup(f.sql,path);const changed=await f.req('/beta/admin/entitlement','owner','POST',{accountId:'active',version:0,action:'REVOKE',reason:'Synthetic recovery rehearsal'});assert.equal(changed.status,200);assert.equal((await f.req('/api/events','active')).status,403);
 restored=new DatabaseSync(path);restored.exec('PRAGMA foreign_keys=ON');assert.equal(restored.prepare('PRAGMA integrity_check').get().integrity_check,'ok');assert.equal(restored.prepare('PRAGMA foreign_key_check').all().length,0);assert.equal(restored.prepare("SELECT status FROM entitlements WHERE account_id='active'").get().status,'ACTIVE');f.env.BETA_DB=adapter(restored);f.env.BETA_GATEWAY_ENABLED='0';assert.equal((await f.req('/api/events','active')).status,503);assert.equal((await f.req('/app/','owner')).status,503);
 // Reconcile post-backup access changes before ever reopening; exercise exact owner action on restored data.
 const r=restored.prepare("UPDATE entitlements SET status='REVOKED',version=version+1,actor_id='owner',reason='Reconciled revocation',updated_at=? WHERE account_id='active'").run(now);assert.equal(r.changes,1);f.env.BETA_GATEWAY_ENABLED='1';assert.equal((await f.req('/api/events','active')).status,403);assert.equal(restored.prepare("SELECT count(*) n FROM admin_audit WHERE action='ENTITLEMENT_CHANGE'").get().n,1);
 }finally{restored?.close();f.sql.close();rmSync(directory,{recursive:true,force:true})}
});
test('Q-04 synthetic environment isolation: same identity cookie cannot authenticate against a separate identity database',async()=>{
 const a=new DatabaseSync(':memory:'),b=new DatabaseSync(':memory:');try{for(const sql of [a,b])sql.exec(sqlFile('identity-migrations/0001_identity.sql'));const token='A'.repeat(43),hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)))].map(x=>x.toString(16).padStart(2,'0')).join('');a.prepare('INSERT INTO identity_sessions VALUES(?,?,?,?,?,?)').run(hash,issuer,'owner','owner@example.test',1,now+60000);
 const identity=createIdentity({clock:()=>now});const config={IDENTITY_ADAPTER_ENABLED:'1',PUBLIC_ORIGIN:origin,OIDC_ISSUER:issuer,OIDC_CLIENT_ID:'synthetic',OIDC_CLIENT_SECRET:'synthetic-test-only'};const req=()=>new Request('https://identity.internal/session',{headers:{cookie:'__Host-nw_session='+token}});
 assert.equal((await identity.fetch(req(),{...config,IDENTITY_DB:adapter(a)})).status,200);assert.equal((await identity.fetch(req(),{...config,IDENTITY_DB:adapter(b)})).status,401);
 }finally{a.close();b.close()}
});
test('Q-05 fault injection: identity and entitlement store outage fail closed, feed outage safe, no secrets exposed',async()=>{
 const f=fixture();try{const identity=f.env.IDENTITY,db=f.env.BETA_DB,feed=f.env.EVENT_FEED;
 f.env.IDENTITY={fetch:async()=>{throw Error('private-test-marker')}};let r=await f.req('/api/events','active');assert.equal(r.status,503);assert.doesNotMatch(await r.text(),/private-test-marker/);assert.equal(f.upstream(),0);
 f.env.IDENTITY=identity;f.env.BETA_DB={withSession(){throw Error('private-test-marker')}};r=await f.req('/api/events','active');assert.equal(r.status,503);assert.equal(f.upstream(),0);f.env.BETA_DB=db;
 f.env.EVENT_FEED={fetch:async()=>new Response('private-test-marker',{status:500})};r=await f.req('/api/events','active');assert.equal(r.status,503);assert.doesNotMatch(await r.text(),/private-test-marker/);f.env.EVENT_FEED=feed;assert.equal((await f.req('/api/events','active')).status,200);
 }finally{f.sql.close()}
});
test('Q-06 synthetic local gateway concurrency/load; record observed overhead, not deployed latency',async t=>{
 const f=fixture();try{for(let i=0;i<98;i++)add(f.sql,'fixture-'+i); // 100 beta accounts
 const paths=['/api/events','/api/air','/api/tiles/3/2/3.png','/beta/account'];
 const samples=[],baseline=[];const count=600,parallel=20;
 for(let i=0;i<count;i+=parallel)await Promise.all(Array.from({length:parallel},async(_,j)=>{const start=performance.now();const r=await f.env.EVENT_FEED.fetch();await r.arrayBuffer();baseline.push(performance.now()-start)}));
 const startTime=performance.now();
 for(let i=0;i<count;i+=parallel)await Promise.all(Array.from({length:parallel},async(_,j)=>{const start=performance.now(),index=i+j;const r=await f.req(paths[index%4],'fixture-'+index%98);assert.equal(r.status,200);await r.arrayBuffer();samples.push(performance.now()-start)}));
 const percentile=(xs,p)=>xs.sort((a,b)=>a-b)[Math.ceil(xs.length*p)-1];const p95=percentile(samples,.95),baseP95=percentile(baseline,.95);t.diagnostic('LOCAL_LOAD '+JSON.stringify({accounts:100,requests:count,concurrency:parallel,baselineP95Ms:+baseP95.toFixed(3),gatewayP50Ms:+percentile(samples,.5).toFixed(3),gatewayP95Ms:+p95.toFixed(3),gatewayP99Ms:+percentile(samples,.99).toFixed(3),elapsedMs:+(performance.now()-startTime).toFixed(1),errors:0,scope:'in-process SQLite + synthetic bindings; not Cloudflare'}));assert.ok(Number.isFinite(p95));
 }finally{f.sql.close()}
});

test('RQ-02 active BETA_USER cannot exercise administrative read or write operations independently of admin flag',async()=>{
 const f=fixture();try{
  // Closed registration, distinct existing TEST accounts, no real provider or feed.
  add(f.sql,'second');
  f.sql.exec("UPDATE accounts SET account_type='TEST' WHERE role='BETA_USER'");
  const closed=await f.req('/beta/admin/settings','owner','POST',{version:1,open:false,cap:100,reason:'Close synthetic qualification registration'});
  assert.equal(closed.status,200);
  const account=await f.req('/beta/account','active');
  assert.equal(account.status,200);
  const view=await account.json();
  assert.equal(view.role,'BETA_USER');assert.equal(view.access,'active');assert.equal(view.entitlementStatus,'ACTIVE');
  const second=await (await f.req('/beta/account','second')).json();assert.equal(second.role,'BETA_USER');assert.notEqual(view.context,second.context);
  const snapshot=()=>JSON.stringify({
    accounts:f.sql.prepare('SELECT * FROM accounts ORDER BY id').all(),
    settings:f.sql.prepare('SELECT * FROM beta_settings').all(),
    grants:f.sql.prepare('SELECT * FROM entitlements ORDER BY account_id').all(),
    audit:f.sql.prepare('SELECT * FROM admin_audit ORDER BY id').all()
  });
  const before=snapshot();
  const gets=['/admin','/admin.css','/admin.js','/beta/admin/overview','/beta/admin/users','/beta/admin/audit','/beta/admin/feedback','/beta/admin/settings'];
  const posts=[
    ['/beta/admin/settings',{version:2,open:true,cap:101,reason:'Unauthorized test'}],
    ['/beta/admin/entitlement',{accountId:'second',version:0,action:'REVOKE',reason:'Unauthorized test'}],
    ['/beta/admin/export',{kind:'accounts'}],
    ['/beta/admin/classification',{accountId:'second',type:'EXTERNAL',previous:'TEST',reason:'Unauthorized test'}],
    ['/beta/admin/feedback/triage',{id:'synthetic',status:'CLOSED',version:0}]
  ];
  for(const flag of ['0','1']){
    f.env.BETA_ADMIN_ENABLED=flag;
    for(const who of ['active','second']){
      for(const path of gets){const r=await f.req(path,who);assert.equal(r.status,403,path);assert.deepEqual(await r.json(),{error:'forbidden'},path)}
      for(const [path,body] of posts){const r=await f.req(path,who,'POST',body);assert.equal(r.status,403,path);assert.deepEqual(await r.json(),{error:'forbidden'},path)}
    }
  }
  assert.equal(snapshot(),before);
  f.env.PRODUCT_ROUTES_ENABLED='0';f.env.APP_SHELL_ENABLED='0';
  for(const path of ['/app/','/api/events']){const r=await f.req(path,'active');assert.equal(r.status,403);assert.deepEqual(await r.json(),{error:'feature_unavailable'})}
  assert.equal(f.upstream(),0);
  f.env.PRODUCT_ROUTES_ENABLED='1';assert.equal((await f.req('/api/events','active')).status,200);assert.equal(f.upstream(),1);
 }finally{f.sql.close()}
});

const rq03ProductPaths=['/app/','/app/assets/app-main.js','/api/events','/api/air','/api/tiles/3/2/3.png'];
const rq03AdminPaths=['/admin','/beta/admin/overview','/beta/admin/settings'];
async function lifecycleDenied(f,who,code,status){
 const calls=f.upstream();
 for(const path of [...rq03ProductPaths,...rq03AdminPaths]){
  const r=await f.req(path,who);
  assert.equal(r.status,403,path);assert.deepEqual(await r.json(),{error:code},path);
  assert.match(r.headers.get('cache-control'),/no-store/);
 }
 assert.equal(f.upstream(),calls,'no new product upstream access after denial');
 const account=await f.req('/beta/account',who);
 assert.equal(account.status,200);assert.match(account.headers.get('cache-control'),/no-store/);
 const view=await account.json();
 assert.equal(view.role,'BETA_USER');assert.equal(view.access,code);
 assert.equal(view.entitlementStatus,status);
 return view;
}
const lifecycleChange=(f,who,action,version,extra={},actor='owner')=>f.req('/beta/admin/entitlement',actor,'POST',{accountId:who,action,version,reason:'Synthetic lifecycle qualification',...extra});
const grant=(f,who)=>f.sql.prepare('SELECT * FROM entitlements WHERE account_id=?').get(who);
const changes=(f,who)=>f.sql.prepare("SELECT action,actor_id,previous_value,new_value,reason FROM admin_audit WHERE target_id=? ORDER BY id").all(who);

test('RQ-03A exact trial expiry and explicit audited extension with unchanged identity session',async()=>{
 const f=fixture();try{
  const initial=grant(f,'active'),end=initial.end_at;
  f.clock(end-1);
  for(const path of rq03ProductPaths){const r=await f.req(path,'active');assert.equal(r.status,200,path);assert.match(r.headers.get('cache-control'),/no-store/)}
  f.clock(end);
  const expired=await lifecycleDenied(f,'active','trial_inactive','ACTIVE');
  assert.equal(expired.trialEnd,end);
  f.clock(end+1);
  await lifecycleDenied(f,'active','trial_inactive','ACTIVE');
  const retry=await f.req('/beta/activate','active','POST');
  assert.equal(retry.status,200);assert.equal((await retry.json()).access,'trial_inactive');
  assert.deepEqual(grant(f,'active'),initial);
  assert.equal(changes(f,'active').length,0);
  assert.equal((await lifecycleChange(f,'active','EXTEND',0,{endAt:end+60000},'active')).status,403);
  assert.equal((await lifecycleChange(f,'active','EXTEND',0,{endAt:end+60000},'no-mfa')).status,403);
  assert.equal((await lifecycleChange(f,'active','EXTEND',0,{endAt:end+60000})).status,200);
  assert.equal(grant(f,'active').version,1);assert.equal(grant(f,'active').start_at,initial.start_at);assert.equal(grant(f,'active').end_at,end+60000);
  assert.equal((await f.req('/api/events','active')).status,200);
  const audit=changes(f,'active');assert.equal(audit.length,1);assert.equal(audit[0].actor_id,'owner');assert.equal(JSON.parse(audit[0].new_value).end_at,end+60000);
  f.clock(end+60000);await lifecycleDenied(f,'active','trial_inactive','ACTIVE');
 }finally{f.sql.close()}
});

test('RQ-03B suspension, authorized reinstatement, terminal revocation and no mutation by stale or wrong-role requests',async()=>{
 const f=fixture();try{
  assert.equal((await f.req('/api/events','active')).status,200);
  assert.equal((await lifecycleChange(f,'active','SUSPEND',0)).status,200);
  await lifecycleDenied(f,'active','entitlement_unavailable','SUSPENDED');
  const suspended=grant(f,'active');
  assert.equal((await lifecycleChange(f,'active','REINSTATE',0)).status,409);
  assert.equal((await lifecycleChange(f,'active','EXTEND',1,{endAt:suspended.end_at+60000})).status,409);
  assert.equal((await lifecycleChange(f,'active','REINSTATE',1,{},'active')).status,403);
  assert.deepEqual(grant(f,'active'),suspended);
  assert.equal(changes(f,'active').length,1);
  assert.equal((await lifecycleChange(f,'active','REINSTATE',1)).status,200);
  assert.equal((await f.req('/api/events','active')).status,200);
  assert.equal((await lifecycleChange(f,'active','REVOKE',2)).status,200);
  await lifecycleDenied(f,'active','entitlement_unavailable','REVOKED');
  const revoked=grant(f,'active');
  for(const [action,extra] of [['REINSTATE',{}],['EXTEND',{endAt:revoked.end_at+60000}],['SUSPEND',{}],['REVOKE',{}]]){
   assert.equal((await lifecycleChange(f,'active',action,3,extra)).status,409);
  }
  const retry=await f.req('/beta/activate','active','POST');
  assert.equal(retry.status,200);assert.equal((await retry.json()).access,'entitlement_unavailable');
  assert.deepEqual(grant(f,'active'),revoked);
  const audit=changes(f,'active');
  assert.deepEqual(audit.map(x=>JSON.parse(x.new_value).status),['SUSPENDED','ACTIVE','REVOKED']);
  assert.deepEqual(audit.map(x=>JSON.parse(x.new_value).version),[1,2,3]);
  assert.ok(audit.every(x=>x.action==='ENTITLEMENT_CHANGE'&&x.actor_id==='owner'&&x.reason==='Synthetic lifecycle qualification'));
  assert.throws(()=>f.sql.exec("DELETE FROM admin_audit WHERE target_id='active'"),/audit_immutable/);
  assert.throws(()=>f.sql.exec("UPDATE admin_audit SET reason='tampered' WHERE target_id='active'"),/audit_immutable/);
 }finally{f.sql.close()}
});

test('RQ-03C expired suspended grant cannot reinstate; inactive account status overrides active grant',async()=>{
 const f=fixture();try{
  assert.equal((await lifecycleChange(f,'active','SUSPEND',0)).status,200);
  const suspended=grant(f,'active');
  f.clock(suspended.end_at);
  assert.equal((await lifecycleChange(f,'active','REINSTATE',1)).status,409);
  await lifecycleDenied(f,'active','entitlement_unavailable','SUSPENDED');
  assert.deepEqual(grant(f,'active'),suspended);
  assert.equal(changes(f,'active').length,1);
  f.clock(now);
  add(f.sql,'account-state');
  for(const status of ['SUSPENDED','REVOKED']){
   // Fault fixture only: account-level status is distinct from the entitlement lifecycle API.
   f.sql.prepare("UPDATE accounts SET status=? WHERE id='account-state'").run(status);
   const view=await lifecycleDenied(f,'account-state','account_unavailable','ACTIVE');
   assert.equal(view.status,status);
  }
 }finally{f.sql.close()}
});
