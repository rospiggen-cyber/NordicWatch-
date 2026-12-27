import test from 'node:test';
import assert from 'node:assert/strict';
import {checkRequest,checkMigrationFiles,execute,branch,repository,ticket} from '../tools/run-public-beta-controlled-migration.mjs';
import {expected} from '../tools/verify-public-beta-migrations.mjs';
const m={accountId:'11111111111111111111111111111111',betaDatabaseId:'11111111-1111-4111-8111-111111111111',identityDatabaseId:'22222222-2222-4222-8222-222222222222',retiredBetaDatabaseId:'33333333-3333-4333-8333-333333333333',retiredIdentityDatabaseId:'44444444-4444-4444-8444-444444444444',databaseGeneration:2,changeTicket:ticket,resourceInventoryVerified:true,blankSchemaVerified:true};
const env={GITHUB_REPOSITORY:repository,GITHUB_REF:branch,GITHUB_EVENT_NAME:'push',GITHUB_RUN_ATTEMPT:'1'};
const request={operation:'apply',changeTicket:ticket};
function fixture({wrongSecond=false,nonblankSecond=false,corruptAfter=false,bookmarkMissing=false}={}){
 const calls=[],applied=[];
 const provider={
  async metadata(id){calls.push(['metadata',id]);return {uuid:id,name:id===m.identityDatabaseId?'nordicwatch-identity-staging-v2':wrongSecond?'nordicwatch-beta-staging':'nordicwatch-beta-staging-v2',jurisdiction:'eu'}},
  async bookmark(id){calls.push(['bookmark',id]);return bookmarkMissing?null:'synthetic-bookmark-only'},
  async query(id,sql){
   calls.push(['query',id]);
   const kind=id===m.identityDatabaseId?'identity':'beta',x=expected(kind),q=x.queries,done=applied.includes(id);
   if(sql===q.schema)return done?(corruptAfter?[]:x.schema):nonblankSecond&&kind==='beta'?x.schema:[];
   if(sql===q.ledgerExists)return [{present:Number(done)}];
   if(sql===q.ledger)return x.files.map(name=>({name}));
   if(q.counts.includes(sql)){const names=[...sql.matchAll(/SELECT '([^']+)' AS table_name/g)].map(v=>v[1]);return x.counts.filter(v=>names.includes(v.table_name));}
   if(sql===q.settings)return x.settings;
   throw Error('unexpected query');
  }
 };
 return {calls,applied,provider,migrate:async t=>{calls.push(['apply',t.id]);applied.push(t.id)}};
}
test('hash-pinned reviewed SQL set and exact branch/trigger/request, no retries',()=>{
 checkMigrationFiles();assert.equal(checkRequest(request,env),'apply');
 assert.equal(checkRequest({...request,operation:'validate'},env),'validate');
 for(const bad of [{GITHUB_REF:'refs/heads/main'},{GITHUB_REPOSITORY:'other/repo'},{GITHUB_EVENT_NAME:'pull_request'},{GITHUB_RUN_ATTEMPT:'2'}])assert.throws(()=>checkRequest(request,{...env,...bad}));
 assert.throws(()=>checkRequest({...request,operation:'other'},env));
});
test('both v2 targets preflight before write; verified apply in identity then beta order; retired IDs never queried',async()=>{
 const f=fixture();await execute({manifest:m,request,env,...f});
 assert.deepEqual(f.applied,[m.identityDatabaseId,m.betaDatabaseId]);assert.ok(f.calls.every(([,id])=>[m.identityDatabaseId,m.betaDatabaseId].includes(id)));
 const i=f.calls.findIndex(([op])=>op==='apply');assert.equal(f.calls.slice(0,i).filter(([op])=>op==='bookmark').length,2);
});
test('wrong second resource, pre-existing schema or missing recovery bookmark blocks all writes',async()=>{
 for(const bad of [{wrongSecond:true},{nonblankSecond:true},{bookmarkMissing:true}]){const f=fixture(bad);await assert.rejects(execute({manifest:m,request,env,...f}));assert.deepEqual(f.applied,[]);}
});
test('post-migration inconsistency stops before second database; no automatic recovery',async()=>{
 const f=fixture({corruptAfter:true});await assert.rejects(execute({manifest:m,request,env,...f}));assert.deepEqual(f.applied,[m.identityDatabaseId]);
});
test('validation operation, retired database ID and wrong ticket block migration before provider calls',async()=>{
 for(const [manifest,r] of [[m,{...request,operation:'validate'}],[{...m,betaDatabaseId:m.retiredBetaDatabaseId},request],[{...m,changeTicket:'WRONG'},request]]){
  const f=fixture();await assert.rejects(execute({manifest,request:r,env,...f}));assert.deepEqual(f.calls,[]);
 }
});
