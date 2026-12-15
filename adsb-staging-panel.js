/* NordicWatch ADS-B staging display. Opt-in via ?adsbStaging=1.
 * Display-only: no direct upstream calls, no keys, no changes to alert engine rules.
 * Last-24h local browser history: sampled visibility, NOT aircraft flight history.
 */
(function(root,factory){
  const api=factory();
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  root.NordicWatchADSBStagingPanel=api;
})(typeof globalThis!=="undefined"?globalThis:this,function(){
  "use strict";
  const ROLES=["AWACS","TANKER","ISR","SIGINT","EW","ASW","MARITIME_PATROL","FIGHTER","TRANSPORT","HELICOPTER","OTHER"];
  const SPECIAL_ROLES=new Set(["AWACS","ISR","SIGINT","EW","ASW","MARITIME_PATROL","TANKER"]);
  const MAX_AGE_SECONDS=600;
  const SOURCE="adsb.lol";
  const HISTORY_KEY="NORDICWATCH_ADSB_STAGING_SNAPSHOT_HISTORY_V1";
  const HISTORY_WINDOW_MS=24*60*60*1000;
  const MAX_HISTORY_SAMPLES=300;
  const MAX_IDENTITIES_PER_SAMPLE=150;
  const readableRole=role=>({
    AWACS:"AWACS / AEW",TANKER:"Tanker",ISR:"ISR / SIGINT",
    SIGINT:"SIGINT",EW:"Electronic warfare",ASW:"Maritime patrol / ASW",
    MARITIME_PATROL:"Maritime patrol",FIGHTER:"Fighter",
    TRANSPORT:"Transport",HELICOPTER:"Helicopter",OTHER:"Other / role unknown"
  }[role]||role);
  // Only an explicit cache code identifies the failing component. A generic
  // gateway status cannot establish whether the provider or KV failed.
  function quotaLabel(q) {
    const count=x=>Number.isSafeInteger(x)&&x>=0;
    if(!count(q?.requests)||!Number.isFinite(Date.parse(q?.observedSince)))
      return "ADS-B quota · daily limit unknown · awaiting first metered request";
    const p=q.provider;
    const daily=p?.window==="DAY" && count(p.limit) && p.limit>0;
    const limit=daily?"daily limit "+p.limit:"daily limit unknown";
    const reported=count(p?.limit)&&p.limit>0?
      (daily?"":" · unspecified window "+p.limit)+(count(p.remaining)?" · "+p.remaining+" remaining":"")+
      (p.status==="WARNING"?" · warning ≥70%":p.status==="HIGH"?" · usage ≥90%":""):"";
    const volume=count(q.decodedBytes)?" · "+(q.decodedBytes/1000000).toFixed(2)+" MB decoded":"";
    const missing=count(q.unmeasured)&&q.unmeasured?" · "+q.unmeasured+" unmeasured":"";
    const stop=q.retrySource==="DAILY_SAFETY_STOP"?" · daily safety pause":"";
    return "ADS-B quota · "+limit+reported+stop+". Staging since "+
      new Date(q.observedSince).toLocaleString()+" (up to 24 h) · "+q.requests+" requests"+
      (count(q.rateLimited)?" · "+q.rateLimited+" rate limited":"")+volume+missing+
      (Number.isFinite(Date.parse(q.lastAttemptAt))?" · last attempt "+new Date(q.lastAttemptAt).toLocaleString():"");
  }
  class SourceError extends Error {
    constructor(message,quota){super(message);this.quota=quota;}
  }
  function createReader(request=fetch,now=Date.now){
    let retryAt=0,quota=null,reason="Cache unavailable";
    return async function read(url){
      if(now()<retryAt)throw new SourceError(reason+" · Cooldown until "+new Date(retryAt).toISOString(),quota);
      const response=await request(url,{cache:"no-store",signal:AbortSignal.timeout(9000)});
      const body=await response.json().catch(()=>null);
      quota=body?.quota;
      const code=body?.error?.code??body?.code??body?.error;
      const header=response.headers.get("Retry-After");
      const seconds=body?.retryAfterSeconds;
      const deadline=/^\d+$/.test(header)?now()+Number(header)*1000:Date.parse(header);
      const candidates=[deadline,Date.parse(body?.cooldownUntil),
        Number.isFinite(seconds)&&seconds>0?now()+seconds*1000:0];
      if(response.status===429||code==="COOLDOWN")candidates.push(now()+60000);
      retryAt=Math.max(0,...candidates.filter(t=>Number.isFinite(+new Date(t))));
      const cooling=retryAt>now();
      if(!response.ok||code||cooling||body?.degraded||body?.ok===false){
        reason="Cache unavailable";
        if(["KV_ERROR","KV_READ_FAILED","KV_WRITE_FAILED","KV_QUOTA_EXCEEDED","INTERNAL_STORAGE"].includes(code))
          reason="Internal storage error";
        else if(code==="QUOTA_PAUSED")reason="Provider quota safety pause";
        else if(code==="UPSTREAM_RATE_LIMITED")reason="Provider rate limited (429)";
        else if(code==="UPSTREAM_AUTH_REJECTED"||body?.upstreamStatus===401)reason="Provider authentication rejected (401)";
        else if(["UPSTREAM_ERROR","UPSTREAM_TIMEOUT","UPSTREAM_HTTP_ERROR"].includes(code))
          reason="Upstream error";
        else if(response.status===429)reason="Rate limited";
        else if(["STALE_POSITIONS","STALE_SNAPSHOT"].includes(body?.status))reason="Cached observation expired";
        throw new SourceError(reason+" (HTTP "+response.status+")"+(cooling?" · Cooldown until "+new Date(retryAt).toISOString():""),quota);
      }
      if(!body||body.test===true||body.demo===true||body.mock===true||body.synthetic===true||
         now()-Date.parse(body.snapshotAt)>MAX_AGE_SECONDS*1000)
        throw new SourceError("Invalid, test or stale cache response");
      return body;
    };
  }
  function summarise(payload,classifier){
    if(!payload||payload.source!==SOURCE||payload.live!==false||
       payload.observation!=="DELAYED_CACHED_PUBLIC_ADSB"||
       !Array.isArray(payload.ac))throw new Error("Unverified staging ADS-B payload");
    const timestamp=Date.parse(payload.snapshotAt||"");
    const age=payload.snapshotAgeSeconds;
    if(!Number.isFinite(timestamp)||!Number.isFinite(age)||age<0||age>MAX_AGE_SECONDS)
      throw new Error("Staging ADS-B snapshot stale or undated");
    if(!classifier||typeof classifier.classifyAircraft!=="function")
      throw new Error("Central aircraft classifier unavailable");
    const categories={};
    const identitySet=new Set();
    let military=0,other=0;
    for(const a of payload.ac){
      if(!Number.isFinite(a?.lat)||!Number.isFinite(a?.lon)||Math.abs(a.lat)>90||Math.abs(a.lon)>180)
        throw new Error("Invalid staging position");
      const classification=classifier.classifyAircraft(a);
      if(classification.base==="MILITARY"){
        military++;
        const role=ROLES.includes(classification.role)?classification.role:"OTHER";
        categories[role]=(categories[role]||0)+1;
      }else other++;
      const identity=String(a.hex||a.r||a.flight||"").trim().toUpperCase();
      if(identity)identitySet.add(identity);
    }
    const roles=ROLES.filter(role=>categories[role]>0).map(role=>({
      role,label:readableRole(role),count:categories[role]
    }));
    return {
      snapshotAt:payload.snapshotAt, snapshotAgeSeconds:age,
      observed:payload.ac.length,military,nonMilitary:other,
      roles,identities:[...identitySet].sort(),source:SOURCE,
      coverage:"CACHED ADS-B · PARTIAL SENSOR COVERAGE"
    };
  }
  function changeSince(previous,current){
    if(!previous||previous.snapshotAt===current.snapshotAt)return null;
    const before=new Set(previous.identities),after=new Set(current.identities);
    return {
      countDelta:current.military-previous.military,
      newlyVisible:[...after].filter(id=>!before.has(id)).length,
      noLongerVisible:[...before].filter(id=>!after.has(id)).length
    };
  }
  function labelDelta(delta){
    if(!delta)return "Not yet measured";
    const n=delta.countDelta;
    return (n>0?"+":"")+n+" compared with prior distinct snapshot";
  }
  function asSample(summary){
    const ts=Date.parse(summary?.snapshotAt||"");
    if(!Number.isFinite(ts)||!Number.isFinite(summary?.military)||
       !Number.isFinite(summary?.observed) || summary.military<0 || summary.observed<0)
      throw new Error("Invalid ADS-B staging history sample");
    const identities=(summary.identities||[]).filter(v=>typeof v==="string"&&
      /^[A-Z0-9+_-]{1,30}$/.test(v)).slice(0,MAX_IDENTITIES_PER_SAMPLE);
    const roles=Object.fromEntries((summary.roles||[]).filter(item=>
      ROLES.includes(item.role)&&Number.isInteger(item.count)&&item.count>=0&&item.count<=5000
    ).map(item=>[item.role,item.count]));
    return {snapshotAt:new Date(ts).toISOString(),ts,military:summary.military,
      observed:summary.observed,roles,identities};
  }
  function validSample(sample,nowMs){
    if(!sample||typeof sample!=="object"||!Number.isFinite(sample.ts)||
       sample.ts>nowMs+120000||sample.ts<=nowMs-HISTORY_WINDOW_MS||
       sample.snapshotAt!==new Date(sample.ts).toISOString()||
       !Number.isInteger(sample.military)||sample.military<0||sample.military>5000||
       !Number.isInteger(sample.observed)||sample.observed<0||sample.observed>5000||
       !Array.isArray(sample.identities)||sample.identities.length>MAX_IDENTITIES_PER_SAMPLE||
       !sample.identities.every(v=>typeof v==="string"&&/^[A-Z0-9+_-]{1,30}$/.test(v))||
       !sample.roles||typeof sample.roles!=="object"||Array.isArray(sample.roles))
      return false;
    return Object.entries(sample.roles).every(([role,count])=>
      ROLES.includes(role)&&Number.isInteger(count)&&count>=0&&count<=5000);
  }
  function normalizeHistory(value,nowMs=Date.now()){
    const candidates=Array.isArray(value)?value:[];
    const valid=candidates.filter(item=>validSample(item,nowMs)).sort((a,b)=>a.ts-b.ts);
    const unique=new Map(valid.map(item=>[item.snapshotAt,item]));
    return [...unique.values()].slice(-MAX_HISTORY_SAMPLES);
  }
  function readHistory(storage,nowMs=Date.now()){
    if(!storage||typeof storage.getItem!=="function")return [];
    try{
      const data=storage.getItem(HISTORY_KEY);
      return normalizeHistory(data?JSON.parse(data):[],nowMs);
    }catch{return [];}
  }
  function addHistory(history,summary,nowMs=Date.now()){
    const existing=normalizeHistory(history,nowMs);
    const sample=asSample(summary);
    if(sample.ts>nowMs+120000 || sample.ts<=nowMs-HISTORY_WINDOW_MS)
      return {history:existing,added:false,reason:"out_of_window"};
    const last=existing.at(-1);
    // Re-reads of the same KV snapshot are NOT independent observations.
    // Out-of-order edge/cache responses must not rewrite our baseline.
    if(last && sample.ts<=last.ts)
      return {history:existing,added:false,reason:sample.ts===last.ts?"duplicate":"out_of_order"};
    return {history:normalizeHistory([...existing,sample],nowMs),added:true,reason:"new_snapshot"};
  }
  function mean(items){return items.reduce((sum,item)=>sum+item.military,0)/items.length;}
  function spanMinutes(items){
    return items.length>1?(items.at(-1).ts-items[0].ts)/60000:0;
  }
  function historyStats(history,nowMs=Date.now()){
    const samples=normalizeHistory(history,nowMs);
    if(!samples.length)return {sampleCount:0,spanMinutes:0,coverage:"NONE",
      minimum:null,maximum:null,mean:null,previousHourComparison:null,multiRoleCandidate:null};
    const counts=samples.map(s=>s.military);
    const recent=samples.filter(s=>s.ts>nowMs-3600000 && s.ts<=nowMs);
    const prior=samples.filter(s=>s.ts>nowMs-7200000 && s.ts<=nowMs-3600000);
    // Comparison only after both hours have enough time coverage. We do not
    // imply that a sparse ADS-B series provides a representative hour mean.
    const enough=(arr)=>arr.length>=6&&spanMinutes(arr)>=30;
    const previousHourComparison=enough(recent)&&enough(prior)?
      {recentMean:+mean(recent).toFixed(1),priorMean:+mean(prior).toFixed(1),
        delta:+(mean(recent)-mean(prior)).toFixed(1),
        recentSamples:recent.length,priorSamples:prior.length}:null;
    const last=samples.at(-1),previous=samples.at(-2);
    const roles=ROLES.filter(role=>SPECIAL_ROLES.has(role)&&last.roles[role]>0);
    // Repeated visibility of types across consecutive samples is only a
    // correlation CANDIDATE. A 54–71N, 5–32E bounding box is far too large to
    // establish a common air package without track-level proximity evidence.
    const multiRoleCandidate=previous && last.ts-previous.ts<=15*60000 &&
       roles.length>=2 && roles.filter(role=>previous.roles[role]>0).length>=2
      ?{roles:roles.filter(role=>previous.roles[role]>0),snapshots:2}:null;
    return {sampleCount:samples.length,spanMinutes:spanMinutes(samples),
      coverage:"PARTIAL_ADSB",minimum:Math.min(...counts),maximum:Math.max(...counts),
      mean:+mean(samples).toFixed(1),previousHourComparison,multiRoleCandidate};
  }
  const formatSpan=minutes=>minutes<60?Math.round(minutes)+" min":
    (minutes/60).toFixed(1)+" h";
  function createPanel(container,classifier,options={}){
    if(!container)throw new Error("Staging panel container unavailable");
    container.hidden=false;
    const storage=options.storage||null,now=options.now||Date.now;
    let history=readHistory(storage,now());
    let lastChange=history.length>=2?changeSince(history.at(-2),history.at(-1)):null;
    const state=container.querySelector("[data-adsb-stage-status]");
    const count=container.querySelector("[data-adsb-stage-count]");
    const roleList=container.querySelector("[data-adsb-stage-roles]");
    const time=container.querySelector("[data-adsb-stage-time]");
    const change=container.querySelector("[data-adsb-stage-delta]");
    // Add optional history fields without requiring a second index.html ZIP
    // download for those already running the staging preview locally.
    function ensureField(attr){
      const existing=container.querySelector("["+attr+"]");
      if(existing)return existing;
      if(typeof document==="undefined"||!container.appendChild)return null;
      const el=document.createElement("div");
      el.className="meta";el.style.marginTop="8px";
      el.setAttribute(attr,"");
      container.appendChild(el);
      return el;
    }
    const quotaLine=ensureField("data-adsb-stage-quota");
    const historyLine=ensureField("data-adsb-stage-history");
    const trendLine=ensureField("data-adsb-stage-trend");
    const patternLine=ensureField("data-adsb-stage-pattern");
    let persistence=storage?"unknown":"session-only";
    function status(message){if(state)state.textContent=message;}
    status("Waiting for verified cached snapshot");
    function setText(el,text){if(el)el.textContent=text;}
    return {
      render(payload){
        try {
          const next=summarise(payload,classifier);
          setText(quotaLine,quotaLabel(payload.quota));
          const result=addHistory(history,next,now());
          if(result.reason==="out_of_order"||result.reason==="out_of_window")
            throw new Error("Out-of-order or untrusted cached staging timestamp");
          history=result.history;
          if(result.added){
            lastChange=history.length>=2?changeSince(history.at(-2),history.at(-1)):null;
            if(storage&&typeof storage.setItem==="function"){
              try{
                persistence=storage.setItem(HISTORY_KEY,JSON.stringify(history))===true?
                  "saved on this device":"session-only (storage unavailable)";
              }catch{persistence="session-only (storage unavailable)";}
            }
          }
          const stats=historyStats(history,now());
          status(next.coverage+(result.reason==="out_of_order"?" · out-of-order snapshot ignored":""));
          setText(count,String(next.military)+" military / "+String(next.observed)+" visible");
          setText(time,"Snapshot: "+new Date(next.snapshotAt).toLocaleString()+
            " · "+Math.round(next.snapshotAgeSeconds)+"s old");
          setText(change,"Visible count Δ: "+labelDelta(lastChange)+
            (lastChange?" · newly visible "+lastChange.newlyVisible+
            " / absent from next snapshot "+lastChange.noLongerVisible:"")+
            ". ADS-B changes are not confirmed takeoffs or landings.");
          setText(roleList,next.roles.length?
            next.roles.map(item=>item.label+": "+item.count).join(" · "):
            "No positively classified military aircraft currently visible.");
          setText(historyLine,stats.sampleCount?
            "LOCAL HISTORY · "+stats.sampleCount+" distinct snapshots over "+
              formatSpan(stats.spanMinutes)+" (rolling 24 h, partial coverage). "+
              "Observed military min "+stats.minimum+" / max "+stats.maximum+
              " / mean "+stats.mean+". "+persistence+".":
            "LOCAL HISTORY · Awaiting first verified snapshot.");
          setText(trendLine,stats.previousHourComparison?
            "1-HOUR COMPARISON · mean "+stats.previousHourComparison.recentMean+
              " now vs "+stats.previousHourComparison.priorMean+
              " prior hour (Δ "+(stats.previousHourComparison.delta>=0?"+":"")+
              stats.previousHourComparison.delta+"). Counts of visible aircraft, not flight activity.":
            "1-HOUR COMPARISON · Collecting baseline; two adequately sampled hours required.");
          setText(patternLine,stats.multiRoleCandidate?
            "OBSERVATION ONLY · Repeated multi-role visibility: "+
              stats.multiRoleCandidate.roles.map(readableRole).join(" + ")+
              " over two snapshots. NOT a confirmed coordinated air package.":
            "MULTI-ROLE CORRELATION · No repeated multi-role candidate confirmed in cached observations.");
          return next;
        }catch(error){this.failure(error);return null;}
      },
      failure(error){
        setText(quotaLine,error instanceof SourceError?quotaLabel(error.quota):"ADS-B quota · monitoring unavailable");
        status("UNAVAILABLE / DEGRADED · No current verified snapshot");
        setText(time,"Source health: "+(error instanceof SourceError?error.message:"Unavailable or unverified response"));
        setText(count,"—");
        setText(change,"Current change detection unavailable; no inference of quiet conditions.");
        setText(roleList,"No verified current observation.");
        setText(historyLine,"Previously saved local history retained · not proof of current conditions.");
        setText(trendLine,"Current trend unavailable until the feed recovers.");
        setText(patternLine,"No current multi-role assessment.");
      }
    };
  }
  return Object.freeze({HISTORY_KEY,HISTORY_WINDOW_MS,MAX_HISTORY_SAMPLES,
    quotaLabel,createReader,summarise,changeSince,asSample,normalizeHistory,readHistory,addHistory,historyStats,createPanel});
});
