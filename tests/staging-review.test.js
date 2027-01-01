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
test('GNSS requires satellite context and Baltic exercise titles require regional context',()=>{
  const {titleMatch}=require('../staging-review.js');
  for(const s of ['information manipulation and interference','restriktiv ätstörning','driftstörningar i tågtrafiken'])assert.equal(titleMatch(6,s),false);
  for(const s of ['GNSS monitoring','GPS-störningar','Satellitnavigering','GPS signal loss'])assert.equal(titleMatch(6,s),true);
  assert.equal(titleMatch(4,'Baltic economic review'),false);
  assert.equal(titleMatch(4,'Naval exercise in the Baltic'),true);
});
test('publication index validates origin, dates, duplicates, age, tab policy and manual separation',()=>{
  const {publications}=require('../staging-review.js');
  const doc={id:'HE1138',date:'2026-12-16',title:'GNSS'};
  const rows=[doc,doc,{...doc,id:'HE1140',test:true},{...doc,id:'../unsafe'},{...doc,id:'HE1141',date:'2026-12-18'}];
  const feed={stage:'evidence-staging',sources:{se:{status:'OK',success:now,rows,count:rows.length,stale:false}}};
  const get=(data=feed,at=now,allow=()=>true)=>publications(data,at,allow).articles;
  assert.equal(get().length,1);
  assert.equal(get()[0].url,'https://data.riksdagen.se/dokument/HE1138.html');
  assert.equal(get(feed,now+7200001)[0].stale,true);
  assert.equal(get(feed,now+86400001).length,0);
  assert.equal(get({...feed,synthetic:true}).length,0);
  assert.equal(get({...feed,stage:'other'}).length,0);
  assert.equal(get(feed,now,()=>false).length,0);
  assert.match(review([{origin:'Example',kind:'Publication only'}]),/^Unknown/);
});
test('GlobalEye procurement timing, shared access, delivery and operational readiness are independent',()=>{
  const {milestoneState:state,titleMatch,validStep}=require('../staging-review.js');
  assert.ok(titleMatch(8,'Dutch GlobalEye procurement'));
  const rows=[['signature',''],['payment','2026'],['delivery','2031'],['access','2028']].map(([step,year])=>({step,year,kind:'Planned'}));
  assert.ok(rows.every(validStep));
  assert.equal(state(rows,'signature'),'Planned · completion unknown');
  assert.match(state(rows,'payment'),/Planned · 2026/);
  for(const step of ['payment','signature','access','training','delivery']){
    rows.push({step,kind:'Official confirmation',year:''});
    assert.equal(state(rows,'ioc'),'Unknown');
    assert.equal(state(rows,'pool'),'Unknown');
    if(step!=='delivery')assert.match(state(rows,'delivery'),/Planned · 2031/);
  }
  rows.push({step:'ioc',kind:'Publication only',year:''});
  assert.equal(state(rows,'ioc'),'Unknown');
  rows.push({step:'ioc',kind:'Official confirmation',year:''});
  assert.match(state(rows,'ioc'),/Reported completion/);
  rows.push({step:'ioc',kind:'Official denial',year:''});
  assert.equal(state(rows,'ioc'),'Conflicting reports');
  assert.match(state(rows,'delivery'),/Reported completion/);
  assert.equal(state(rows,'pool'),'Unknown');
  assert.ok(!validStep({step:'payment',kind:'Official confirmation',year:'2031'}));
});
test('morning brief includes infrastructure topics without changing review questions',()=>{
  const {briefMatch}=require('../staging-review.js');
  assert.ok(briefMatch('AI- och cybersäkerhet'));
  assert.ok(briefMatch('European defence readiness'));
  assert.ok(!briefMatch('European travel VAT'));
});
test('dated council and Norwegian updates remain outside timed claims and stale sources drop out',()=>{
  const {briefSources}=require('../staging-review.js');
  const feed=(id,title)=>({status:'OK',success:now,stale:false,count:1,rows:[{id,title,date:'2026-12-16'}]});
  const data={stage:'evidence-staging',sources:{council:feed('2026/12/16/security','Energy security'),no:feed('123','Beredskap'),prop:feed('HE031','Energy security')}};
  const get=at=>briefSources(data,at,()=>true);
  assert.equal(get(now).recent,0);
  assert.equal(get(now).items.length,2);
  assert.equal(get(now+7200001).count,0);
  data.sources.council.rows[0].id='2026/12/15/security';
  assert.equal(get(now).count,2);
});
test('group same numbered sanctions package across sources without conflating different rounds',()=>{
 const {briefSources,briefMatch}=require('../staging-review.js');
 assert.equal(briefMatch('En mer uavhengig prosess for valg'),false);
 assert.equal(briefMatch('Report on UAVs'),true);
 const feed=(id,title,date)=>({status:'OK',success:now,stale:false,count:1,rows:[{id,title,date}]});
 const sources={eu:feed('ip_26_11','EU adopts 22nd package of sanctions against Russia',new Date(now-60000).toISOString()),
  council:feed('2026/12/16/package','22nd package of sanctions targets Russia','2026-12-16')};
 const get=()=>briefSources({stage:'evidence-staging',sources},now,()=>true);
 assert.equal(get().latest.related[0].publisher,'Council of the EU');
 assert.equal(get().items.length,0);
 sources.council.rows[0].title='23rd package of sanctions targets Russia';
 assert.equal(get().latest.related.length,0);
 assert.equal(get().items.length,1);
});
