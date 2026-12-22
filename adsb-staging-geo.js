/* NordicWatch geographic ADS-B observation context — STAGING ONLY.
 * No mission inference, no alerts, no direct ADSB.lol calls or aircraft tracks.
 * Each zone is coarse and each snapshot is delayed / partial coverage.
 */
(function(root,factory){
  const api=factory();
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  root.NordicWatchADSBCoarseGeo=api;
})(typeof globalThis!=="undefined"?globalThis:this,function(){
  "use strict";
  const SOURCE="adsb.lol";
  const HISTORY_KEY="NORDICWATCH_ADSB_STAGING_GEO_HISTORY_V1";
  const WINDOW_MS=24*3600000,MAX_SAMPLES=300,MAX_AGE_SECONDS=600;
  const PAIR_DISTANCE_KM=100,MAX_PAIRS=20,REPEAT_GAP_MS=15*60000;
  const ROLES=new Set(["AWACS","ISR","SIGINT","EW","ASW","MARITIME_PATROL","TANKER","FIGHTER","TRANSPORT","HELICOPTER","OTHER"]);
  const SPECIAL=new Set(["AWACS","ISR","SIGINT","EW","ASW","MARITIME_PATROL","TANKER","FIGHTER"]);
  const ZONES=Object.freeze([
    Object.freeze({id:"kaliningrad",name:"Kaliningrad / Baltijsk",lat:54.71,lon:20.51,radiusKm:165}),
    Object.freeze({id:"gotland",name:"Gotland / Central Baltic",lat:57.47,lon:18.49,radiusKm:170}),
    Object.freeze({id:"gulf",name:"Gulf of Finland",lat:59.65,lon:25.5,radiusKm:195}),
    Object.freeze({id:"highnorth",name:"High North (partial)",lat:69.0,lon:22.0,radiusKm:270})
  ]);
  const radians=x=>x*Math.PI/180;
  function distanceKm(a,b){
    const phi=radians(b.lat-a.lat),lambda=radians(b.lon-a.lon);
    const h=Math.sin(phi/2)**2+Math.cos(radians(a.lat))*Math.cos(radians(b.lat))*Math.sin(lambda/2)**2;
    return 6371*2*Math.atan2(Math.sqrt(Math.max(0,h)),Math.sqrt(Math.max(0,1-h)));
  }
  function nearestZone(a){
    let matched=null,best=Infinity;
    for(const z of ZONES){
      const d=distanceKm(a,z),ratio=d/z.radiusKm;
      if(ratio<=1 && ratio<best){matched=z;best=ratio;}
    }
    return matched;
  }
  const hex=a=>/^[0-9a-f]{6}$/i.test(String(a?.hex||"").trim())?
    String(a.hex).trim().toUpperCase():null;
  const freshSchema=p=>p&&p.source===SOURCE&&p.live===false&&
    p.observation==="DELAYED_CACHED_PUBLIC_ADSB"&&Array.isArray(p.ac)&&
    p.ac.length<=5000&&Number.isFinite(Date.parse(p.snapshotAt||""))&&
    Number.isFinite(p.snapshotAgeSeconds)&&p.snapshotAgeSeconds>=0&&
    p.snapshotAgeSeconds<=MAX_AGE_SECONDS;
  function snapshot(payload,classifier){
    if(!freshSchema(payload))throw new Error("Missing or stale verified cached ADS-B snapshot");
    if(!classifier||typeof classifier.classifyAircraft!=="function")
      throw new Error("Central military classifier unavailable");
    const ts=Date.parse(payload.snapshotAt),records={};
    for(const z of ZONES) records[z.id]={military:0,roles:{},pairs:[]};
    const byZone=Object.fromEntries(ZONES.map(z=>[z.id,[]]));
    let outside=0;
    for(const item of payload.ac){
      if(!item||!Number.isFinite(item.lat)||!Number.isFinite(item.lon)||
         item.lat < -90||item.lat>90||item.lon < -180||item.lon>180)continue;
      const cls=classifier.classifyAircraft(item);
      if(cls.base!=="MILITARY")continue;
      const z=nearestZone(item);
      if(!z){outside++;continue;}
      const role=ROLES.has(cls.role)?cls.role:"OTHER";
      records[z.id].military++;
      records[z.id].roles[role]=(records[z.id].roles[role]||0)+1;
      const id=hex(item);
      if(id)byZone[z.id].push({id,role,lat:item.lat,lon:item.lon});
    }
    for(const z of ZONES){
      const items=byZone[z.id],pairs=[];
      for(let i=0;i<items.length;i++){
        for(let j=i+1;j<items.length;j++){
          const a=items[i],b=items[j];
          if(a.id===b.id||a.role===b.role||!SPECIAL.has(a.role)||!SPECIAL.has(b.role))continue;
          if(distanceKm(a,b)>PAIR_DISTANCE_KM)continue;
          pairs.push({key:[a.id,b.id].sort().join(":"),roles:[a.role,b.role].sort()});
        }
      }
      const unique=new Map(pairs.map(p=>[p.key,p]));
      records[z.id].pairs=[...unique.values()].slice(0,MAX_PAIRS);
    }
    return {snapshotAt:new Date(ts).toISOString(),ts,zones:records,outside,
      coverage:"CACHED ADS-B / PARTIAL SENSOR COVERAGE"};
  }
  function validZone(z){
    if(!z||!Number.isInteger(z.military)||z.military<0||z.military>5000||
      !z.roles||typeof z.roles!=="object"||Array.isArray(z.roles)||
      !Object.entries(z.roles).every(([role,n])=>ROLES.has(role)&&Number.isInteger(n)&&n>=0&&n<=5000)||
      !Array.isArray(z.pairs)||z.pairs.length>MAX_PAIRS)return false;
    return z.pairs.every(p=>p&&/^[A-F0-9]{6}:[A-F0-9]{6}$/.test(p.key)&&
      Array.isArray(p.roles)&&p.roles.length===2&&
      p.roles.every(x=>SPECIAL.has(x)));
  }
  function validSample(s,nowMs){
    return !!s&&typeof s==="object"&&Number.isFinite(s.ts)&&
      s.ts<=nowMs+120000&&s.ts>nowMs-WINDOW_MS&&
      s.snapshotAt===new Date(s.ts).toISOString()&&
      Number.isInteger(s.outside)&&s.outside>=0&&s.outside<=5000&&
      !!s.zones&&typeof s.zones==="object"&&
      ZONES.every(z=>validZone(s.zones[z.id]));
  }
  function historyClean(h,nowMs=Date.now()){
    const valid=(Array.isArray(h)?h:[]).filter(s=>validSample(s,nowMs)).sort((a,b)=>a.ts-b.ts);
    const unique=new Map(valid.map(s=>[s.ts,s]));
    return [...unique.values()].slice(-MAX_SAMPLES);
  }
  function readHistory(storage,nowMs=Date.now()){
    try{
      const data=storage?.getItem?.(HISTORY_KEY);
      return historyClean(data?JSON.parse(data):[],nowMs);
    }catch{return [];}
  }
  function append(history,sample,nowMs=Date.now()){
    const prior=historyClean(history,nowMs);
    if(!validSample(sample,nowMs))return {history:prior,added:false,reason:"invalid"};
    const last=prior.at(-1);
    if(last && sample.ts<=last.ts)
      return {history:prior,added:false,reason:last.ts===sample.ts?"duplicate":"out_of_order"};
    return {history:historyClean([...prior,sample],nowMs),added:true,reason:"new_snapshot"};
  }
  function transport(z){
    return Object.values(z.roles).reduce((a,b)=>a+b,0)===z.military?(z.roles.TRANSPORT||0):null;
  }
  function baseline(prior,zoneId,nowMs){
    const recent=prior.filter(s=>s.ts>=nowMs-6*3600000&&s.ts<=nowMs);
    const span=recent.length>=2?recent.at(-1).ts-recent[0].ts:0;
    let maxGap=0;
    for(let i=1;i<recent.length;i++)maxGap=Math.max(maxGap,recent[i].ts-recent[i-1].ts);
    // One long sparse period must NOT be represented as a six-hour baseline.
    if(recent.length<12||span<60*60000||maxGap>20*60000)return null;
    const mean=recent.reduce((n,s)=>n+s.zones[zoneId].military,0)/recent.length;
    const counts=recent.map(s=>transport(s.zones[zoneId]));
    const averageTransport=counts.includes(null)?null:counts.reduce((a,b)=>a+b,0)/counts.length;
    return {averageTransport,sampleCount:recent.length,spanMinutes:Math.round(span/60000),
      averageVisible:+mean.toFixed(1),coverage:"MEASURED_PARTIAL_ADSB"};
  }
  function repeatingPairs(previous,last,id){
    if(!previous||!last||last.ts-previous.ts<=0||last.ts-previous.ts>REPEAT_GAP_MS)return [];
    const earlier=new Map(previous.zones[id].pairs.map(p=>[p.key,p]));
    return last.zones[id].pairs.filter(p=>{
      const match=earlier.get(p.key);
      return match && match.roles.join(",")===p.roles.join(",");
    }).slice(0,MAX_PAIRS).map(p=>p.roles);
  }
  function assess(history,nowMs=Date.now()){
    const rows=historyClean(history,nowMs),last=rows.at(-1),previous=rows.at(-2);
    return ZONES.map(z=>{
      if(!last)return {id:z.id,name:z.name,state:"NO_SAMPLES",visible:null,
        baseline:null,delta:null,roles:[],proximityCandidate:[]};
      const current=last.zones[z.id];
      const reference=baseline(rows.slice(0,-1),z.id,nowMs);
      const delta=previous?current.military-previous.zones[z.id].military:null;
      const pairs=repeatingPairs(previous,last,z.id);
      // A descriptive *visibility* deviation, never an alert, threat score or
      // confirmed air package. It depends on incomplete ADS-B receiver coverage.
      const higher=reference&&current.military>=3&&
        current.military-reference.averageVisible>=2&&
        current.military>=2*Math.max(1,reference.averageVisible);
      return {id:z.id,name:z.name,state:higher?"VISIBLE_COUNT_ABOVE_REFERENCE":
        reference?"MEASURED_REFERENCE_AVAILABLE":"INSUFFICIENT_BASELINE",
        transportAboveReference:reference?.averageTransport==null||transport(current)==null?null:
          transport(current)>=3&&transport(current)-reference.averageTransport>=2&&
          transport(current)>=2*Math.max(1,reference.averageTransport),
        visible:current.military,delta,
        roles:Object.entries(current.roles).sort((a,b)=>b[1]-a[1]),
        baseline:reference,proximityCandidate:pairs};
    });
  }
  function createPanel(container,classifier,options={}){
    if(!container)throw new Error("Geographic staging panel container missing");
    container.hidden=false;
    const storage=options.storage||null,now=options.now||Date.now;
    let history=readHistory(storage,now());
    const status=container.querySelector("[data-adsb-geo-status]");
    const rowsEl=container.querySelector("[data-adsb-geo-rows]");
    const footer=container.querySelector("[data-adsb-geo-footer]");
    const write=(node,value)=>{if(node)node.textContent=value;};
    function empty(){if(rowsEl?.replaceChildren)rowsEl.replaceChildren();}
    function failure(error){
      write(status,"DEGRADED / NO VERIFIED CURRENT ZONE SNAPSHOT");
      empty();
      write(footer,"History retained for review, not current activity.");
    }
    write(status,"Waiting for cached observation");
    return {render(payload){
      try{
        const sample=snapshot(payload,classifier),result=append(history,sample,now());
        if(result.reason==="invalid"||result.reason==="out_of_order")
          throw new Error("Stale, out-of-order or invalid staging observation");
        history=result.history;
        if(result.added){
          try{storage?.setItem?.(HISTORY_KEY,JSON.stringify(history));}catch{/* optional history */}
        }
        const diagnostics=assess(history,now());
        write(status,"REGIONAL CONTEXT · "+new Date(sample.snapshotAt).toLocaleTimeString()+
          " · "+Math.round(payload.snapshotAgeSeconds)+"s old · "+history.length+
          " stored local snapshots");
        empty();
        if(rowsEl && typeof document!=="undefined"){
          for(const row of diagnostics){
            const entry=document.createElement("div");
            entry.className="adsb-geo-row";
            const head=document.createElement("strong");
            head.textContent=row.name+" · "+row.visible+" visible";
            const sub=document.createElement("div");sub.className="meta";
            const roles=row.roles.length?row.roles.map(([name,count])=>name+" "+count).join(" · "):"No visible military aircraft in this partial feed";
            sub.textContent=roles+" · Δ "+(row.delta===null?"n/a":(row.delta>=0?"+":"")+row.delta);
            const ref=document.createElement("div");ref.className="meta";
            ref.textContent=row.baseline?
              "Measured local reference: "+row.baseline.averageVisible+
                " visible ("+row.baseline.sampleCount+" samples / "+
                row.baseline.spanMinutes+" min)"+
                (row.transportAboveReference?" · Transport visibility above local reference (partial coverage)":"")+
                (row.state==="VISIBLE_COUNT_ABOVE_REFERENCE"?
                " · ABOVE OBSERVED REFERENCE (not a threat alert)":""):
              "Reference: insufficient time coverage";
            entry.append(head,sub,ref);
            if(row.proximityCandidate.length){
              const note=document.createElement("div");note.className="meta";
              note.textContent="Repeated <=100 km co-visibility of complementary roles in two snapshots. Proximity candidate only; NOT a coordinated air package.";
              entry.append(note);
            }
            rowsEl.append(entry);
          }
        }
        write(footer,"Coarse geographic zones; one aircraft is assigned to at most one zone. "+
          "Outside these zones: "+sample.outside+" visible military tracks. "+
          "Local history is not backfilled while this page is closed. No alerts or missions inferred.");
        return diagnostics;
      }catch(error){failure(error);return null;}
    },failure};
  }
  return Object.freeze({ZONES,HISTORY_KEY,MAX_SAMPLES,WINDOW_MS,PAIR_DISTANCE_KM,
    distanceKm,nearestZone,snapshot,validSample,historyClean,readHistory,
    append,baseline,repeatingPairs,assess,createPanel});
});
