const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const classifier=require("../aircraft-classifier.js");
const geo=require("../adsb-staging-geo.js");
const t0=Date.parse("2026-12-11T09:30:17.057Z");
const plane=(hex,t,lat,lon)=>({hex,t,lat,lon,dbFlags:1,seen_pos:4});
function payload(ts,ac=[]){return {source:"adsb.lol",live:false,
  observation:"DELAYED_CACHED_PUBLIC_ADSB",
  snapshotAt:new Date(ts).toISOString(),snapshotAgeSeconds:30,
  ac,total:ac.length};}
const AWACS=plane("abc123","E3A",54.71,20.51);
const ISR=plane("abc124","R135",54.74,20.55);
test("haversine and coarse regional assignment are deterministic and non-overlapping",()=>{
  assert.equal(geo.nearestZone({lat:54.71,lon:20.51})?.id,"kaliningrad");
  assert.equal(geo.nearestZone({lat:57.47,lon:18.49})?.id,"gotland");
  assert.equal(geo.nearestZone({lat:59.65,lon:25.5})?.id,"gulf");
  assert.equal(geo.nearestZone({lat:69,lon:22})?.id,"highnorth");
  assert.equal(geo.nearestZone({lat:65,lon:10}),null);
  assert.ok(geo.distanceKm(AWACS,ISR)<100);
  const items=[AWACS,ISR,plane("abc125","C17",57.47,18.49),
    plane("abc126","P8A",59.65,25.5),
    plane("abc127","F16",69,22),plane("abc128","A400",65,10),
    {hex:"cccccc",lat:54.72,lon:20.52,dbFlags:0,t:"B738",flight:"SAS123"}];
  const sample=geo.snapshot(payload(t0,items),classifier);
  assert.equal(sample.zones.kaliningrad.military,2);
  assert.equal(sample.zones.gotland.military,1);
  assert.equal(sample.zones.gulf.military,1);
  assert.equal(sample.zones.highnorth.military,1);
  assert.equal(sample.outside,1);
  assert.equal(Object.values(sample.zones).reduce((n,z)=>n+z.military,0)+sample.outside,6);
  assert.deepEqual(sample.zones.kaliningrad.pairs[0].roles,["AWACS","ISR"]);
});
test("co-visibility needs two snapshots, distinct roles, same aircraft pair, and 100km proximity",()=>{
  const a=geo.snapshot(payload(t0,[AWACS,ISR]),classifier);
  const b=geo.snapshot(payload(t0+300000,[AWACS,ISR]),classifier);
  assert.deepEqual(geo.repeatingPairs(null,b,"kaliningrad"),[]);
  assert.deepEqual(geo.repeatingPairs(a,b,"kaliningrad"),[["AWACS","ISR"]]);
  const c=geo.snapshot(payload(t0+300000,[AWACS,plane("abc124","R135",56.0,20.51)]),classifier);
  assert.equal(c.zones.kaliningrad.military,2);
  assert.equal(c.zones.kaliningrad.pairs.length,0);
  assert.deepEqual(geo.repeatingPairs(a,c,"kaliningrad"),[]);
  assert.deepEqual(geo.repeatingPairs(a,geo.snapshot(payload(t0+20*60000,[AWACS,ISR]),classifier),"kaliningrad"),[]);
  const newPair=geo.snapshot(payload(t0+300000,[AWACS,plane("deadbe","R135",54.74,20.55)]),classifier);
  assert.deepEqual(geo.repeatingPairs(a,newPair,"kaliningrad"),[]);
});
test("source freshness validation and missing data never become quiet-status evidence",()=>{
  assert.throws(()=>geo.snapshot({...payload(t0,[AWACS]),snapshotAgeSeconds:650},classifier),/stale/);
  assert.throws(()=>geo.snapshot({...payload(t0,[AWACS]),live:true},classifier),/stale/);
  assert.throws(()=>geo.snapshot({...payload(t0,[AWACS]),ac:null},classifier),/stale/);
  assert.equal(geo.assess([],t0)[0].state,"NO_SAMPLES");
  assert.equal(geo.assess([],t0)[0].visible,null);
});
test("distinct snapshot history deduplicates, rejects replay and prunes history",()=>{
  const a=geo.snapshot(payload(t0,[AWACS]),classifier);
  const once=geo.append([],a,t0+60000);
  assert.equal(once.added,true);
  assert.equal(geo.append(once.history,a,t0+90000).reason,"duplicate");
  const b=geo.snapshot(payload(t0+300000,[AWACS,ISR]),classifier);
  const twice=geo.append(once.history,b,t0+360000);
  assert.equal(twice.added,true);
  assert.equal(geo.append(twice.history,a,t0+360000).reason,"out_of_order");
  assert.equal(geo.append(twice.history,a,t0+25*3600000).reason,"invalid");
  assert.equal(geo.historyClean(twice.history,t0+25*3600000).length,0);
});
test("regional observed-count deviation requires a densely measured local baseline",()=>{
  let h=[];
  for(let i=0;i<15;i++){
    const s=geo.snapshot(payload(t0+i*300000,[]),classifier);
    h=geo.append(h,s,t0+i*300000+30000).history;
  }
  const last=geo.snapshot(payload(t0+15*300000,[
    AWACS,ISR,plane("abc125","C17",54.7,20.5)
  ]),classifier);
  h=geo.append(h,last,t0+15*300000+30000).history;
  const result=geo.assess(h,t0+15*300000+30000);
  assert.equal(result.find(x=>x.id==="kaliningrad").state,"VISIBLE_COUNT_ABOVE_REFERENCE");
  assert.equal(result.find(x=>x.id==="kaliningrad").baseline.sampleCount,15);
  assert.equal(result.find(x=>x.id==="gotland").state,"MEASURED_REFERENCE_AVAILABLE");
  let sparse=[];
  for(let i=0;i<2;i++){
    const s=geo.snapshot(payload(t0+i*2*3600000,i?[AWACS,ISR,plane("abc125","C17",54.7,20.5)]:[]),classifier);
    sparse=geo.append(sparse,s,t0+i*2*3600000+30000).history;
  }
  assert.equal(geo.assess(sparse,t0+2*3600000+30000)[0].state,"INSUFFICIENT_BASELINE");
});
test("safe local history only saves coarse zone counts, pair ids and no coordinates",()=>{
  const sample=geo.snapshot(payload(t0,[AWACS,ISR]),classifier);
  assert.equal(geo.validSample(sample,t0+60000),true);
  const serialized=JSON.stringify(sample);
  assert.doesNotMatch(serialized,/"lat":|"lon":|"track":|"alt_baro":/);
  assert.doesNotMatch(serialized,/"flight":|"r":/);
  const kv=new Map();
  const storage={
    getItem:key=>kv.get(key)||null,
    setItem(key,value){kv.set(key,value);return true;}
  };
  storage.setItem(geo.HISTORY_KEY,JSON.stringify([sample]));
  assert.equal(geo.readHistory(storage,t0+60000).length,1);
  storage.setItem(geo.HISTORY_KEY,"{broken");
  assert.deepEqual(geo.readHistory(storage,t0+60000),[]);
});
test("browser staging-only integration has no fallback, no extra upstream calls, no aircraft alerts",()=>{
  const html=fs.readFileSync(path.join(__dirname,"..","index.html"),"utf8");
  assert.match(html,/<script src="adsb-staging-geo\.js"><\/script>/);
  assert.match(html,/id="adsbGeoCard" hidden/);
  assert.match(html,/ADSB_STAGING_MODE&&window\.NordicWatchADSBCoarseGeo/);
  assert.match(html,/adsbGeoPanel\?\.render\(j\)/);
  assert.match(html,/adsbGeoPanel\?\.failure\(lastErr\)/);
  assert.match(html,/if\(!ADSB_STAGING_MODE\)\{[\s\S]*?saveHistorySnapshot\(rawAircraft\)/);
  assert.match(html,/}\s*else\{\s*await evaluateAlerts\(rawAircraft\)/);
  assert.match(html,/ADSB_STAGING_MODE\?\["https:\/\/nordicwatch-adsb-cache-staging\.rospiggen\.workers\.dev\/mil"\]/);
});
test("NW-TC-001 Kaliningrad · historical transport visibility, stable total",()=>{
  let h=[];
  for(let i=0;i<16;i++){
    const ts=t0+i*300000,s=geo.snapshot(payload(ts),classifier);
    Object.assign(s.zones.kaliningrad,{military:3,roles:i===15?{TRANSPORT:3}:{OTHER:3}});
    h=geo.append(h,s,ts+30000).history;
  }
  const read=rows=>geo.assess(rows,t0+15*300000+30000).find(z=>z.id==="kaliningrad");
  assert.equal(read(h).delta,0);
  assert.equal(read(h).transportAboveReference,true);
  assert.equal(read(h.slice(-5)).transportAboveReference,null);
});
