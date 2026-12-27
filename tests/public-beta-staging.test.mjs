import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {validate,configs,prepare} from '../tools/prepare-public-beta-staging.mjs';
import {checkClosed,probes} from '../tools/check-public-beta-staging-closed.mjs';
const m={accountId:'11111111111111111111111111111111',betaDatabaseId:'11111111-1111-4111-8111-111111111111',identityDatabaseId:'22222222-2222-4222-8222-222222222222',publicOrigin:'https://beta-staging.nordicwatch.eu',oidcIssuer:'https://synthetic-stage.eu.auth0.com/',oidcClientId:'SYNTHETIC_CLIENT_ONLY',changeTicket:'TEST-ONLY',migrationReconciled:true,resourceInventoryVerified:true};
test('S3D-01: input rejects production/legacy origins, unverified ledger, duplicate DB, unknown credential fields',()=>{
 for(const bad of [{publicOrigin:'https://nordicwatch.eu'},{publicOrigin:'https://nordicwatch-staging-51.example.workers.dev'},{publicOrigin:'https://beta-staging.nordicwatch.eu/evil'},{publicOrigin:'https://beta-staging.nordicwatch.eu.evil.com'},{migrationReconciled:false},{resourceInventoryVerified:false},{identityDatabaseId:m.betaDatabaseId},{oidcIssuer:'https://unapproved.example/'},{OIDC_CLIENT_SECRET:'never-accepted'}])assert.throws(()=>validate({...m,...bad}));
 assert.equal(validate(m),m);
});
test('S3D-02: exact private worker names, distinct bindings, flags off, no routes/secrets/collectors',()=>{
 const c=configs(m,'/tmp/test-nw');
 assert.deepEqual(Object.values(c).map(x=>x.name),['nordicwatch-identity-staging','nordicwatch-private-app-staging','nordicwatch-public-beta-staging']);
 for(const v of Object.values(c)){
  assert.equal(v.workers_dev,false);assert.equal(v.preview_urls,false);assert.equal(v.routes,undefined);assert.equal(v.route,undefined);assert.equal(v.triggers,undefined);assert.equal(v.kv_namespaces,undefined);
  assert.ok(Object.entries(v.vars).filter(([k])=>k.endsWith('_ENABLED')).every(([,v])=>v==='0'));
  assert.ok(!JSON.stringify(v).match(/OIDC_CLIENT_SECRET|BETA_PRIVATE_ORIGIN_KEY|CLOUDFLARE_API_TOKEN/));
 }
 assert.equal(c['gateway.wrangler.json'].vars.BETA_DATA_ENVIRONMENT,'staging');
 assert.equal(c['gateway.wrangler.json'].vars.APPROVED_BETA_API_ROUTES,'');
 assert.equal(c['gateway.wrangler.json'].vars.APPROVED_APP_ASSETS,'');
 assert.equal(c['private-app.wrangler.json'].assets.run_worker_first,true);
 assert.equal(c['identity.wrangler.json'].d1_databases[0].database_id,m.identityDatabaseId);
 assert.equal(c['gateway.wrangler.json'].d1_databases[0].database_id,m.betaDatabaseId);
 assert.deepEqual(c['gateway.wrangler.json'].services.map(s=>s.service),['nordicwatch-identity-staging','nordicwatch-private-app-staging']);
});
test('S3D-03: pinned build and offline config package; no overwrite; no output inside source',async()=>{
 const p=await mkdtemp(join(tmpdir(),'nw-stage-test-'));
 try{
  const out=join(p,'new-private-config'),source=process.env.NW_BETA_SOURCE_ROOT||resolve('.');
  const x=await prepare({input:m,out,source});
  assert.equal(x.assets,42);assert.equal(x.scope,'OFFLINE_ONLY');assert.equal(x.releaseDecision,'NO_GO');
  assert.equal((await stat(out)).mode&0o777,0o700);
  assert.equal(JSON.parse(await readFile(join(out,'gateway.wrangler.json'),'utf8')).vars.BETA_GATEWAY_ENABLED,'0');
  await assert.rejects(prepare({input:m,out,source}),/already exists/);
  await assert.rejects(prepare({input:m,out:join(source,'do-not-create'),source}),/outside/);
 }finally{await rm(p,{recursive:true,force:true})}
});
test('S3D-04: closed smoke checks exact routes, method and no redirect or cookie; pass on synthetic expected responses',async()=>{
 let count=0; const http=async(url,o)=>{const path=new URL(url).pathname,status=probes.find(p=>p[0]===path)[1];assert.equal(o.method,'GET');assert.equal(o.redirect,'manual');assert.equal(o.headers.cookie,undefined);count++;return new Response(status===503?JSON.stringify({error:'beta_unavailable'}):'synthetic',{status,headers:{'cache-control':'private, no-store'}})};
 const r=await checkClosed(m.publicOrigin,{http});assert.equal(r.passed,true);assert.equal(count,probes.length);
 await assert.rejects(checkClosed('https://nordicwatch.eu',{http}),/Only approved/);assert.equal(count,probes.length);
});
test('S3D-05: leak, misleading 503, cache, redirect, cookies and network faults fail closed',async()=>{
 for(const f of [()=>new Response('protected',{status:200}),()=>new Response('unrelated',{status:503,headers:{'cache-control':'no-store'}}),()=>new Response(JSON.stringify({error:'beta_unavailable'}),{status:503}),()=>new Response(null,{status:302,headers:{location:'https://example.com'}}),()=>new Response('x',{status:200,headers:{'cache-control':'no-store','set-cookie':'bad=test'}}),()=>{throw Error('offline')}]){const r=await checkClosed(m.publicOrigin,{http:f});assert.equal(r.passed,false);}
});
