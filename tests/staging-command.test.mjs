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
