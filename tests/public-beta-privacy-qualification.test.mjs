import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {DAY,setPreference,recordView,recordLogin,preference} from '../cloudflare/public-beta/analytics.mjs';
import {purgeFeedback} from '../cloudflare/public-beta/feedback.mjs';
import {createIdentity} from '../cloudflare/public-beta/identity.mjs';

const now=Date.parse('2026-12-14T12:00:00Z');
function fixture(t,identity=false){
  const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
  sql.exec('PRAGMA foreign_keys=ON');
  const files=identity?['identity-migrations/0001_identity.sql']:['migrations/0001_access.sql','migrations/0002_analytics.sql','migrations/0003_feedback.sql'];
  for(const file of files)sql.exec(readFileSync(new URL('../cloudflare/public-beta/'+file,import.meta.url),'utf8'));
  const session={prepare(q){return {bind(...v){return {first:async()=>sql.prepare(q).get(...v)??null,run:async()=>({meta:{changes:Number(sql.prepare(q).run(...v).changes)}})}}}},async batch(stmts){sql.exec('BEGIN');try{const out=[];for(const stmt of stmts)out.push(await stmt.run());sql.exec('COMMIT');return out}catch(e){sql.exec('ROLLBACK');throw e}}};
  const db={withSession:()=>session};
  if(identity)return {sql,env:{IDENTITY_DB:db}};
  const insert=sql.prepare('INSERT INTO accounts(id,issuer,subject,email,role,verified_at,created_at) VALUES(?,?,?,?,?,?,?)');
  insert.run('owner','https://id.example.test','owner','owner@example.test','OWNER_ADMIN',now,now);
  sql.exec("UPDATE beta_settings SET signup_open=1,version=1,actor_id='owner',reason='synthetic test' WHERE singleton=1");
  for(const id of ['a','b'])insert.run(id,'https://id.example.test',id,id+'@example.test','BETA_USER',now,now);
  return {sql,env:{BETA_DB:db,BETA_DATA_ENVIRONMENT:'staging',BETA_ACCOUNT_METRICS_ENABLED:'1',BETA_PRODUCT_ANALYTICS_ENABLED:'1',BETA_ANALYTICS_POLICY_VERSION:'v1',BETA_FEEDBACK_PURGE_ENABLED:'0'}};
}
const account=id=>({id,role:'BETA_USER'});
const view=()=>({eventId:crypto.randomUUID(),feature:'DASHBOARD'});
const count=(sql,table)=>sql.prepare('SELECT count(*) AS n FROM '+table).get().n;

test('PDQ-01A withdrawal is account scoped even when collection is disabled; essential records remain',async t=>{
  const {sql,env}=fixture(t),a=account('a'),b=account('b');
  for(const who of [a,b]){
    assert.equal(await setPreference(env,who,true,'v1',now),true);
    assert.equal(await recordView(env,who,view(),now),'recorded');
    await recordLogin(env,who,crypto.randomUUID(),now);
  }
  env.BETA_PRODUCT_ANALYTICS_ENABLED='0';
  assert.equal(await setPreference(env,a,false,'v1',now+1),true);
  assert.equal(count(sql,'analytics_events'),1);
  assert.equal(count(sql,'analytics_sessions'),1);
  assert.deepEqual(sql.prepare('SELECT account_id,enabled FROM analytics_preferences ORDER BY account_id').all().map(r=>[r.account_id,r.enabled]),[['a',0],['b',1]]);
  assert.equal(count(sql,'account_login_events'),2);
  assert.equal(count(sql,'lifecycle_events'),4);
  assert.equal(count(sql,'entitlements'),2);
  env.BETA_PRODUCT_ANALYTICS_ENABLED='1';
  assert.equal(await recordView(env,a,view(),now+2),'ignored');
  assert.equal(await recordView(env,b,view(),now+2),'recorded');
});

test('PDQ-01B policy change stops old consent collection; re-consent deletes previous optional events, not automatic at config change',async t=>{
  const {sql,env}=fixture(t),a=account('a');
  assert.equal(await setPreference(env,a,true,'v1',now),true);
  assert.equal(await recordView(env,a,view(),now),'recorded');
  env.BETA_ANALYTICS_POLICY_VERSION='v2';
  assert.equal((await preference(env,a)).enabled,false);
  assert.equal(await recordView(env,a,view(),now+1),'ignored');
  assert.equal(await setPreference(env,a,true,'v1',now+2),false);
  assert.equal(count(sql,'analytics_events'),1); // observed residual retention until change/withdrawal
  assert.equal(await setPreference(env,a,true,'v2',now+3),true);
  assert.equal(count(sql,'analytics_events'),0);
  assert.equal(count(sql,'analytics_sessions'),0);
  assert.equal(await recordView(env,a,view(),now+4),'recorded');
  assert.equal(sql.prepare("SELECT policy_version FROM analytics_preferences WHERE account_id='a'").get().policy_version,'v2');
});

test('PDQ-01C feedback purge exact cutoff, environment isolation and invalid/disabled settings',async t=>{
  const {sql,env}=fixture(t),cutoff=now-180*DAY;
  const fb=sql.prepare("INSERT INTO beta_feedback(id,account_id,request_id,environment,category,message,created_at,updated_at) VALUES(?,'a',?,?,'GENERAL','synthetic',?,?)");
  const sv=sql.prepare("INSERT INTO beta_surveys(account_id,wave,environment,disposition,occurred_at) VALUES(?,?,?,'DISMISSED',?)");
  for(const [id,e,at] of [['old','staging',cutoff-1],['edge','staging',cutoff],['new','staging',cutoff+1],['prod','production',cutoff-1]])fb.run(id,id,e,at,at);
  sv.run('a','D7','staging',cutoff-1);sv.run('a','D14','staging',cutoff);sv.run('a','D7','production',cutoff-1);
  env.BETA_FEEDBACK_RETENTION_DAYS='180';
  assert.deepEqual(await purgeFeedback(env,now),{enabled:false});
  env.BETA_FEEDBACK_PURGE_ENABLED='1';env.BETA_FEEDBACK_RETENTION_DAYS='29';
  assert.deepEqual(await purgeFeedback(env,now),{enabled:false});
  env.BETA_FEEDBACK_RETENTION_DAYS='180';env.BETA_DATA_ENVIRONMENT='production';
  assert.deepEqual(await purgeFeedback(env,now),{enabled:false});
  env.BETA_DATA_ENVIRONMENT='staging';
  assert.deepEqual(await purgeFeedback(env,now),{enabled:true,feedback:1,surveys:1});
  assert.deepEqual(sql.prepare('SELECT id FROM beta_feedback ORDER BY id').all().map(r=>r.id),['edge','new','prod']);
  assert.equal(count(sql,'beta_surveys'),2);
  assert.deepEqual(await purgeFeedback(env,now),{enabled:true,feedback:0,surveys:0});
});

test('PDQ-01D characterization: direct account deletion blocked by dependencies; audit immutable; no rights workflow proven',t=>{
  const {sql}=fixture(t);
  const aBefore=count(sql,'accounts'),auditBefore=count(sql,'admin_audit');
  assert.throws(()=>sql.exec("DELETE FROM accounts WHERE id='a'"),/FOREIGN KEY constraint failed/);
  assert.throws(()=>sql.exec("DELETE FROM admin_audit"),/audit_immutable/);
  assert.throws(()=>sql.exec("UPDATE admin_audit SET reason='synthetic edit'"),/audit_immutable/);
  assert.equal(count(sql,'accounts'),aBefore);
  assert.equal(count(sql,'admin_audit'),auditBefore);
  assert.equal(count(sql,'entitlements'),2);
});

test('PDQ-01E identity scheduled cleanup removes expired flows and sessions exactly at cutoff',async t=>{
  const {sql,env}=fixture(t,true);
  const flow=sql.prepare('INSERT INTO auth_flows VALUES(?,?,?,?,?)'),session=sql.prepare('INSERT INTO identity_sessions VALUES(?,?,?,?,?,?)');
  for(const [id,time] of [['old',now-1],['edge',now],['new',now+1]]){
    flow.run(id,'state-'+id,'fixture-verifier','fixture-nonce',time);
    session.run(id,'https://id.example.test','a','a@example.test',0,time);
  }
  let pending;await createIdentity({clock:()=>now}).scheduled({},env,{waitUntil(p){pending=p}});
  await pending;
  assert.deepEqual(sql.prepare('SELECT browser_hash FROM auth_flows').all().map(r=>r.browser_hash),['new']);
  assert.deepEqual(sql.prepare('SELECT session_hash FROM identity_sessions').all().map(r=>r.session_hash),['new']);
});
