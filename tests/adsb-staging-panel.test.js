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
