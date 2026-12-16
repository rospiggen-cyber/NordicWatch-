import test from "node:test";
import assert from "node:assert/strict";
import {normalizeSnapshot,refreshSnapshot,serveCached,SNAPSHOT_KEY,HEALTH_KEY}
  from "../cloudflare/adsb-cached-proxy.mjs";

const NOW=Date.parse("2026-11-23T12:00:00Z");
class KV {
  map=new Map(); puts=[];
  async get(k,fmt){const value=this.map.get(k);return fmt==="json" && value ? JSON.parse(value) : value ?? null;}
  async put(k,value,options){this.map.set(k,value);this.puts.push({k,options});}
}
function env(overrides={}) {
  return {ADSB_ENVIRONMENT:"staging",ADSB_CACHE:new KV(),ADSB_CACHE_ENABLED:"true",
    ADSB_PROVIDER_APPROVED:"true",ADSB_API_KEY:"test-key-not-real",...overrides};
}
function upstream(data, opts={}) {
  return new Response(typeof data==="string"?data:JSON.stringify(data),{
    status:opts.status??200,
    headers:{"content-type":opts.type??"application/json",...opts.headers}
  });
}
const aircraft={ac:[
  {hex:"abc123",lat:59.2,lon:18.1,flight:"TEST01",seen_pos:12,seen:3,t:"P8"},
  {hex:"old",lat:57,lon:19,seen_pos:9000},
  {hex:"elsewhere",lat:42,lon:9,seen_pos:4},
  {hex:"no-pos",flight:"X",seen_pos:5}
],now:1795435200};
const req=(path="/mil",method="GET")=>new Request("https://staging.example"+path,{method});

test("collector is disabled by default, never fetches or writes without approval/key/binding",async()=>{
  for(const e of [env({ADSB_CACHE_ENABLED:"false"}),
    env({ADSB_PROVIDER_APPROVED:"false"}),
    env({ADSB_API_KEY:""}),
    env({ADSB_CACHE:null})]){
    let calls=0;const x=await refreshSnapshot(e,{nowMs:NOW,fetcher:async()=>{calls++;throw Error("not expected")}});
    assert.equal(x.status,"DISABLED_OR_UNAUTHORIZED");
    assert.equal(calls,0);
  }
});
test("source normalization keeps valid Nordic positioned records only",()=>{
  const d=normalizeSnapshot(aircraft,NOW);
  assert.equal(d.sourceTotal,4);
  assert.equal(d.ac.length,1);
  assert.equal(d.ac[0].hex,"abc123");
  assert.equal(d.ac[0].seen_pos,12);
  assert.throws(()=>normalizeSnapshot({aircraft:[]},NOW),/INVALID_SCHEMA/);
});
test("scheduled fetch saves one cached, dated Nordic subset; browser GET makes no upstream requests",async()=>{
  const e=env();let calls=0;
  const fresh=await refreshSnapshot(e,{nowMs:NOW,fetcher:async(url,options)=>{
    calls++;assert.equal(url,"https://api.adsb.lol/v2/mil");
    assert.equal(options.headers["x-api-key"],"test-key-not-real");
    assert.equal(options.redirect,"manual");
    return upstream(aircraft);
  }});
  assert.equal(fresh.status,"OK");assert.equal(fresh.records,1);
  assert.equal(calls,1);
  assert.equal(e.ADSB_CACHE.puts.filter(x=>x.k===SNAPSHOT_KEY).length,1);
  assert.equal(e.ADSB_CACHE.puts.filter(x=>x.k===HEALTH_KEY).length,1);
  const response=await serveCached(req(),e,NOW+120_000);
  assert.equal(response.status,200);
  const parsed=await response.json();
  assert.equal(parsed.source,"adsb.lol");
  assert.equal(parsed.license,"ODbL-1.0");
  assert.equal(parsed.live,false);
  assert.equal(parsed.snapshotAgeSeconds,120);
  assert.equal(parsed.ac[0].seen_pos,132);
  assert.equal(parsed.ac[0].seen,123);
  assert.equal(parsed.total,1);
  assert.equal(calls,1);
  assert.equal(response.headers.get("cache-control"),"no-store");
});
test("stale cached snapshots return 503 and no aircraft, not silently claim live data",async()=>{
  const e=env();await e.ADSB_CACHE.put(SNAPSHOT_KEY,JSON.stringify(normalizeSnapshot(aircraft,NOW)));
  const r=await serveCached(req("/"),e,NOW+601_000);
  assert.equal(r.status,503);
  const data=await r.json();assert.equal(data.status,"STALE_SNAPSHOT");
  assert.deepEqual(data.ac,[]);
});
test("unapproved GET refuses even a previously cached snapshot; no provider call",async()=>{
  const e=env({ADSB_PROVIDER_APPROVED:"false"});
  await e.ADSB_CACHE.put(SNAPSHOT_KEY,JSON.stringify(normalizeSnapshot(aircraft,NOW)));
  const r=await serveCached(req(),e,NOW);
  assert.equal(r.status,503);
  assert.equal((await r.json()).status,"SOURCE_NOT_AUTHORIZED");
});
test("missing snapshot, health, invalid route, invalid method, CORS",async()=>{
  const e=env();
  assert.equal((await serveCached(req(),e,NOW)).status,503);
  const health=await (await serveCached(req("/health"),e,NOW)).json();
  assert.equal(health.snapshotAvailable,false);
  assert.equal(health.configured,true);
  assert.equal((await serveCached(req("/oops"),e,NOW)).status,404);
  assert.equal((await serveCached(req("/mil","POST"),e,NOW)).status,405);
  assert.equal((await serveCached(req("/mil","OPTIONS"),e,NOW)).status,204);
});
test("429 respected with zero retries; snapshots are not overwritten",async()=>{
  const e=env();const previous=normalizeSnapshot({...aircraft,now:aircraft.now-60},NOW-60_000);
  await e.ADSB_CACHE.put(SNAPSHOT_KEY,JSON.stringify(previous));
  let calls=0;
  const x=await refreshSnapshot(e,{nowMs:NOW,fetcher:async()=>{
    calls++;return upstream("{}",{status:429,headers:{"retry-after":"600"}});
  }});
  assert.deepEqual(x,{status:"RATE_LIMITED",httpStatus:429});
  assert.equal(calls,1);
  assert.equal((await e.ADSB_CACHE.get(SNAPSHOT_KEY,"json")).snapshotAt,previous.snapshotAt);
});
test("minimum interval gate prevents tight loops and 429 enforces provider cooldown", async()=>{
  const e=env();let calls=0;
  const rate=await refreshSnapshot(e,{nowMs:NOW,fetcher:async()=>{
    calls++;return upstream("{}",{status:429,headers:{"retry-after":"1800"}});
  }});
  assert.equal(rate.status,"RATE_LIMITED");
  const skipped=await refreshSnapshot(e,{nowMs:NOW+60_000,fetcher:async()=>{
    calls++;return upstream(aircraft);
  }});
  assert.equal(skipped.status,"COOLDOWN");
  assert.equal(calls,1);
  assert.equal(e.ADSB_CACHE.puts.filter(x=>x.k==="adsb:nordic-mil:v1:gate").length,1);
  const next=await refreshSnapshot(e,{nowMs:NOW+1_800_000,fetcher:async()=>{
    calls++;return upstream({...aircraft,now:aircraft.now+1800});
  }});
  assert.equal(next.status,"OK");
  assert.equal(calls,2);
});

test("HTML, broken JSON, missing schema, HTTP 403, redirect and oversize are handled",async()=>{
  const tests=[
    [upstream("<html>no</html>",{type:"text/html"}),"NOT_JSON"],
    [upstream("{"),"INVALID_PAYLOAD"],
    [upstream({foo:[]}),"INVALID_PAYLOAD"],
    [upstream("{}",{status:403}),"UPSTREAM_ERROR"],
    [upstream("{}",{status:301,headers:{location:"https://elsewhere/"}}),"UNEXPECTED_REDIRECT"],
    [upstream("{}",{headers:{"content-length":"7000000"}}),"TOO_LARGE"]
  ];
  for(const [r,expected] of tests){
    const e=env();const outcome=await refreshSnapshot(e,{nowMs:NOW,fetcher:async()=>r});
    assert.equal(outcome.status,expected);
    assert.equal(await e.ADSB_CACHE.get(SNAPSHOT_KEY),null);
  }
});
test("freshly cached aircraft older than max positional window are omitted",async()=>{
  const e=env(),snapshot=normalizeSnapshot(aircraft,NOW);
  await e.ADSB_CACHE.put(SNAPSHOT_KEY,JSON.stringify(snapshot));
  const r=await serveCached(req(),e,NOW+598_000);
  assert.equal(r.status,503);
  assert.equal((await r.json()).status,"STALE_POSITIONS");
});

test("existing 429 gate is read-only until expiry, then scheduled collection recovers",async()=>{
  const e=env(),until=NOW+86400000;
  e.ADSB_CACHE.map.set("adsb:nordic-mil:v1:gate",JSON.stringify({nextAllowedAt:until}));
  e.ADSB_CACHE.map.set(HEALTH_KEY,JSON.stringify({state:"RATE_LIMITED",httpStatus:429}));
  let calls=0;
  const fetcher=async()=>{calls++;return upstream({...aircraft,now:until})};
  for(const path of ["/health","/mil"]){
    const r=await serveCached(req(path),e,NOW);
    const j=await r.json();
    assert.equal(j.state,"COOLDOWN");
    assert.equal(j.code,"UPSTREAM_RATE_LIMITED");
    assert.equal(j.cooldownUntil,new Date(until).toISOString());
    assert.equal(r.headers.get("retry-after"),"86400");
    assert.equal(j.ac?.length??0,0);
  }
  assert.equal((await refreshSnapshot(e,{nowMs:until-1,fetcher})).status,"COOLDOWN");
  assert.equal(calls,0);
  assert.equal(e.ADSB_CACHE.puts.length,0);
  assert.equal((await refreshSnapshot(e,{nowMs:until,fetcher})).status,"OK");
  assert.equal(calls,1);
  assert.equal((await serveCached(req(),e,until)).status,200);
});

test("Retry-After dates, short and long durations and missing hints respect limits",async()=>{
  for(const [header,seconds] of [[new Date(NOW+7200000).toUTCString(),7200],["30",300],["172800",172800],[null,86400]]){
    const e=env();
    await refreshSnapshot(e,{nowMs:NOW,fetcher:async()=>upstream("",{status:429,headers:header?{"retry-after":header}:{}})});
    const gate="adsb:nordic-mil:v1:gate";
    assert.equal((await e.ADSB_CACHE.get(gate,"json")).nextAllowedAt,NOW+seconds*1000);
    assert.ok(e.ADSB_CACHE.puts.find(v=>v.k===gate).options.expirationTtl>seconds);
    e.ADSB_CACHE.map.delete(gate);
    assert.equal((await refreshSnapshot(e,{nowMs:NOW+seconds*1000-1,fetcher:assert.fail})).status,"COOLDOWN");
  }
});

test("invalid timestamps and explicitly synthetic upstream payloads are rejected",()=>{
  for(const extras of [{now:aircraft.now-601},{now:null},{test:true},{mock:true},{ac:[{}]}])
    assert.throws(()=>normalizeSnapshot({...aircraft,...extras},NOW));
});
test("storage errors are sanitized, and production bindings cannot trigger collection",async()=>{
  const e=env();
  e.ADSB_CACHE.get=async()=>{throw Error("fixture-private")};
  const r=await serveCached(req(),e,NOW);
  assert.equal(r.status,503);
  assert.equal((await r.json()).code,"INTERNAL_STORAGE");
  const result=await refreshSnapshot(env({ADSB_ENVIRONMENT:"production"}),{nowMs:NOW,fetcher:assert.fail});
  assert.equal(result.status,"DISABLED_OR_UNAUTHORIZED");
});

const readQuota=async(e,now=NOW)=> (await (await serveCached(req("/health"),e,now)).json()).quota;

test("usage starts unknown, meters scheduled attempts, never counts cache reads or skipped runs",async()=>{
  const e=env();
  assert.equal((await readQuota(e)).requests,null);
  const bytes=new TextEncoder().encode(JSON.stringify(aircraft)).length;
  await refreshSnapshot(e,{nowMs:NOW,fetcher:async()=>upstream(aircraft)});
  const before=await readQuota(e);
  assert.equal(before.requests,1);
  assert.equal(before.decodedBytes,bytes);
  assert.equal(before.provider,null);
  for(let i=0;i<5;i++)assert.deepEqual((await (await serveCached(req(),e,NOW)).json()).quota,before);
  assert.equal((await refreshSnapshot(e,{nowMs:NOW+1000,fetcher:assert.fail})).status,"COOLDOWN");
  assert.deepEqual(await readQuota(e),before);
  assert.equal(e.ADSB_CACHE.puts.length,3);
  await refreshSnapshot(e,{nowMs:NOW+300000,fetcher:async()=>{throw Error("fixture-private")}});
  const after=await readQuota(e,NOW+300000);
  assert.equal(after.requests,2);
  assert.equal(after.unmeasured,1);
  assert.equal(after.decodedBytes,bytes);
  assert.equal((await readQuota(e,NOW+86400000)).requests,1);
});

test("429 accounting retains numeric hints only and distinguishes Retry-After from fallback",async()=>{
  for(const [retry,expected] of [["1800","RETRY_AFTER"],["not valid","FALLBACK_24H"]]){
    const e=env();
    await refreshSnapshot(e,{nowMs:NOW,fetcher:async()=>upstream("fixture-private",{status:429,headers:{
      "retry-after":retry,"x-ratelimit-limit":"60","x-ratelimit-remaining":"0","x-api-key":"fixture-private"}})});
    const q=await readQuota(e);
    assert.equal(q.rateLimited,1);
    assert.equal(q.retrySource,expected);
    assert.equal(q.provider.window,"UNSPECIFIED");
    assert.equal(q.provider.remaining,0);
    assert.equal(q.decodedBytes,null);
    assert.doesNotMatch(JSON.stringify([...e.ADSB_CACHE.map]),/fixture-private/);
    const unavailable=await (await serveCached(req(),e,NOW)).json();
    assert.deepEqual(unavailable.quota,q);
  }
});

test("daily warnings and safety pause require explicit matching daily readings",async()=>{
  for(const [remaining,status] of [["31","OK"],["30","WARNING"],["10","HIGH"],["101","UNKNOWN"],["invalid","UNKNOWN"]]){
    const e=env();
    await refreshSnapshot(e,{nowMs:NOW,fetcher:async()=>upstream(aircraft,{headers:{
      "x-ratelimit-limit-day":"100","x-ratelimit-remaining-day":remaining}})});
    const q=await readQuota(e);
    assert.equal(q.provider.status,status);
    assert.equal(q.provider.window,"DAY");
    const paused=status==="HIGH";
    assert.equal(q.retrySource==="DAILY_SAFETY_STOP",paused);
    const next=await refreshSnapshot(e,{nowMs:NOW+900000,fetcher:async()=>upstream({...aircraft,now:NOW+900000})});
    assert.equal(next.status,paused?"COOLDOWN":"OK");
    if(paused){
      const response=await serveCached(req(),e,NOW+900000);
      assert.equal((await response.json()).code,"QUOTA_PAUSED");
      assert.equal((await readQuota(e,NOW+900000)).requests,1);
    }
  }
});

test("daily safety logic cannot shorten an extended provider pause",async()=>{
  const e=env();
  await refreshSnapshot(e,{nowMs:NOW,fetcher:async()=>upstream("",{status:429,headers:{
    "x-ratelimit-limit-day":"100","x-ratelimit-remaining-day":"0","retry-after":"172800"}})});
  const r=await serveCached(req(),e,NOW);
  assert.equal(r.headers.get("retry-after"),"172800");
});

test("a daily limit without a daily balance cannot trigger a stop from a burst balance",async()=>{
  const e=env();
  await refreshSnapshot(e,{nowMs:NOW,fetcher:async()=>upstream(aircraft,{headers:{
    "x-ratelimit-limit-day":"500","x-ratelimit-remaining":"0"}})});
  const q=await readQuota(e);
  assert.equal(q.provider.limit,500);
  assert.equal(q.provider.remaining,null);
  assert.equal(q.retrySource,null);
});

test("keyed staging normalizes a pasted header and rejects additional header lines",async()=>{
  for(const key of ['  test-key-not-real\n','X-API-Key: "test-key-not-real"']){
    const e=env({ADSB_API_KEY:key});
    const result=await refreshSnapshot(e,{nowMs:NOW,fetcher:async(url,{headers})=>{
      assert.equal(url,"https://api.adsb.lol/v2/mil");
      assert.equal(headers["x-api-key"],"test-key-not-real");
      return upstream(aircraft);
    }});
    assert.equal(result.status,"OK");
  }
  for(const key of ["         ","test-key-not-real\r\nOther: value"]){
    const result=await refreshSnapshot(env({ADSB_API_KEY:key}),{nowMs:NOW,fetcher:()=>assert.fail()});
    assert.equal(result.status,"DISABLED_OR_UNAUTHORIZED");
  }
});
test("401 is isolated, redacted, metered and backed off until scheduled recovery",async()=>{
  const e=env();let calls=0;
  const fetcher=async()=>{calls++;return upstream("invalid api key test-key-not-real",{status:401});};
  let t=NOW;
  for(const minutes of [10,20,40,60]){
    assert.equal((await refreshSnapshot(e,{nowMs:t,fetcher})).status,"AUTH_REJECTED");
    const report=await (await serveCached(req("/health"),e,t)).json();
    assert.equal(report.authReason,"INVALID");
    assert.equal(report.quota.unauthorized,calls);
    assert.equal(report.quota.rateLimited,0);
    assert.equal(report.quota.retrySource,"AUTH_BACKOFF");
    const miss=await serveCached(req(),e,t);
    assert.equal(miss.status,503);
    assert.equal((await miss.json()).code,"UPSTREAM_AUTH_REJECTED");
    assert.doesNotMatch(JSON.stringify([...e.ADSB_CACHE.map,...Object.entries(report)]),/test-key-not-real/);
    t+=minutes*60000;
    assert.equal((await refreshSnapshot(e,{nowMs:t-1,fetcher})).status,"COOLDOWN");
  }
  assert.equal(calls,4);
  await refreshSnapshot(e,{nowMs:t,fetcher:async()=>upstream({...aircraft,now:t/1000})});
  const report=await (await serveCached(req("/health"),e,t)).json();
  assert.equal(report.health,"OK");assert.equal(report.authReason,null);
  assert.equal((await serveCached(req(),e,t)).status,200);
});
test("401 never shortens a longer provider deadline",async()=>{
  const e=env();
  await refreshSnapshot(e,{nowMs:NOW,fetcher:async()=>upstream("expired",{status:401,headers:{"retry-after":"7200"}})});
  const d=await (await serveCached(req("/health"),e,NOW)).json();
  assert.equal(d.retryAfterSeconds,7200);assert.equal(d.quota.retrySource,"RETRY_AFTER");
});

test("72h telemetry distinguishes transport failures, skipped ticks and scheduled recovery",async()=>{
  const e=env();
  const run=(offset,fetcher)=>refreshSnapshot(e,{nowMs:NOW+offset,fetcher});
  const health=async offset=>(await serveCached(req('/health'),e,NOW+offset)).json();
  assert.equal((await run(0,async()=>{throw Error("private-fixture")})).status,"NETWORK_ERROR");
  assert.equal((await run(299999,async()=>assert.fail())).status,"COOLDOWN");
  assert.equal((await run(300000,async()=>{throw new DOMException("private-fixture","TimeoutError")})).status,"UPSTREAM_TIMEOUT");
  const data={...aircraft,now:NOW/1000+600};
  assert.equal((await run(600000,async()=>upstream(data))).status,"OK");
  const m=(await health(600000)).stability;
  assert.deepEqual(m.counts,{NETWORK_ERROR:1,UPSTREAM_TIMEOUT:1,OK:1});
  assert.equal(m.recoveries,1);
  assert.equal(m.attempts,3);
  assert.equal(m.failures,2);
  assert.equal(m.gaps,0);
  assert.equal(e.ADSB_CACHE.puts.length,7);
  assert.doesNotMatch(JSON.stringify(m),/private-fixture|TEST01|abc123/);
  assert.deepEqual((await (await serveCached(req(),e,NOW+600000)).json()).stability,m);
  assert.equal((await health(72*3600000)).stability.attempts,2);
  assert.equal((await health(72*3600000+600000)).stability,null);
});

test("snapshot write failure remains distinguishable from provider failure",async()=>{
  const e=env(),kv=e.ADSB_CACHE;
  kv.put=async(k,...rest)=>{
    if(k===SNAPSHOT_KEY)throw Error("write failed");
    return KV.prototype.put.call(kv,k,...rest);
  };
  await assert.rejects(refreshSnapshot(e,{nowMs:NOW,fetcher:async()=>upstream(aircraft)}));
  const body=await (await serveCached(req('/health'),e,NOW)).json();
  assert.equal(body.code,"INTERNAL_STORAGE");
  assert.equal(body.stability.failures,1);
  assert.equal(body.stability.recent[0].http,200);
});
