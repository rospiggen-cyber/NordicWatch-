const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const classifier=require("../aircraft-classifier.js");
const panel=require("../adsb-staging-panel.js");
const payload=(snapshotAt="2026-12-11T09:35:17.057Z",ac=[
  {hex:"3f717c",flight:"PRIMR51",r:"54+49",t:"A400",dbFlags:1,lat:54.845,lon:7.007,seen_pos:20},
  {hex:"33fca3",flight:"IAM3181",r:"MM62345",t:"GLF6",dbFlags:1,lat:54.25,lon:9.15,seen_pos:21}
])=>({source:"adsb.lol",live:false,observation:"DELAYED_CACHED_PUBLIC_ADSB",
  snapshotAt,snapshotAgeSeconds:120,ac,total:ac.length});
test("real-shape cached ADS-B observations are classified with NordicWatchAircraft",()=>{
  const result=panel.summarise(payload(),classifier);
  assert.equal(result.observed,2);
  assert.equal(result.military,2);
  assert.equal(result.nonMilitary,0);
  assert.equal(result.roles.find(r=>r.role==="TRANSPORT")?.count,1);
  assert.equal(result.roles.find(r=>r.role==="OTHER")?.count,1);
});
test("delta is only between distinct snapshots, not 30-second re-reads",()=>{
  const first=panel.summarise(payload(),classifier);
  const same=panel.summarise(payload(),classifier);
  assert.equal(panel.changeSince(first,same),null);
  const next=panel.summarise(payload("2026-12-11T09:40:17.057Z",[
    {hex:"3f717c",t:"A400",dbFlags:1,lat:55,lon:7,seen_pos:3},
    {hex:"abcd01",t:"E3A",dbFlags:1,lat:57,lon:11,seen_pos:3},
    {hex:"abcd02",t:"A400",dbFlags:1,lat:58,lon:12,seen_pos:3}
  ]),classifier);
  assert.deepEqual(panel.changeSince(first,next),{countDelta:1,newlyVisible:2,noLongerVisible:1});
  assert.equal(next.roles.find(r=>r.role==="AWACS")?.count,1);
});
test("unknown/invalid stale and unverified snapshots are not accepted as live",()=>{
  assert.throws(()=>panel.summarise({...payload(),snapshotAgeSeconds:601},classifier),/stale/);
  assert.throws(()=>panel.summarise({...payload(),live:true},classifier),/Unverified/);
  assert.throws(()=>panel.summarise({...payload(),source:"somewhere-else"},classifier),/Unverified/);
  assert.throws(()=>panel.summarise({...payload(),snapshotAt:"broken"},classifier),/stale/);
  assert.throws(()=>panel.summarise({...payload(),ac:null},classifier),/Unverified/);
});
test("optional staging code is gated; default existing live URLs remain",()=>{
  const html=fs.readFileSync(path.join(__dirname,"..","index.html"),"utf8");
  assert.match(html,/<script src="adsb-staging-panel\.js"><\/script>/);
  assert.match(html,/get\("adsbStaging"\)==="1"/);
  assert.match(html,/ADSB_STAGING_MODE\?\["https:\/\/nordicwatch-adsb-cache-staging\.rospiggen\.workers\.dev\/mil"\]/);
  assert.match(html,/:\[proxy,"https:\/\/api\.adsb\.lol\/v2\/mil"\]/);
  assert.match(html,/}\s*else\{\s*await evaluateAlerts\(rawAircraft\)/);
  assert.match(html,/id="brandVersion">NORDIC OSINT SITUATIONAL AWARENESS · v1\.2/);
  assert.match(html,/id="snapshotBanner">LIVE SNAPSHOT/);
  assert.match(html,/id="militaryLayerLabel">Live military/);
  assert.match(html,/id="activityIndexLabel">Activity index/);
  assert.match(html,/if\(ADSB_STAGING_MODE\)\{[\s\S]*?document\.title="NordicWatch v1\.2 · ADS-B STAGING"/);
  assert.match(html,/document\.getElementById\("snapshotBanner"\)\.textContent="ADS-B STAGING · CACHED 5-MIN SNAPSHOTS · PARTIAL SENSOR COVERAGE"/);
  assert.match(html,/document\.getElementById\("militaryLayerLabel"\)\.textContent="Cached military ✈"/);
  assert.match(html,/document\.getElementById\("activityIndexLabel"\)\.textContent="Activity index \(experimental\)"/);

});

test("rolling history stores distinct snapshots and ignores repeated / out-of-order reads",()=>{
  const t0=Date.parse("2026-12-11T09:35:17.057Z");
  const a=panel.summarise(payload(new Date(t0).toISOString()),classifier);
  const once=panel.addHistory([],a,t0+60000);
  assert.equal(once.added,true);
  assert.equal(once.history.length,1);
  const twice=panel.addHistory(once.history,a,t0+120000);
  assert.equal(twice.added,false);
  assert.equal(twice.reason,"duplicate");
  assert.equal(twice.history.length,1);
  const future=panel.summarise(payload(new Date(t0+300000).toISOString(),
    [{hex:"abcd01",t:"E3A",dbFlags:1,lat:57,lon:12,seen_pos:1}]),classifier);
  const next=panel.addHistory(once.history,future,t0+360000);
  assert.equal(next.added,true);
  assert.deepEqual(panel.changeSince(next.history[0],next.history[1]),
    {countDelta:-1,newlyVisible:1,noLongerVisible:2});
  const older=panel.addHistory(next.history,a,t0+420000);
  assert.equal(older.reason,"out_of_order");
  assert.deepEqual(older.history,next.history);
});
test("history is bounded, prunes expired observations and rejects corrupt records",()=>{
  const now=Date.parse("2026-12-12T12:00:00Z");
  const mk=(offsetMinutes,military)=>({
    snapshotAt:new Date(now-offsetMinutes*60000).toISOString(),
    ts:now-offsetMinutes*60000,
    military,observed:military,roles:{TRANSPORT:military},
    identities:["ABC123"]
  });
  const input=[mk(1500,2),mk(1440,1),mk(30,3),mk(30,4),mk(5,5),
    {ts:now-60000,snapshotAt:"invalid",military:500,observed:500,roles:{},identities:[]}];
  const clean=panel.normalizeHistory(input,now);
  assert.equal(clean.length,2);
  assert.equal(clean[0].military,4);
  assert.equal(clean[1].military,5);
  const tooLate=panel.addHistory(clean,{snapshotAt:new Date(now-25*3600000).toISOString(),
    military:10,observed:10,roles:[],identities:[]},now);
  assert.equal(tooLate.reason,"out_of_window");
  assert.equal(tooLate.added,false);
});
test("baseline comparison requires measured coverage in both adjacent hours",()=>{
  const now=Date.parse("2026-12-11T12:00:00Z");
  const mk=(minutes,military)=>({
    snapshotAt:new Date(now-minutes*60000).toISOString(),ts:now-minutes*60000,
    military,observed:military,roles:{TRANSPORT:military},identities:["ABC123"]
  });
  const recent=[55,45,35,25,15,5].map(m=>mk(m,5));
  const prior=[115,105,95,85,75,65].map(m=>mk(m,2));
  const stats=panel.historyStats([...prior,...recent],now);
  assert.deepEqual(stats.previousHourComparison,{
    recentMean:5,priorMean:2,delta:3,recentSamples:6,priorSamples:6
  });
  assert.equal(panel.historyStats(recent,now).previousHourComparison,null);
});
test("repeated co-visibility is only a potential multi-role signal",()=>{
  const t0=Date.parse("2026-12-11T09:35:00Z");
  const ac=[
    {hex:"aaa123",t:"E3A",dbFlags:1,lat:59,lon:18,seen_pos:2},
    {hex:"bbb234",t:"RC135W",dbFlags:1,lat:55,lon:9,seen_pos:3}
  ];
  const first=panel.summarise(payload(new Date(t0).toISOString(),ac),classifier);
  const second=panel.summarise(payload(new Date(t0+300000).toISOString(),ac),classifier);
  let samples=panel.addHistory([],first,t0+60000).history;
  assert.equal(panel.historyStats(samples,t0+60000).multiRoleCandidate,null);
  samples=panel.addHistory(samples,second,t0+360000).history;
  assert.deepEqual(panel.historyStats(samples,t0+360000).multiRoleCandidate,{
    roles:["AWACS","ISR"],snapshots:2
  });
  assert.equal(panel.historyStats([samples[0],{...samples[1],ts:samples[1].ts+20*60000,
    snapshotAt:new Date(samples[1].ts+20*60000).toISOString()}],
    t0+35*60000).multiRoleCandidate,null);
});
test("staging panel saves local browser history and survives a reload without extra KV reads",()=>{
  const origDocument=global.document;
  const makeContainer=()=>{
    const refs=new Map(["status","count","roles","time","delta"].map(name=>
      ["[data-adsb-stage-"+name+"]",{textContent:""}]));
    return {
      hidden:true,
      querySelector(key){return refs.get(key)||null;},
      appendChild(el){refs.set("["+el.attr+"]",el);},
      get(key){return refs.get("[data-adsb-stage-"+key+"]")?.textContent;}
    };
  };
  global.document={createElement(){return {textContent:"",className:"",style:{},
    setAttribute(name){this.attr=name;}};}};
  try{
    const kv=new Map();let writes=0;
    const store={
      getItem:key=>kv.get(key)||null,
      setItem(key,value){writes++;kv.set(key,value);return true;}
    };
    const t0=Date.parse("2026-12-11T09:35:17.057Z");
    const a=payload(new Date(t0).toISOString());
    const container=makeContainer();
    const ui=panel.createPanel(container,classifier,{storage:store,now:()=>t0+60000});
    assert.equal(container.hidden,false);
    ui.render(a);ui.render(a);
    assert.equal(writes,1,"30-second browser re-polls should not cause extra writes");
    assert.match(container.get("history"),/1 distinct snapshots/);
    const reloaded=makeContainer();
    const next=panel.createPanel(reloaded,classifier,{storage:store,now:()=>t0+360000});
    const b=payload(new Date(t0+300000).toISOString(),[
      {hex:"333aaa",t:"E3A",dbFlags:1,lat:58,lon:16,seen_pos:2}
    ]);
    next.render(b);
    assert.equal(writes,2);
    assert.match(reloaded.get("history"),/2 distinct snapshots/);
    assert.match(reloaded.get("delta"),/compared with prior distinct snapshot/);
    assert.match(reloaded.get("history"),/saved on this device/);
    next.failure(new Error("STALE_SNAPSHOT"));
    assert.match(reloaded.get("history"),/Previously saved local history retained/);
    assert.equal(writes,2);
  }finally{global.document=origDocument;}
});

test("staging rejects invalid history before publishing aircraft to the map and isolates production trails",()=>{
  const html=fs.readFileSync(path.join(__dirname,"..","index.html"),"utf8");
  const guard=html.indexOf('if(ADSB_STAGING_MODE&&(!adsbStagingPanel?.render(j)||!adsbGeoPanel?.render(j)))');
  const publish=html.indexOf('rawAircraft=aircraft.filter(nordic);airFeedStatus="AVAILABLE";',guard);
  assert.ok(guard>=0&&publish>guard,"both staging panels must accept a snapshot before map publication");
  assert.ok(html.includes('ADSB_STAGING_MODE&&airFeedStatus!=="AVAILABLE"?"feed unavailable"'));
  assert.ok(html.includes('if(ADSB_STAGING_MODE){loadMilitary();}else{initAircraftTrails().then(loadMilitary);}'));
  assert.ok(html.includes('trailWindow.value=ADSB_STAGING_MODE?"0":'));
  assert.ok(html.includes('Cached ADS-B observation · partial coverage · not live radar'));
  assert.ok(html.includes('STAGING · no verified current snapshot · map remains operational'));
});

test("staging layers distinguish data, reports, analysis and static context",()=>{
  const html=fs.readFileSync(path.join(__dirname,"..","index.html"),"utf8");
  for(const id of ["dataLayersHeading","eventLayersHeading","analysisLayersHeading"])
    assert.ok(html.includes('id="'+id+'"'));
  assert.ok(html.includes("Observed ≠ normal."));
  assert.ok(html.includes("Static / demo"));
  assert.ok(html.includes('classList.add("staging-ux")'));
  assert.ok(html.includes("demoToggle.checked=false;map.removeLayer(G.gps)"));
  assert.ok(html.includes("width:clamp(190px,22%,320px)"));
});

test("semantic scan cards never translate legacy scores into threat or measured baseline",()=>{
  const S=require("../scan-cards.js");
  const card={collectorId:"air-activity",score:100,priority:"HIGH",observationCount:11,health:{checked:true,ok:true,available:true}};
  const m=S.describe(card);
  assert.equal(m.metric,"11 aircraft observed");
  assert.equal(m.baseline,"Baseline not established");
  assert.equal(m.threat,"Not assessed");
  assert.equal(m.confidence,"Not assessed");
  assert.equal(m.source,"Operational");
  assert.equal(S.describe({...card,observationCount:0}).metric,"0 aircraft observed");
  assert.equal(S.describe({...card,observationCount:0,health:{checked:true,ok:true,available:false}}).metric,"No verified current count");
  assert.equal(S.describe({...card,health:{checked:false,ok:true,available:true}}).source,"Not checked");
  assert.equal(S.describe({...card,collectorId:"high-north"}).source,"Partial sources");
});

test("cache diagnostics require explicit provenance and never echo provider text",async()=>{
  for(const [code,label] of [["KV_WRITE_FAILED",/Internal storage/],["UPSTREAM_ERROR",/Upstream/],["fixture-private",/^Error: Cache unavailable \(HTTP 503\)$/]]){
    const read=panel.createReader(async()=>Response.json({code,message:"fixture-private"},{status:503}));
    await assert.rejects(read(),label);
  }
  for(const flag of ["mock","test","demo","synthetic"]){
    const read=panel.createReader(async()=>Response.json({...payload(),[flag]:true}),()=>Date.parse(payload().snapshotAt));
    await assert.rejects(read(),/test/);
  }
});

test("cache cooldown suppresses requests through Retry-After then allows recovery",async()=>{
  let now=Date.parse(payload().snapshotAt),calls=0;
  const read=panel.createReader(async()=>++calls===1?
    new Response("fixture-private",{status:429,headers:{"Retry-After":"120"}}):Response.json(payload()),()=>now);
  await assert.rejects(read(),/Rate limited.*Cooldown/);
  now+=119999;
  await assert.rejects(read(),/Cooldown/);
  assert.equal(calls,1);
  now++;
  assert.deepEqual(await read(),payload());
  now+=600001;
  await assert.rejects(read(),/stale/);
});

test("malformed position cannot turn a nonempty snapshot into verified zero",()=>{
  assert.throws(()=>panel.summarise(payload(undefined,[{lat:null,lon:9}]),classifier),/position/);
});

test("provider cooldown remains attributed across browser polls",async()=>{
  const now=Date.now();
  let calls=0;
  const read=panel.createReader(async()=>{
    calls++;
    return Response.json({code:"UPSTREAM_RATE_LIMITED",cooldownUntil:new Date(now+7200000).toISOString(),ac:[]},{status:503});
  },()=>now);
  for(let i=0;i<2;i++)await assert.rejects(read(),/Provider rate limited.*429.*Cooldown/);
  assert.equal(calls,1);
});

test("quota UI separates an unspecified provider window from a measured daily limit",()=>{
  assert.match(panel.quotaLabel(null),/daily limit unknown/);
  const q={observedSince:new Date().toISOString(),requests:2,rateLimited:1,provider:{window:"UNSPECIFIED",limit:60,remaining:2}};
  assert.match(panel.quotaLabel(q),/daily limit unknown.*unspecified window 60.*2 requests.*1 rate limited/);
  q.provider={window:"DAY",limit:1000,remaining:280,status:"WARNING"};
  assert.match(panel.quotaLabel(q),/daily limit 1000.*280 remaining.*warning/);
});
