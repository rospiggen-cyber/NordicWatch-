import test from 'node:test';
import assert from 'node:assert/strict';
import health from '../staging-health.js';
import {serveCached,SNAPSHOT_KEY,HEALTH_KEY} from '../cloudflare/adsb-cached-proxy.mjs';
const {inspect,quota}=health;
const now=Date.parse('2026-12-15T10:00:00Z');
const iso=offset=>new Date(now+offset).toISOString();
const missing={status:'NO_VERIFIED_SNAPSHOT'};
const read=(data,status=503)=>inspect({...missing,...data},status,false,now);

test('cache HTTP failures without evidence have no attributed cause',()=>{
  for(const payload of [null,{}, {message:'fixture-secret'}, {status:'NO_VERIFIED_SNAPSHOT'}]){
    const result=inspect(payload,503,false,now);
    assert.doesNotMatch(JSON.stringify(result),/secret|Internal storage error|Upstream error|429/);
    assert.notEqual(result.tone,'ok');
  }
  assert.equal(read({code:'INTERNAL_STORAGE'}).tone,'storage');
  assert.equal(read({code:'UPSTREAM_ERROR'}).tone,'error');
  assert.equal(read({status:'SOURCE_NOT_AUTHORIZED'}).label,'Access paused');
});
test('429 deadline expiry is not a successful retry and fallback is not the provider reset',()=>{
  const body={...missing,upstreamStatus:429,cooldownUntil:iso(60000),quota:{retrySource:'FALLBACK_24H'}};
  assert.equal(read(body).label,'429 · Cooldown');
  assert.equal(read(body).q.policy,'Local 24 h fallback');
  assert.equal(inspect(body,503,false,now+60000).label,'Last result 429');
  assert.equal(read({...body,code:'QUOTA_PAUSED',upstreamStatus:200}).label,'Quota safety pause');
});
test('no inferred quota, zero is real, unspecified windows never become daily',()=>{
  assert.equal(quota(null).attempts,'Unknown');
  assert.equal(quota({requests:0}).attempts,'0');
  for(const [remaining,level] of [[null,'Unknown'],[110,'Unknown'],[0,'High'],[10,'High'],[30,'Warning'],[31,'Within limit']]){
    const q=quota({provider:{limit:100,remaining,window:'UNSPECIFIED'}});
    assert.equal(q.level,level);
    assert.equal(q.daily,false);
  }
  assert.equal(quota({provider:{limit:500,remaining:0,window:'DAY'}}).used,100);
});
test('stale, invalid and synthetic samples cannot become current',()=>{
  const data={source:'adsb.lol',snapshotAgeSeconds:0,snapshotAt:iso(0),live:false,observation:'DELAYED_CACHED_PUBLIC_ADSB',ac:[]};
  assert.equal(inspect(data,200,false,now).tone,'ok');
  assert.equal(inspect(data,200,false,now+601000).label,'Stale snapshot');
  for(const extra of [{snapshotAt:'bad'},{snapshotAt:iso(60000)},{synthetic:true},{test:true},{mock:true},{demo:true}]){
    assert.notEqual(inspect({...data,...extra},200,false,now).tone,'ok');
  }
});
test('KV estimates match actual staging handler operations without any provider calls',async()=>{
  for(const [path,age,expected] of [['/health',null,3],['/mil',null,3],['/mil',650,3],['/mil',1,1]]){
    let reads=0;
    const env={ADSB_ENVIRONMENT:'staging',ADSB_CACHE_ENABLED:'true',ADSB_PROVIDER_APPROVED:'true',ADSB_API_KEY:'synthetic-value',
      ADSB_CACHE:{async get(key){
        reads++;
        if(key===SNAPSHOT_KEY&&age!==null)return {snapshotAt:iso(-age*1000),ac:[]};
        if(key===HEALTH_KEY)return {state:'OK',checkedAt:iso(-5000)};
        return null;
      },async put(){assert.fail('read-only route wrote to KV');}}};
    const response=await serveCached(new Request('https://staging.invalid'+path),env,now);
    const d=inspect(await response.json(),response.status,path==='/health',now);
    assert.equal(reads,expected);
    assert.equal(d.reads,reads);
  }
});

test('visual cooldown rounds up to the deadline and never assumes a reset',()=>{
  assert.equal(health.countdown(iso(1),now),'00:00:01');
  assert.equal(health.countdown(iso(3661000),now),'01:01:01');
  assert.equal(health.countdown(iso(86400000),now),'24:00:00');
  for(const until of [null,undefined,'invalid',iso(-1),iso(0)])assert.equal(health.countdown(until,now),'');
});
test('authentication failure remains distinct from rate and storage errors',()=>{
  const d=read({code:'UPSTREAM_AUTH_REJECTED',upstreamStatus:401,cooldownUntil:iso(600000),quota:{retrySource:'AUTH_BACKOFF'}});
  assert.equal(d.label,'401 · Authentication paused');
  assert.equal(d.q.policy,'Authentication backoff');
  assert.equal(read({code:'UPSTREAM_ERROR',upstreamStatus:401}).label,'401 · Authentication rejected');
});
test('authentication hints are allowlisted and counts remain separate',()=>{
  const d=read({upstreamStatus:401,authReason:'EXPIRED',quota:{unauthorized:2,rateLimited:0}});
  assert.equal(d.auth,'Expiry reported');
  assert.equal(d.q.unauthorized,'2');
  assert.equal(d.q.limited,'0');
  assert.equal(read({upstreamStatus:401,authReason:'fixture-private'}).auth,'No specific reason');
});
