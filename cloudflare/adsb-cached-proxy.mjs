/**
 * NordicWatch — cached ADSB.lol military aircraft proxy, STAGING ONLY.
 *
 * Scheduled collector is disabled by default, requires an approved provider
 * agreement, a separate API key and a dedicated KV binding.
 * Browser requests NEVER contact upstream or refresh the cache.
 * Do NOT deploy to production without a separate review and explicit approval.
 */
export const SNAPSHOT_KEY = "adsb:nordic-mil:v1:snapshot";
export const HEALTH_KEY = "adsb:nordic-mil:v1:health";
export const GATE_KEY = "adsb:nordic-mil:v1:gate";
const MIN_POLL_MS = 5 * 60_000;
export const UPSTREAM = "https://api.adsb.lol/v2/mil";
export const STALE_SECONDS = 600; // 5-minute cron, maximum 10-minute observation age.
const MAX_BYTES = 6_000_000;
const FIELDS = ["hex","flight","r","t","desc","ownOp","operator","alt_baro",
 "alt_geom","gs","track","baro_rate","geom_rate","squawk","category",
 "dbFlags","nav_qnh","seen","seen_pos","lat","lon"];

const stringField = (v) => typeof v === "string" ? v.replace(/[\u0000-\u001F\u007F]/g, "").slice(0, 160) : null;
const finiteNumber = (v) => typeof v === "number" && Number.isFinite(v) ? v : null;
const epochSeconds = (nowMs) => Math.floor(nowMs / 1000);

function json(payload, status=200) {
  return new Response(JSON.stringify(payload), {status, headers:{
    "content-type":"application/json; charset=utf-8",
    "cache-control":"no-store",
    "x-content-type-options":"nosniff",
    "access-control-allow-origin":"*",
    "access-control-expose-headers":"Retry-After",
    ...(payload.retryAfterSeconds ? {"retry-after":String(payload.retryAfterSeconds)} : {})
  }});
}

function validPosition(a) {
  return a && finiteNumber(a.lat) !== null && finiteNumber(a.lon) !== null &&
    a.lat >= -90 && a.lat <= 90 && a.lon >= -180 && a.lon <= 180;
}
function insideNordic(a) {
  return a.lat >= 54 && a.lat <= 71 && a.lon >= 5 && a.lon <= 32;
}
function validSeen(v) {
  return finiteNumber(v) !== null && v >= 0 && v <= 7200;
}
function aircraftSubset(a) {
  const out = {};
  for (const k of FIELDS) {
    if (!(k in a)) continue;
    const v = a[k];
    if (typeof v === "string") out[k] = stringField(v);
    else if (finiteNumber(v) !== null) out[k] = v;
  }
  // Only keep observations with an independently usable position age.
  return out;
}

export function normalizeSnapshot(data, nowMs=Date.now()) {
  if (!data || !Array.isArray(data.ac) || data.ac.length > 10000) throw new Error("INVALID_SCHEMA");
  if (data.mock || data.test || data.demo || data.synthetic || data.error || data.ok===false)
    throw new Error("INVALID_SOURCE");
  const sourceMs = data.now >= 1e12 ? data.now : data.now*1000;
  if (!Number.isFinite(data.now) || sourceMs > nowMs+30000 || nowMs-sourceMs > STALE_SECONDS*1000)
    throw new Error("INVALID_SOURCE_TIME");
  if (data.ac.length && !data.ac.some(a=>validPosition(a) && validSeen(a.seen_pos)))
    throw new Error("NO_VALID_POSITIONS");
  const filtered = data.ac.filter(a => validPosition(a) && insideNordic(a) && validSeen(a.seen_pos));
  return {
    version:1, snapshotAt:new Date(Math.min(sourceMs,nowMs)).toISOString(),
    sourceTime:finiteNumber(data.now) !== null ? data.now : null,
    sourceTotal:data.ac.length, ac: filtered.slice(0, 5000).map(aircraftSubset)
  };
}

// Accept the documented raw value or a pasted x-api-key header. Never
// forward extra headers, use a query parameter or fall back to anonymous.
function credential(value) {
  if(typeof value!=="string"||/[\r\n]/.test(value.trim()))return null;
  let key=value.trim().replace(/^x-api-key:[ \t]*/i,"");
  if(/^("[^"]+"|'[^']+')$/.test(key))key=key.slice(1,-1);
  return /^[\x21-\x7e]{8,}$/.test(key)?key:null;
}

// Only fixed categories may leave this function, even if an error echoes a key.
async function authReason(response) {
  const unknown="REJECTED";
  const reader=response.body?.getReader();
  if(!reader)return unknown;
  try {
    const {value}=await reader.read();
    if(!value||value.length>4096)return unknown;
    const text=new TextDecoder().decode(value).toLowerCase();
    if(/expired|expiration/.test(text))return "EXPIRED";
    if(/revoked|disabled|suspended/.test(text))return "DISABLED";
    if(/missing (?:api[ _-]?)?key|no api key|key (?:is )?required/.test(text))return "MISSING";
    if(/invalid (?:api[ _-]?)?key|key (?:is )?invalid|key not found|unknown api key/.test(text))return "INVALID";
    return unknown;
  } catch {return unknown;}
  finally {await reader.cancel().catch(()=>{});}
}

function enabled(env) {
  return env.ADSB_ENVIRONMENT==="staging" && env.ADSB_AUTH_MODE!=="public-staging" &&
    env.ADSB_CACHE_ENABLED === "true" &&
    env.ADSB_PROVIDER_APPROVED === "true" &&
    credential(env.ADSB_API_KEY)!==null &&
    !!env.ADSB_CACHE;
}

// A valid Retry-After can be an HTTP date or any nonnegative number of seconds.
// Never shorten a provider deadline to fit the KV retention period.
const DAY=86400000;
export function retryDeadline(value,nowMs) {
  const raw=value?.trim()||"";
  const until=/^\d+$/.test(raw)?nowMs+Number(raw)*1000:
    /GMT$/i.test(raw)?Date.parse(raw):NaN;
  if(!Number.isFinite(until) || until<nowMs)return nowMs+DAY;
  return Math.max(nowMs+MIN_POLL_MS,until);
}
// One entry per attempted scheduled fetch. Persist in the existing gate write.
// Times are request start times. Bytes refer to decoded bodies actually read,
// never an estimate of the provider's billable traffic.
function startMeter(gate,nowMs) {
  const cutoff=nowMs-DAY;
  const samples=(gate?.meter?.samples||[]).filter(s=>s[0]>cutoff);
  if(samples.length>=DAY/MIN_POLL_MS)throw Error("INVALID_POLL_INTERVAL");
  samples.push([nowMs,null,null]);
  return {since:gate?.meter?.since??nowMs,samples,provider:null,retrySource:null};
}
function numberHeader(headers,name) {
  const value=headers.get(name);
  return /^\d{1,15}$/.test(value)?Number(value):null;
}
function providerWindow(headers) {
  // Never combine a daily limit with remaining requests for a shorter window.
  for(const suffix of ["-day","-24h","-daily",""]){
    for(const prefix of ["x-ratelimit-","ratelimit-"]){
      const limit=numberHeader(headers,prefix+"limit"+suffix);
      if(!limit)continue;
      const remaining=numberHeader(headers,prefix+"remaining"+suffix);
      const left=remaining!==null && remaining<=limit?remaining:null;
      const usage=left===null?null:100*(limit-left)/limit;
      return {window:suffix?"DAY":"UNSPECIFIED",limit,remaining:left,
        status:usage===null?"UNKNOWN":usage>=90?"HIGH":usage>=70?"WARNING":"OK"};
    }
  }
  return null;
}
function quotaSummary(meter,nowMs) {
  if(!meter)return {observedSince:null,requests:null,rateLimited:null,decodedBytes:null,provider:null};
  const rows=meter.samples.filter(s=>s[0]>nowMs-DAY);
  const measured=rows.filter(s=>s[2]!==null);
  return {observedSince:new Date(Math.max(meter.since,nowMs-DAY)).toISOString(),
    lastAttemptAt:new Date(meter.samples.at(-1)[0]).toISOString(),
    requests:rows.length,unauthorized:rows.filter(s=>s[1]===401).length,rateLimited:rows.filter(s=>s[1]===429).length,
    decodedBytes:measured.length?measured.reduce((sum,s)=>sum+s[2],0):null,
    unmeasured:rows.length-measured.length,provider:meter.provider,retrySource:meter.retrySource};
}

async function setHealth(env, state, nowMs, extra={}) {
  if (!env.ADSB_CACHE) return;
  await env.ADSB_CACHE.put(HEALTH_KEY,
    JSON.stringify({state, checkedAt:new Date(nowMs).toISOString(), ...extra}),
    {expirationTtl:86400+Math.ceil(((extra.nextAllowedAt??nowMs)-nowMs)/1000)});
}

// Bounded telemetry in the existing gate write. No payload, IDs or error strings.
const outcomes=new Set(["OK","NETWORK_ERROR","UPSTREAM_TIMEOUT","READ_FAILED","INTERNAL_STORAGE",
  "INVALID_PAYLOAD","TOO_LARGE","NOT_JSON","UNEXPECTED_REDIRECT","UPSTREAM_ERROR","RATE_LIMITED","AUTH_REJECTED"]);
function historyRows(gate,now){
  if(!Array.isArray(gate?.monitor))return [];
  return gate.monitor.slice(-864).filter(r=>Array.isArray(r)&&Number.isSafeInteger(r[0])&&
    r[0]>now-3*DAY&&r[0]<=now&&outcomes.has(r[1])&&
    (r[2]===null||Number.isInteger(r[2])&&r[2]>=100&&r[2]<=599));
}
function summary(rows,now){
  if(!rows.length)return null;
  const counts={};
  let recoveries=0,lastSuccess=null,gaps=0;
  for(const [i,[at,state]] of rows.entries()){
    counts[state]=(counts[state]||0)+1;
    if(i&&at-rows[i-1][0]>600000)gaps++;
    if(state==="OK"){
      lastSuccess=new Date(at).toISOString();
      if(i&&rows[i-1][1]!=="OK")recoveries++;
    }
  }
  if(now-rows.at(-1)[0]>600000)gaps++;
  return {windowHours:72,since:new Date(rows[0][0]).toISOString(),asOf:new Date(now).toISOString(),
    attempts:rows.length,successes:counts.OK||0,failures:rows.length-(counts.OK||0),
    counts,recoveries,lastSuccess,gaps,recent:rows.slice(-6).reverse().map(([at,state,http])=>
      ({at:new Date(at).toISOString(),state,http}))};
}

/** Refresh is callable ONLY from scheduled() and tests, never from an HTTP request. */
export async function refreshSnapshot(env, options={}) {
  let nowMs = options.nowMs ?? Date.now();
  if (!enabled(env)) return {status:"DISABLED_OR_UNAUTHORIZED"};
  const [gate,last]=await Promise.all([GATE_KEY,HEALTH_KEY].map(key=>env.ADSB_CACHE.get(key,"json")));
  if (gate && !Number.isFinite(gate.nextAllowedAt))throw Error("INVALID_GATE");
  const until=Math.max(gate?.nextAllowedAt??0,last?.nextAllowedAt??0);
  if (!Number.isFinite(until))throw Error("INVALID_GATE");
  // Cron may arrive just before a boundary. Wait out jitter, never shorten a gate.
  if(options.nowMs===undefined && until>nowMs && until-nowMs<=2000){
    await new Promise(resolve=>setTimeout(resolve,until-nowMs));
    nowMs=Date.now();
  }
  if (until>nowMs)return {status:"COOLDOWN",nextAllowedAt:new Date(until).toISOString()};
  const meter=startMeter(gate,nowMs);
  const sample=meter.samples.at(-1);
  const fetcher = options.fetcher || globalThis.fetch;
  let nextAllowedAt = nowMs + MIN_POLL_MS;
  const rows=historyRows(gate,nowMs);
  const signal=AbortSignal.timeout(22000);
  const timedOut=e=>signal.aborted||["AbortError","TimeoutError"].includes(e?.name);
  let outcome="INTERNAL_STORAGE";
  async function report(state,time,extra={}){
    await setHealth(env,state,time,{nextAllowedAt,...extra});
    outcome=state;
  }
  try {
    let response;
    try {
      response = await fetcher(UPSTREAM, {
        headers: {accept:"application/json", "x-api-key":credential(env.ADSB_API_KEY),"cache-control":"no-store"},
        redirect:"manual",
        signal
      });
    } catch(e) {
      await report(timedOut(e)?"UPSTREAM_TIMEOUT":"NETWORK_ERROR",nowMs);
      return {status:outcome};
    }
    sample[1]=response.status;
    meter.provider=providerWindow(response.headers);
    const retry=response.headers.get("retry-after");
    const receivedAt=options.nowMs??Date.now();
    if (!response.ok && (retry || response.status===429)){
      nextAllowedAt=retryDeadline(retry,receivedAt);
      meter.retrySource=/^\d+$/.test(retry)||(/GMT$/i.test(retry)&&Date.parse(retry)>=receivedAt)
        ?"RETRY_AFTER":"FALLBACK_24H";
    }
    // A confirmed daily window at 90% or more pauses this collector only.
    // Preserve any longer provider deadline. Do not guess a reset at midnight.
    if (meter.provider?.window==="DAY" && meter.provider.status==="HIGH" &&
        nextAllowedAt<receivedAt+DAY) {
      nextAllowedAt=receivedAt+DAY;
      meter.retrySource="DAILY_SAFETY_STOP";
    }
    if (response.status===401) {
      // One scheduled request only. Keep longer Retry-After or budget gates.
      let failures=1;
      for(let i=meter.samples.length-2;i>=0&&meter.samples[i][1]===401;i--)failures++;
      const pause=receivedAt+Math.min(60,10*2**Math.min(3,failures-1))*60000;
      if(pause>nextAllowedAt){nextAllowedAt=pause;meter.retrySource="AUTH_BACKOFF";}
      const reason=await authReason(response);
      await report("AUTH_REJECTED",nowMs,{httpStatus:401,nextAllowedAt,authReason:reason});
      return {status:"AUTH_REJECTED",httpStatus:401};
    }
    if (response.status===429) {
      await report("RATE_LIMITED",nowMs,{httpStatus:429,nextAllowedAt});
      return {status:"RATE_LIMITED",httpStatus:429};
    }
    if (response.status >= 300 && response.status < 400) {
      await report("UNEXPECTED_REDIRECT", nowMs, {httpStatus:response.status,nextAllowedAt});
      return {status:"UNEXPECTED_REDIRECT",httpStatus:response.status};
    }
    if (!response.ok) {
      await report("UPSTREAM_ERROR", nowMs, {httpStatus:response.status,nextAllowedAt});
      return {status:"UPSTREAM_ERROR",httpStatus:response.status};
    }
    const type = response.headers.get("content-type") || "";
    if (!/\bapplication\/(?:[\w.-]+\+)?json\b/i.test(type)) {
      await report("NOT_JSON", nowMs);
      return {status:"NOT_JSON"};
    }
    if (Number(response.headers.get("content-length")||0)>MAX_BYTES) {
      await report("TOO_LARGE", nowMs);
      return {status:"TOO_LARGE"};
    }
    let text;
    try {
      const bytes=await response.arrayBuffer();
      sample[2]=bytes.byteLength;
      if(bytes.byteLength<=MAX_BYTES)text=new TextDecoder().decode(bytes);
    }
    catch(e){await report(timedOut(e)?"UPSTREAM_TIMEOUT":"READ_FAILED",nowMs);return {status:outcome};}
    if (sample[2] > MAX_BYTES) {
      await report("TOO_LARGE", nowMs);
      return {status:"TOO_LARGE"};
    }
    let snapshot;
    try {snapshot=normalizeSnapshot(JSON.parse(text), nowMs);}
    catch {await report("INVALID_PAYLOAD", nowMs);return {status:"INVALID_PAYLOAD"};}
    snapshot.stability=summary([...rows,[nowMs,"OK",sample[1]]],nowMs);
    snapshot.quota=quotaSummary(meter,nowMs);
    await env.ADSB_CACHE.put(SNAPSHOT_KEY, JSON.stringify(snapshot), {expirationTtl:3600});
    await report("OK", nowMs, {nextAllowedAt,records:snapshot.ac.length, sourceTotal:snapshot.sourceTotal});
    return {status:"OK",records:snapshot.ac.length};
  } finally {
    rows.push([nowMs,outcome,sample[1]]);
    const expirationTtl=Math.ceil((nextAllowedAt-nowMs)/1000)+3*86400;
    await env.ADSB_CACHE.put(GATE_KEY,JSON.stringify({nextAllowedAt,meter,monitor:rows}),{expirationTtl});
  }
}

function ageSeconds(snapshot, nowMs) {
  const t=Date.parse(snapshot?.snapshotAt||"");
  if (!Number.isFinite(t) || t > nowMs + 30000) return null;
  return Math.max(0, Math.floor((nowMs-t)/1000));
}
function agedAirframe(a, age) {
  const out={...a};
  if (validSeen(a.seen)) out.seen = a.seen + age;
  if (validSeen(a.seen_pos)) out.seen_pos = a.seen_pos + age;
  return out;
}

async function diagnostics(env,nowMs) {
  if(!env.ADSB_CACHE)return {health:"NO_BINDING",code:"INTERNAL_STORAGE"};
  const [last,gate]=await Promise.all([HEALTH_KEY,GATE_KEY].map(key=>env.ADSB_CACHE.get(key,"json")));
  const stability=summary(historyRows(gate,nowMs),nowMs);
  const latest=stability?.recent[0];
  const storage=latest?.state==="INTERNAL_STORAGE"&&(!last||latest.at>=last.checkedAt);
  const health=storage?"INTERNAL_STORAGE":last?.state||"NO_RUN";
  const httpStatus=storage?latest.http:last?.httpStatus;
  const rateLimited=health==="RATE_LIMITED"||httpStatus===429;
  const until=Math.max(gate?.nextAllowedAt||0,last?.nextAllowedAt||0);
  const quota=quotaSummary(gate?.meter,nowMs);
  const stop=until>nowMs && quota.retrySource==="DAILY_SAFETY_STOP";
  const cooling=until>nowMs && (stop || rateLimited || !last || health!=="OK");
  const code=httpStatus===401?"UPSTREAM_AUTH_REJECTED":rateLimited?"UPSTREAM_RATE_LIMITED":health==="NO_RUN"||health==="OK"?null:"UPSTREAM_ERROR";
  const reason=last?.authReason;
  const authReason=httpStatus===401&&["MISSING","EXPIRED","DISABLED","INVALID","REJECTED"].includes(reason)?reason:null;
  return {diagnosticsVersion:"4.3",stability,quota,health,authReason,checkedAt:storage?latest.at:last?.checkedAt||null,upstreamStatus:httpStatus??null,
    code:storage?"INTERNAL_STORAGE":stop&&!rateLimited?"QUOTA_PAUSED":code,state:cooling?"COOLDOWN":health,
    cooldownUntil:cooling?new Date(until).toISOString():null,
    retryAfterSeconds:cooling?Math.ceil((until-nowMs)/1000):null};
}

export async function serveCached(request,env,nowMs=Date.now()) {
  try {return await respond(request,env,nowMs);}
  catch {return json({status:"UNAVAILABLE",code:"INTERNAL_STORAGE",snapshotAvailable:false},503);}
}

async function respond(request, env, nowMs) {
  const url = new URL(request.url);
  if (request.method === "OPTIONS") return new Response(null, {status:204, headers:{
    "access-control-allow-origin":"*",
    "access-control-allow-methods":"GET, OPTIONS",
    "access-control-allow-headers":"content-type"
  }});
  if (request.method !== "GET") return json({status:"METHOD_NOT_ALLOWED"},405);
  if (url.pathname !== "/" && url.pathname !== "/mil" && url.pathname !== "/health") {
    return json({status:"NOT_FOUND"},404);
  }
  if (url.pathname === "/health") {
    const details=await diagnostics(env,nowMs);
    const snapshot = env.ADSB_CACHE ? await env.ADSB_CACHE.get(SNAPSHOT_KEY,"json") : null;
    const age = ageSeconds(snapshot, nowMs);
    return json({service:"NordicWatch ADS-B cached staging",
      configured:enabled(env),authMode:"keyed",...details,
      snapshotAt:snapshot?.snapshotAt||null,
      snapshotAgeSeconds:age,
      snapshotAvailable:enabled(env) && age !== null && age <= STALE_SECONDS && Array.isArray(snapshot.ac),
      source:"adsb.lol",license:"ODbL-1.0"});
  }
  // Fail closed: never serve a snapshot unless access was explicitly approved.
  if (!enabled(env)) return json({status:"SOURCE_NOT_AUTHORIZED",ac:[]},503);
  const snapshot = await env.ADSB_CACHE.get(SNAPSHOT_KEY,"json");
  const age = ageSeconds(snapshot, nowMs);
  if (age === null) return json({status:"NO_VERIFIED_SNAPSHOT",ac:[],...await diagnostics(env,nowMs)},503);
  if (age > STALE_SECONDS) return json({status:"STALE_SNAPSHOT",ac:[],
    snapshotAt:snapshot.snapshotAt,snapshotAgeSeconds:age,...await diagnostics(env,nowMs)},503);
  if (!Array.isArray(snapshot.ac)) return json({status:"INVALID_CACHE",ac:[]},503);
  // Aging the positional metadata prevents repeatedly serving stale positions as fresh.
  const ac=snapshot.ac.map(a=>agedAirframe(a,age))
    .filter(a=>validSeen(a.seen_pos) && a.seen_pos <= STALE_SECONDS);
  if(snapshot.ac.length && !ac.length)
    return json({status:"STALE_POSITIONS",ac:[],...await diagnostics(env,nowMs)},503);
  return json({
    stability:snapshot.stability??null,quota:snapshot.quota??quotaSummary(null,nowMs),ac,now:epochSeconds(nowMs),total:ac.length,
    source:"adsb.lol",license:"ODbL-1.0",attributionUrl:"https://www.adsb.lol/",
    snapshotAt:snapshot.snapshotAt,snapshotAgeSeconds:age,
    observation:"DELAYED_CACHED_PUBLIC_ADSB",live:false
  });
}

export default {
  async fetch(request,env) {return serveCached(request,env);},
  async scheduled(_controller,env) {
    try {await refreshSnapshot(env);}
    catch {throw Error("STAGING_CACHE_STORAGE_FAILURE");}
  }
};
