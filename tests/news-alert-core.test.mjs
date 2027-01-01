import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateNewsAlert,reserveNewsAlert,POLICY_VERSION,REGIONS,CATEGORIES} from '../cloudflare/news-alert-core.mjs';

const now=Date.parse('2026-12-26T10:00:00Z');
const iso=t=>new Date(t).toISOString();
const recent=iso(now-5*60_000), earlier=iso(now-60*60_000);
const approve=(id,kind,group,testOnly=true,extra={})=>({id,kind,independenceGroup:group,testOnly,origin:`https://${id}.example`,pushUseApproved:true,...extra});
const registry=[approve('authority','OFFICIAL','authority'),approve('news-a','RELIABLE_MEDIA','publisher-a'),approve('news-b','RELIABLE_MEDIA','publisher-b'),approve('syndicated','RELIABLE_MEDIA','publisher-a'),approve('unlicensed','RELIABLE_MEDIA','unknown',true,{pushUseApproved:false}),approve('public-authority','OFFICIAL','public-authority',false)];
const policy={enabled:true,killSwitch:false,environment:'STAGING',mode:'DRY_RUN',allowSynthetic:true,approvedSources:registry};
const subscriber={key:'tester-opaque-01',environment:'STAGING',optedIn:true,testOptIn:true,regions:['FIN'],categories:['MISSILE_INCIDENT'],minimumPriority:'HIGH'};
const src=(sourceId,relation='SUPPORTS',extra={})=>({sourceId,url:`https://${sourceId}.example/incident`,publishedAt:recent,health:'HEALTHY',relation,...extra});
function event(extra={}){return {eventId:'synthetic-fi-01',revision:1,origin:'SYNTHETIC',reviewStatus:'APPROVED',sourceHealth:'ADEQUATE',region:'FIN',category:'MISSILE_INCIDENT',priority:'HIGH',verification:'REPORTED',change:'NEW',firstPublishedAt:recent,revisionPublishedAt:recent,canonicalStoredAt:iso(now-60_000),sources:[src('news-a','SUPPORTS',{citesAuthorityVerified:true})],...extra};}
const evaluate=(e=event(),s=subscriber,p=policy,prior=null,t=now)=>evaluateNewsAlert(e,s,p,prior,t);
const prior={lastRevision:1,reserved:true};

test('default disabled, production forbidden, explicit staging opt-in and kill switch required',()=>{
  for(const p of [{},{...policy,enabled:false},{...policy,killSwitch:true},{...policy,environment:'PRODUCTION'},{...policy,mode:'LIVE'}])assert.equal(evaluate(event(),subscriber,p).reason,'DISABLED');
  for(const s of [{...subscriber,optedIn:false},{...subscriber,testOptIn:false},{...subscriber,environment:'PRODUCTION'}])assert.equal(evaluate(event(),s).reason,'NO_STAGING_OPT_IN');
});
test('reported high-priority Finland scenario is explicitly TEST, not confirmation or dispatch',()=>{
  const d=evaluate(event({title:'Not retained in preview',latitude:61.1,longitude:25.2,attribution:'unknown',threat:'unknown'}));
  assert.equal(d.eligible,true);assert.equal(d.policyVersion,POLICY_VERSION);assert.equal(d.delivery,'NONE');assert.equal(d.mode,'DRY_RUN');
  assert.equal(d.reason,'ELIGIBLE_DRY_RUN');assert.equal(d.verification,'REPORTED');assert.equal(d.testOnly,true);
  assert.match(d.preview.title,/^TEST · NordicWatch NEW$/);assert.match(d.preview.body,/FIN · Missile-related report · Reported/);
  assert.doesNotMatch(JSON.stringify(d),/61\.1|25\.2|Not retained|attribution|threat|https:\/\//);
});
test('raw RSS, unapproved review, inadequate source health and tactical categories do not qualify',()=>{
  const raw={url:'https://news-a.example/story',tags:['Defence'],title:'Missile report'};
  assert.equal(evaluate(raw).eligible,false);
  for(const e of [event({reviewStatus:'PENDING'}),event({sourceHealth:'DEGRADED'}),event({category:'LIVE_AIRCRAFT_TRACK'}),event({region:'UNKNOWN'})])assert.equal(evaluate(e).eligible,false);
});
test('source permission, health, exact origin and review of authority claim are required',()=>{
  for(const ref of [src('unlicensed'),src('unknown'),src('news-a','SUPPORTS',{url:'https://news-a.example.evil.test/story',citesAuthorityVerified:true}),src('news-a','SUPPORTS',{url:'https://user:pass@news-a.example/story'}),src('news-a','SUPPORTS',{health:'STALE'}),src('news-a')])assert.equal(evaluate(event({sources:[ref]})).eligible,false);
  assert.equal(evaluate(event(),subscriber,{...policy,approvedSources:[]}).eligible,false);
});
test('source confidence and priority remain separate',()=>{
  assert.equal(evaluate(event({priority:'CRITICAL'})).reason,'CRITICAL_REQUIRES_OFFICIAL_CONFIRMATION');
  assert.equal(evaluate(event({verification:'OFFICIALLY_CONFIRMED'})).reason,'VERIFICATION_GATE');
  const confirmed=event({priority:'CRITICAL',verification:'OFFICIALLY_CONFIRMED',criticalBasis:'CONFIRMED_MAJOR_INCIDENT',sources:[src('authority','CONFIRMS')]});
  assert.equal(evaluate(confirmed).eligible,true);
  assert.equal(evaluate({...confirmed,criticalBasis:null}).eligible,false);
  assert.equal(evaluate({...confirmed,sources:[src('authority','SUPPORTS')]}).reason,'VERIFICATION_GATE');
});
test('corroboration is based on independent registry groups, not article or domain counts',()=>{
  const e=event({verification:'CORROBORATED'});
  assert.equal(evaluate({...e,sources:[src('news-a'),src('syndicated')]}).reason,'VERIFICATION_GATE');
  assert.equal(evaluate({...e,sources:[src('news-a'),src('news-b')]}).eligible,true);
});
test('source and recipient preferences cannot be bypassed by low or medium priority',()=>{
  for(const s of [{...subscriber,regions:['SWE']},{...subscriber,categories:['GNSS_DISRUPTION']},{...subscriber,minimumPriority:'CRITICAL'},{...subscriber,regions:['FIN','unknown']}])assert.equal(evaluate(event(),s).eligible,false);
  assert.equal(evaluate(event({priority:'MEDIUM'})).reason,'PRIORITY_BELOW_MINIMUM');
  assert.equal(evaluate(event({priority:'MEDIUM'}),{...subscriber,minimumPriority:'MEDIUM'}).eligible,true);
  assert.equal(evaluate(event({priority:'LOW'}),{...subscriber,minimumPriority:'MEDIUM'}).eligible,false);
});
test('expired, historical, replayed, future and invalid timestamp records are blocked',()=>{
  for(const flags of [{replay:true},{backfill:true},{cachedTest:true},{isRepublished:true},{historical:true},{origin:'PUBLIC_CANONICAL',fixture:true}])assert.equal(evaluate(event(flags)).eligible,false);
  const expired=event({firstPublishedAt:earlier,revisionPublishedAt:earlier,sources:[src('authority','SUPPORTS',{publishedAt:earlier})]});
  assert.equal(evaluate(expired).reason,'EXPIRED');
  assert.equal(evaluate(event({canonicalStoredAt:iso(now+1)})).reason,'INVALID_TIMESTAMPS');
  assert.equal(evaluate(event({firstPublishedAt:'2026-02-30T10:00:00Z'})).reason,'INVALID_TIMESTAMPS');
  assert.equal(evaluate(event({sources:[src('authority','SUPPORTS',{publishedAt:earlier})]})).reason,'NO_APPROVED_REVISION_SOURCE');
  assert.equal(evaluate(event(),subscriber,{...policy,freshnessMinutes:0}).reason,'INVALID_POLICY');
});
test('synthetic source approvals cannot permit canonical reports or the reverse',()=>{
  assert.equal(evaluate(event(),subscriber,{...policy,allowSynthetic:false}).reason,'ORIGIN_NOT_ALLOWED');
  assert.equal(evaluate(event({origin:'PUBLIC_CANONICAL'})).eligible,false);
  const pub=event({origin:'PUBLIC_CANONICAL',verification:'OFFICIALLY_CONFIRMED',sources:[src('public-authority','CONFIRMS')]});
  assert.equal(evaluate(pub).eligible,true);assert.equal(evaluate(pub).testOnly,false);assert.equal(evaluate(pub).delivery,'NONE');
  assert.equal(evaluate({...pub,origin:'SYNTHETIC'}).eligible,false);
});
test('material update, not cosmetic edit, permits a later revision',()=>{
  const revised=event({revision:2,change:'CONFIRMATION',verification:'OFFICIALLY_CONFIRMED',firstPublishedAt:earlier,sources:[src('authority','CONFIRMS')]});
  assert.equal(evaluate(revised,subscriber,policy,prior).preview.title,'TEST · NordicWatch UPDATE');
  assert.equal(evaluate(revised,subscriber,policy,{lastRevision:2,reserved:true}).reason,'DUPLICATE_OR_OLDER_REVISION');
  for(const change of ['COSMETIC','NEW','UNKNOWN'])assert.equal(evaluate({...revised,change},subscriber,policy,prior).eligible,false);
  assert.equal(evaluate({...revised,sources:[src('news-a')],verification:'REPORTED'},subscriber,policy,prior).reason,'NOT_MATERIAL');
});
test('correction and retraction require authoritative current evidence and prior recipient',()=>{
  const corrected=event({revision:2,change:'CORRECTION',verification:'DISPUTED',priority:'LOW',firstPublishedAt:earlier,sources:[src('authority','CORRECTS')]});
  assert.equal(evaluate(corrected).reason,'NO_PRIOR_NOTICE');
  assert.equal(evaluate(corrected,subscriber,policy,prior).preview.title,'TEST · NordicWatch CORRECTION');
  assert.equal(evaluate({...corrected,sources:[src('news-a','CORRECTS')]},subscriber,policy,prior).reason,'CORRECTION_SOURCE_REQUIRED');
  const retracted={...corrected,change:'RETRACTION',verification:'RETRACTED',sources:[src('authority','RETRACTS')]};
  assert.equal(evaluate(retracted,subscriber,policy,prior).preview.title,'TEST · NordicWatch RETRACTION');
  assert.equal(evaluate({...retracted,change:'MATERIAL_FACTS'},subscriber,policy,prior).reason,'DISPUTED_OR_RETRACTED');
  assert.equal(evaluate(retracted,{...subscriber,optedIn:false},policy,prior).eligible,false);
});

// Transactional in-memory stand-in for a future DO storage binding. The queue
// serializes transactions and commits only completed writes; no network calls.
function memoryStorage(initial=new Map()) {
  let tail=Promise.resolve();const data=initial;
  return {data,transaction(fn){const run=tail.then(async()=>{const copy=new Map(data);const val=await fn({get:async k=>copy.get(k),put:async(k,v)=>copy.set(k,structuredClone(v))});data.clear();for(const [k,v] of copy)data.set(k,v);return val});tail=run.catch(()=>{});return run}};
}
test('atomic dry-run outbox is idempotent on concurrent calls and restarts',async()=>{
  const storage=memoryStorage();
  const results=await Promise.all(Array.from({length:8},()=>reserveNewsAlert(storage,event(),subscriber,policy,now)));
  assert.equal(results.filter(x=>x.eligible).length,1);
  const outboxes=[...storage.data.entries()].filter(([k])=>k.endsWith(':outbox'));
  assert.equal(outboxes.length,1);assert.equal(outboxes[0][1].status,'DRY_RUN_ONLY');assert.equal(outboxes[0][1].delivery,'NONE');
  const restarted=memoryStorage(storage.data);assert.equal((await reserveNewsAlert(restarted,event(),subscriber,policy,now)).reason,'DUPLICATE_OR_OLDER_REVISION');
  assert.equal([...storage.data.entries()].find(([k])=>k.endsWith(':audit'))[1].reason,'ELIGIBLE_DRY_RUN');
});
test('suppressed decisions are auditable and can be re-evaluated, opt-out and cross-environment writes blocked',async()=>{
  const storage=memoryStorage();
  const blocked=await reserveNewsAlert(storage,event({sourceHealth:'DEGRADED'}),subscriber,policy,now);
  assert.equal(blocked.eligible,false);assert.equal([...storage.data.keys()].some(k=>k.endsWith(':outbox')),false);
  assert.equal([...storage.data.values()][0].reason,'REVIEW_OR_COVERAGE_REQUIRED');
  assert.equal((await reserveNewsAlert(storage,event(),subscriber,policy,now)).eligible,true);
  const count=storage.data.size;
  await reserveNewsAlert(storage,event({eventId:'other-id'}),{...subscriber,environment:'PRODUCTION'},policy,now);
  await reserveNewsAlert(storage,event({eventId:'other-id'}),{...subscriber,optedIn:false},policy,now);
  assert.equal(storage.data.size,count);
});
test('test and public event IDs have separate reservations',async()=>{
  const storage=memoryStorage();
  assert.equal((await reserveNewsAlert(storage,event(),subscriber,policy,now)).eligible,true);
  assert.equal((await reserveNewsAlert(storage,event({origin:'PUBLIC_CANONICAL',verification:'OFFICIALLY_CONFIRMED',sources:[src('public-authority','CONFIRMS')]}),subscriber,policy,now)).eligible,true);
  assert.equal([...storage.data.keys()].filter(k=>k.endsWith(':outbox')).length,2);
});
test('one material update and one correction reserve at most once for the original recipient',async()=>{
  const storage=memoryStorage();
  await reserveNewsAlert(storage,event(),subscriber,policy,now);
  const update=event({revision:2,change:'CONFIRMATION',verification:'OFFICIALLY_CONFIRMED',firstPublishedAt:earlier,sources:[src('authority','CONFIRMS')]});
  const correction=event({revision:3,change:'RETRACTION',verification:'RETRACTED',firstPublishedAt:earlier,sources:[src('authority','RETRACTS')]});
  assert.equal((await reserveNewsAlert(storage,update,subscriber,policy,now)).eligible,true);
  assert.equal((await reserveNewsAlert(storage,correction,subscriber,policy,now)).eligible,true);
  assert.equal((await reserveNewsAlert(storage,correction,subscriber,policy,now)).eligible,false);
  assert.equal((await reserveNewsAlert(storage,correction,{...subscriber,key:'tester-opaque-02'},policy,now)).reason,'NO_PRIOR_NOTICE');
  assert.equal((await reserveNewsAlert(storage,update,subscriber,policy,now)).reason,'DUPLICATE_OR_OLDER_REVISION');
  assert.equal([...storage.data.keys()].filter(k=>k.endsWith(':outbox')).length,3);
});
test('transaction failure is surfaced and cannot report a successful reservation',async()=>{
  const storage=memoryStorage();
  const fail={transaction:fn=>storage.transaction(tx=>fn({...tx,put:async(k,v)=>{if(k.endsWith(':state'))throw Error('Storage failure');return tx.put(k,v)}}))};
  await assert.rejects(reserveNewsAlert(fail,event(),subscriber,policy,now),/Storage failure/);
  assert.equal(storage.data.size,0);
  assert.equal((await reserveNewsAlert(storage,event(),subscriber,policy,now)).eligible,true);
});
test('only explicit broad region and event enum values are available',()=>{
  assert.ok(REGIONS.includes('KALININGRAD'));assert.ok(REGIONS.includes('HIGH_NORTH'));assert.ok(CATEGORIES.includes('INFRASTRUCTURE_DISRUPTION'));assert.ok(!CATEGORIES.includes('TACTICAL_TRACK'));
});
