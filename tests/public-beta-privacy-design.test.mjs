// PDQ-02 non-deployable design contract. No network, bindings, real data or production imports.
// The helpers below express proposed invariants, not an implementation of the privacy service.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';

const scopes=['beta','identity','provider','audit','exports','recipients','backups'];
const ok=new Set(['VERIFIED_REMOVED','APPROVED_EXCEPTION']);
const subject={environment:'synthetic',issuer:'https://id.example.test/',sub:'fixture-a',accountId:'a',role:'BETA_USER'};
const operator={id:'reviewer',role:'OWNER_ADMIN',freshMfa:true,environment:'synthetic'};
const match=(a,b)=>a.environment===b.environment&&a.issuer===b.issuer&&a.sub===b.sub&&a.accountId===b.accountId;
function approve(c,actor,target,version){
  if(c.state!=='VERIFIED'||c.version!==version||actor.role!=='OWNER_ADMIN'||actor.freshMfa!==true||
     actor.environment!==c.target.environment||!match(c.target,target)||target.role!=='BETA_USER'||!c.identityVerified)return false;
  c.state='APPROVED';c.version++;return true;
}
function makeCase(){return {target:{...subject},state:'VERIFIED',version:1,identityVerified:true,fenced:false,steps:{}}}
function fence(c,durableIntent,localBarrier){
  if(c.state!=='APPROVED'||!durableIntent||!localBarrier)return false;
  c.fenced=true;c.state='FENCED';return true;
}
function receipt(c,scope,status,evidence){
  if(!c.fenced||!scopes.includes(scope)||!ok.has(status)||!evidence?.verified||!match(c.target,evidence.target))return false;
  if(status==='APPROVED_EXCEPTION'&&(!evidence.exceptionApproved||!Number.isSafeInteger(evidence.reviewAt)||evidence.reviewAt<=0||!evidence.restricted))return false;
  c.steps[scope]=status;return true;
}
function complete(c){
  if(!c.fenced||!scopes.every(s=>ok.has(c.steps[s])))return false;
  c.state=Object.values(c.steps).includes('APPROVED_EXCEPTION')?'COMPLETE_WITH_RESTRICTIONS':'COMPLETE';return true;
}
function permitted({ready=true,fence=false,storeAvailable=true,generation,sessionGeneration,account=true}) {
  return ready&&storeAvailable&&!fence&&account&&Number.isSafeInteger(generation)&&generation===sessionGeneration;
}
function eligible(row,{environment,cutoff,policyApproved,held}){
  return policyApproved===true&&row.environment===environment&&Number.isSafeInteger(row.at)&&Number.isSafeInteger(cutoff)&&row.at<cutoff&&!held.has(row.key);
}
function restoreReady({closed,ledgerAvailable,authorizedHead,replayedHead,verified,noOldSessions,allStores,releaseApproved}){
  return closed===true&&ledgerAvailable===true&&Number.isSafeInteger(authorizedHead)&&authorizedHead>=0&&replayedHead===authorizedHead&&
    verified===true&&noOldSessions===true&&allStores===true&&releaseApproved===true;
}

test('PDQ-D01 actual pinned schema: all declared subject-dependent FK edges mapped, identity store separate',t=>{
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  for(const name of ['0001_access.sql','0002_analytics.sql','0003_feedback.sql'])
    db.exec(readFileSync(new URL('../cloudflare/public-beta/migrations/'+name,import.meta.url),'utf8'));
  const tables=db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(r=>r.name);
  assert.deepEqual(tables,['account_denials','account_login_events','accounts','admin_audit','analytics_events','analytics_health','analytics_preferences','analytics_sessions','beta_feedback','beta_settings','beta_surveys','entitlements','lifecycle_events']);
  const edges=tables.flatMap(table=>db.prepare('SELECT "from" AS src,"table" AS dst,"to" AS col FROM pragma_foreign_key_list(?)').all(table).map(f=>table+'.'+f.src+'->'+f.dst+'.'+f.col)).sort();
  assert.deepEqual(edges,[
    'account_denials.account_id->accounts.id','account_login_events.account_id->accounts.id','admin_audit.actor_id->accounts.id',
    'analytics_events.subject_id->analytics_preferences.subject_id','analytics_preferences.account_id->accounts.id',
    'analytics_sessions.subject_id->analytics_preferences.subject_id','beta_feedback.account_id->accounts.id',
    'beta_feedback.actor_id->accounts.id','beta_surveys.account_id->accounts.id','entitlements.account_id->accounts.id',
    'entitlements.actor_id->accounts.id','lifecycle_events.account_id->accounts.id'
  ].sort());
  // Non-FK references require separate semantic mapping; target_id can name a feedback item.
  assert.ok(db.prepare("SELECT 1 FROM pragma_table_info('admin_audit') WHERE name='target_id'").get());
  assert.ok(db.prepare("SELECT 1 FROM pragma_table_info('beta_settings') WHERE name='actor_id'").get());
  const identity=new DatabaseSync(':memory:');t.after(()=>identity.close());
  identity.exec(readFileSync(new URL('../cloudflare/public-beta/identity-migrations/0001_identity.sql',import.meta.url),'utf8'));
  assert.deepEqual(identity.prepare("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name").all().map(r=>r.name),['auth_flows','identity_sessions']);
  assert.deepEqual(identity.prepare("SELECT name FROM pragma_table_info('auth_flows')").all().map(r=>r.name),['browser_hash','state','verifier','nonce','expires_at']);
});
test('PDQ-D02 approval rejects incorrect subject, environment, role, stale version and missing fresh proof',()=>{
  for(const [actor,target,version] of [
    [{...operator,freshMfa:false},subject,1],[{...operator,role:'BETA_USER'},subject,1],
    [operator,{...subject,sub:'fixture-b'},1],[operator,{...subject,environment:'production'},1],
    [operator,{...subject,role:'OWNER_ADMIN'},1],[operator,subject,0]
  ]){const c=makeCase();assert.equal(approve(c,actor,target,version),false);assert.equal(c.state,'VERIFIED')}
  const c=makeCase();assert.equal(approve(c,operator,subject,1),true);assert.equal(approve(c,operator,subject,1),false);
});
test('PDQ-D03 no deletion receipt or completion before durable intent and local fence',()=>{
  const c=makeCase();approve(c,operator,subject,1);
  assert.equal(fence(c,false,true),false);assert.equal(fence(c,true,false),false);
  assert.equal(receipt(c,'beta','VERIFIED_REMOVED',{verified:true,target:subject}),false);
  assert.equal(complete(c),false);assert.equal(fence(c,true,true),true);
});
test('PDQ-D04 fail closed for absent fence service, stale session generation, active privacy fence and restore',()=>{
  const base={generation:7,sessionGeneration:7};assert.equal(permitted(base),true);
  for(const change of [{storeAvailable:false},{sessionGeneration:6},{fence:true},{ready:false},{account:false},{generation:undefined}])
    assert.equal(permitted({...base,...change}),false);
});
test('PDQ-D05 cross-store partial success/retry stays fenced until every receipt verified',()=>{
  const c=makeCase();approve(c,operator,subject,1);fence(c,true,true);
  for(const s of scopes.filter(s=>s!=='provider'))assert.equal(receipt(c,s,'VERIFIED_REMOVED',{verified:true,target:subject}),true);
  assert.equal(complete(c),false);assert.equal(c.fenced,true);
  assert.equal(receipt(c,'provider','VERIFIED_REMOVED',{verified:false,target:subject}),false);
  assert.equal(receipt(c,'provider','VERIFIED_REMOVED',{verified:true,target:{...subject,sub:'fixture-b'}}),false);
  assert.equal(receipt(c,'provider','VERIFIED_REMOVED',{verified:true,target:subject}),true);
  assert.equal(receipt(c,'provider','VERIFIED_REMOVED',{verified:true,target:subject}),true);
  assert.equal(complete(c),true);assert.equal(c.state,'COMPLETE');assert.equal(c.fenced,true);
});
test('PDQ-D06 exceptions require restricted storage, approval and review date, do not claim full removal',()=>{
  const c=makeCase();approve(c,operator,subject,1);fence(c,true,true);
  for(const s of scopes.filter(s=>s!=='backups'))receipt(c,s,'VERIFIED_REMOVED',{verified:true,target:subject});
  assert.equal(receipt(c,'backups','APPROVED_EXCEPTION',{target:subject,verified:true}),false);
  assert.equal(receipt(c,'backups','APPROVED_EXCEPTION',{target:subject,verified:true,exceptionApproved:true,reviewAt:200,restricted:true}),true);
  assert.equal(complete(c),true);assert.equal(c.state,'COMPLETE_WITH_RESTRICTIONS');
});
test('PDQ-D07 retention requires approved policy, exact scope, strict cutoff, no scoped hold',()=>{
  const p={environment:'synthetic',cutoff:100,policyApproved:true,held:new Set(['held'])};
  const rows=[{key:'old',at:99,environment:'synthetic'},{key:'edge',at:100,environment:'synthetic'},{key:'new',at:101,environment:'synthetic'},{key:'held',at:1,environment:'synthetic'},{key:'foreign',at:1,environment:'production'}];
  assert.deepEqual(rows.filter(r=>eligible(r,p)).map(r=>r.key),['old']);
  assert.deepEqual(rows.filter(r=>eligible(r,{...p,policyApproved:false})),[]);
  assert.deepEqual(rows.filter(r=>eligible(r,{...p,cutoff:NaN})),[]);
});
test('PDQ-D08 restore never opens if authoritative privacy ledger is absent or not fully replayed',()=>{
  const b={closed:true,ledgerAvailable:true,authorizedHead:19,replayedHead:19,verified:true,noOldSessions:true,allStores:true,releaseApproved:true};
  assert.equal(restoreReady(b),true);
  for(const change of [{closed:false},{ledgerAvailable:false},{replayedHead:18},{replayedHead:20},{verified:false},{noOldSessions:false},{allStores:false},{releaseApproved:false},{authorizedHead:undefined}])
    assert.equal(restoreReady({...b,...change}),false);
});
test('PDQ-D09 restore model removes erased record, preserves unrelated subject and denies pre-restore sessions',()=>{
  // Synthetic replay demonstration; real ledger integrity, concurrency and storage are not exercised.
  const snapshot=new Map([['a',{generation:2}],['b',{generation:4}]]);
  const later=[{sequence:18,accountId:'a',kind:'ERASE'},{sequence:19,accountId:'b',kind:'REVOKE_SESSIONS',generation:5}];
  for(const e of later){if(e.kind==='ERASE')snapshot.delete(e.accountId);else snapshot.get(e.accountId).generation=e.generation}
  assert.equal(snapshot.has('a'),false);assert.equal(snapshot.has('b'),true);
  assert.equal(permitted({account:snapshot.has('a'),generation:2,sessionGeneration:2}),false);
  assert.equal(permitted({generation:snapshot.get('b').generation,sessionGeneration:4}),false);
  assert.equal(permitted({generation:snapshot.get('b').generation,sessionGeneration:5}),true);
});
