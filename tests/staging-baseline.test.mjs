import test from 'node:test';
import assert from 'node:assert/strict';
import api from '../staging-baseline.js';
const now=Date.UTC(2026,11,16,10,35),day=86400000;
const entry=(i,n=20)=>({at:now-i*day,total:n,bins:[n,0,0,0,0,0,0]});
const weeks=Array.from({length:90},(_,i)=>entry(i+1));
test('single latest count per UTC hour, valid days only, no raw fields',()=>{
 const rows=api.merge([entry(91),entry(-1),{...entry(1),test:true},{...entry(2),bins:[4]},
   {...entry(0),at:now-60000},{...entry(0,32),secret:'unused'}],null,now);
 assert.deepEqual(rows,[entry(0,32)]);
 assert.equal(api.merge(weeks,entry(0),now).length,91);
});
test('7/30/90 windows require distinct comparable dates at the same hour',()=>{
 for(const [days,min] of [[7,5],[30,15],[90,45]]){
  const valid=weeks.slice(0,min);
  const x=api.compare(valid,entry(0,25),now,days);
  assert.equal(x.used,min);assert.equal(x.base,20);assert.equal(x.threshold,5);assert.equal(x.flag,true);
  const wrong=[...valid.slice(1),{...valid[0],at:valid[0].at-3600000},entry(0),entry(-1)];
  assert.equal(api.compare(wrong,entry(0),now,days).base,undefined);
 }
});
test('weekday, stale, regional and pre-cap comparisons keep distinct evidence',()=>{
 assert.equal(api.compare(weeks,entry(0),now,90,-1,true).used,12);
 assert.equal(api.compare(weeks,entry(0),now,30,-1,true).used,4);
 assert.equal(api.compare(weeks,entry(0),now+1200001,30).base,undefined);
 const high=weeks.map(x=>({...x,total:400,bins:null}));
 assert.equal(api.compare(high,entry(0,425),now,7).base,400);
 assert.match(api.compare(high,entry(0,425),now,7,0).reason,/capped/);
 assert.equal(api.compare(high,entry(0),now,7,0).used,0);
 assert.equal(api.compare(weeks,entry(0),now,7,0).base,20);
 assert.equal(api.compare(weeks,entry(0),now,7,1).current,null);
});
test('median absolute deviation limits flags on noisy input',()=>{
 const x=api.compare([5,10,20,30,50].map((n,i)=>entry(i+1,n)),entry(0,42),now,7);
 assert.equal(x.mad,10);assert.equal(x.threshold,30);assert.equal(x.flag,false);
});
test('versioned full counts survive capped map samples without upgrading legacy history',()=>{
 const complete=i=>({...entry(i),total:420,regionalVersion:1,bins:[400,20,0,0,0,0,0]});
 const past=Array.from({length:7},(_,i)=>complete(i+1));
 assert.equal(api.compare(past,complete(0),now,7,0).base,400);
 assert.equal(api.compare(past,complete(0),now,7,1).current,20);
 assert.equal(api.compare(past,complete(0),now,7,2).current,null);
 assert.equal(api.compare(past.map(p=>({...p,regionalVersion:undefined})),complete(0),now,7,0).used,0);
 assert.equal(api.merge([{...complete(0),bins:[300,0,0,0,0,0,0]}],null,now).length,0);
});
test('central counts take precedence for the same hour without losing local gaps or accepting mixed snapshots',()=>{
 const local=[entry(2),entry(1,9)],current=entry(0);
 const remote={scope:'baltic-v1',hours:44,points:[entry(1),current]};
 const out=api.integrate(local,current,remote,now);
 assert.deepEqual(out.rows.map(x=>x.total),[20,20,20]);
 assert.equal(local[1].total,9);
 for(const points of [[entry(1)], [entry(0,8)], [entry(1),entry(1),current], [{...entry(1),test:true},current],[{...entry(1),at:now-3600000},current]])
   assert.equal(api.integrate(local,current,{...remote,points},now).hours,null);
});
