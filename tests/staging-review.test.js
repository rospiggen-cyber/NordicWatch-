const test=require('node:test'),assert=require('node:assert/strict');
const {review,compare,valid,active}=require('../staging-review.js');
const now=Date.parse('2026-12-17T08:00Z');
const a={date:'2026-12-15',hours:24,total:10000,hit:420};
const b={...a,date:'2026-12-16',hit:510};
test('partial-day, small, missing, invalid and nonconsecutive GNSS samples cannot yield a trend',()=>{
  assert.match(compare(a,b,now),/\+0.90 percentage points/);
  assert.match(compare(b,{date:'2026-12-17',hours:8,total:40,hit:12},now),/Partial day.*Insufficient sample.*Trend withheld.*30.0%/);
  for(const delta of [{hours:22},{hit:20,total:40},{total:0},{hit:-1},{hours:null},{date:'2026-12-17'},{date:a.date}]){
    assert.doesNotMatch(compare(a,{...b,...delta},now),/percentage points/);
  }
  assert.match(compare(b,{...b,date:'2026-12-17'},now),/Partial day/);
});
test('basing evidence, reposts and contradictions stay reviewable without confirmation by inference',()=>{
  const rows=['Image or video','Historical expectation','Capability record'].map(kind=>({kind,origin:'Fixture'}));
  assert.match(review(rows),/1 named origin.*claim unresolved/);
  assert.match(review([]),/^Unknown/);
  assert.match(review([...rows,{origin:'A',kind:'Official confirmation'},{origin:'B',kind:'Official denial'}]),/^Conflicting reports/);
});
test('manual records require dated public references and expire for editing after 24 hours',()=>{
  const r={date:'2026-12-15',origin:'Fixture',link:'https://example.org/doc',note:'Test only',kind:'Observation'};
  assert.ok(valid(r,now));
  for(const link of ['javascript:alert(1)','https://example.org/?token=test','https://user@example.org/','https://example.org/#fragment'])assert.ok(!valid({...r,link},now));
  assert.ok(!valid({...r,date:'2026-12-18'},now));
  assert.ok(active({start:now},now+86400000-1));
  assert.ok(!active({start:now},now+86400000));
});
test('built staging ISR score and eligibility do not change with nearby roles',t=>{
  const fs=require('node:fs'),path=require('node:path');
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'nw44-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const site=path.join(dir,'site');
  require('node:child_process').execFileSync(process.execPath,['tools/build-staging.mjs',site]);
  const sm=require(path.join(site,'special-mission-analysis.js'));
  const rc={lat:54.71,lon:20.51,specialMission:true,role:'ISR',platformName:'RC-135W'};
  const base=sm.assess(rc,[rc],x=>x,null);
  const close=sm.assess(rc,[rc,...['FIGHTER','TANKER','AWACS'].map(role=>({...rc,role}))],x=>x,null);
  assert.equal(base.score,close.score);
  assert.equal(base.eligible,close.eligible);
  assert.match(close.inference,/Support unknown/);
});
