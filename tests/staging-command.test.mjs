import test from 'node:test';
import assert from 'node:assert/strict';
import command from '../staging-command.js';
test('workspace keeps only known module IDs and keeps a reachable shortcut',()=>{
 const ids=['changes','patterns','areas','confidence','latest'];
 assert.deepEqual(command.layout(null),{order:ids,off:[]});
 assert.deepEqual(command.layout({order:['patterns','unknown','patterns'],off:['confidence','confidence','bad']}),
   {order:['patterns','changes','areas','confidence','latest'],off:['confidence']});
 assert.deepEqual(command.layout({order:123,off:ids}),{order:ids,off:[]});
});
import ais from '../staging-ais.js';
test('situation links review, pattern and regional flags to current counts only',()=>{
 const now=Date.now(),sea={state:'Cached · partial',sampleAt:now,count:20};
 const history=[8,9,10,20].map((n,i)=>({n,at:now-(3-i)*600000,bins:[n,0,0,0,0,0,0],capped:false}));
 const review=ais.review(history,now);
 const {cards}=command.situation(now,null,null,sea,review);
 assert.match(cards.changes[0],/review/);
 assert.match(cards.changes[2].join(' '),/median 9/);
 assert.match(cards.patterns[0],/Rising/);
 assert.match(cards.areas[0],/Öresund/);
 assert.equal(cards.confidence[0],'Limited');
 history[3].capped=true;
 const capped=command.situation(now,null,null,sea,ais.review(history,now));
 assert.equal(capped.cards.changes[0],'Not assessable');
 assert.equal(capped.cards.patterns[0],'Not assessable');
 assert.equal(capped.cards.areas[0],'Review unavailable');
 assert.match(capped.cards.areas[1],/Öresund 20 of 20/);
 const stale=command.situation(now+1200001,null,null,sea,review);
 assert.equal(stale.cards.latest[0],'No current sample');
 assert.equal(stale.cards.confidence[0],'Unknown');
 assert.equal(stale.cards.changes[0],'Not assessable');
});
test('fresh source checks required, even when an air aggregate remains',()=>{
 const at=Date.now(),air={at,count:0};
 assert.match(command.situation(at,{d:{tone:'ok'}},air).cards.latest[0],/0 aircraft/);
 assert.equal(command.situation(at,{d:{tone:'warn'}},air).cards.latest[0],'No current sample');
});
test('panel labels only supported counts and assessments',()=>{
 const now=Date.now(),sea={state:'Cached · partial',sampleAt:now,count:20};
 const history=[8,9,10,20].map((n,i)=>({n,at:now-(3-i)*600000,bins:[n,0,0,0,0,0,0],capped:false}));
 const review=ais.review(history,now);
 const {panels}=command.situation(now,null,null,sea,review);
 assert.equal(panels.latest.kind,'Observed');
 for(const id of ['areas','changes','patterns','confidence']){
   assert.equal(panels[id].kind,'Assessed');
   assert.match(panels[id].source,/Fintraffic/);
   assert.match(panels[id].uncertainty,id==='areas'?/Low/:/Limited/);
   assert.ok(panels[id].gaps);
   assert.match(panels[id].lines.join(' '),/median 9/);
 }
 for(const changed of [{...sea,count:19},{...sea,test:true},{...sea,sampleAt:now-1200001}]){
   assert.equal(command.situation(now,null,null,changed,review).panels.changes.kind,'Unknown');
 }
});
test('unavailable sources and test inputs never support findings',()=>{
 const at=Date.now();
 for(const air of [null,{at,count:4,traceTest:true},{at:at+10,count:1},{at:at-600001,count:20}]){
   const {panels}=command.situation(at,{d:{tone:'ok'}},air);
   for(const p of Object.values(panels))assert.equal(p.kind,'Unknown');
 }
 assert.equal(command.situation(at,{d:{tone:'ok'}},{at,count:0}).panels.latest.kind,'Observed');
});
test('confidence uses inclusive age limits and never implies independent confirmation',()=>{
 const now=Date.now();
 for(const [feed,max] of [['ais',1200000],['air',600000]]){
   const rate=(age,extra={})=>command.confidence(now,{feed,at:now-age,usable:true,...extra});
   assert.equal(rate(max/2).level,'Limited');
   assert.equal(rate(max/2+1).level,'Low');
   assert.equal(rate(max).level,'Low');
   assert.equal(rate(max+1).level,'Unknown');
   assert.equal(rate(-1).level,'Unknown');
   assert.equal(rate(0,{partial:true}).level,'Low');
   assert.equal(rate(0,{usable:false}).level,'Unknown');
   assert.match(rate(0).factors[3][1],/None/);
 }
 assert.equal(command.confidence(now,{feed:'docs',at:now,usable:true}).level,'Unknown');
});
test('fresh aircraft cannot raise a missing or capped AIS comparison',()=>{
 const at=Date.now(),air={at,count:0},sea={state:'Cached · partial',sampleAt:at,count:300};
 const review=ais.review([{n:300,bins:[300,0,0,0,0,0,0],at,capped:true}],at);
 for(const input of [null,sea]){
   const {cards,panels}=command.situation(at,{d:{tone:'ok'}},air,input,review);
   assert.equal(cards.confidence[0],'Unknown');
   assert.equal(command.confidence(at,panels.latest.scores[1]).level,'Limited');
   assert.equal(command.confidence(at,panels.changes.scores[0]).level,'Unknown');
 }
});
test('full eligible series remains distinct from the capped map and rejects gaps',()=>{
 const now=Date.now(),sea={state:'Cached · partial',sampleAt:now,count:300};
 const history=[321,325,330,450].map((eligible,i)=>({
   eligible,count:300,capped:true,scope:'baltic-v1',regionalV1:[eligible,0,0,0,0,0,0],at:now-(3-i)*600000
 }));
 const q={at:now,bins:history.at(-1).regionalV1,total:450,selected:300};
 const current=()=>command.situation(now,null,null,sea,ais.commandReview(history,q,now,null));
 assert.match(current().cards.latest[0],/300 civil/);
 assert.match(current().cards.changes[1],/450 eligible vs median 325/);
 assert.equal(current().panels.areas.kind,'Assessed');
 history[1].test=true;
 assert.equal(current().panels.changes.kind,'Unknown');
 assert.equal(ais.commandReview(history,q,now+1200001,null),null);
 assert.equal(ais.commandReview(history,{...q,total:451},now,null),null);
});
