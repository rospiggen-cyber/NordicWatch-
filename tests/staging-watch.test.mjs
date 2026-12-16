import test from 'node:test';
import assert from 'node:assert/strict';
import watch from '../staging-watch.js';
const {area,record,compare,inside}=watch;
const now=1800000000000;
const settings={name:'Baltic',lat:60,lon:22,km:50};
const rows=[{lat:60,lon:22},{lat:60,lon:23}];
const sample=(at,n=2)=>({at,n,capped:false});
test('bounded local settings and spherical distance',()=>{
 const a=area(settings,now);
 assert(inside(a,rows[0]));
 assert(!inside(a,rows[1]));
 assert(inside(a,{lat:60,lon:22.8}));
 for(const fields of [{lon:15},{lat:0},{name:' '},{km:201},{km:4},{km:5.1},{fixture:true}])
   assert.equal(area({...settings,...fields},now),null);
});
test('only anonymous aggregate data survives restoration',()=>{
 const p={at:now,n:2,capped:false};
 const a=area({...settings,rows,history:[{...p,rows},{...p,test:true},{...p,at:now+1},{...p,at:now-86400001}]},now);
 assert.deepEqual(a,{...settings,history:[p]});
});
test('fresh adjacent uncapped samples compare once and expired data stays unknown',()=>{
 const a=area(settings,now);
 record(a,sample(now-600000),rows,now);
 const next=[rows[0],{lat:60.1,lon:22}];
 record(a,sample(now),next,now);
 record(a,sample(now),next,now);
 assert.equal(a.history.length,2);
 assert.equal(compare(a,now,now).delta,1);
 assert.equal(compare(a,now,now+1200001).delta,undefined);
 assert.equal(compare(a,null,now).delta,undefined);
 assert.equal(record(a,sample(now),rows,now),null);
});
test('capped samples, no matches and gaps cannot imply change',()=>{
 for(const patch of [{capped:true},{n:0},{at:now-910000},{at:now-100000}]){
   const a=area({...settings,history:[{...sample(now-600000),...patch},sample(now)]},now);
   assert.equal(compare(a,now,now).delta,undefined);
 }
});
test('reject invalid, stale and test inputs and bound retained counts',()=>{
 const a=area(settings,now);
 for(const entry of [null,sample(now+1),sample(now-1200001),sample(now,3),{...sample(now),demo:true}])
   assert.equal(record(a,entry,rows,now),null);
 assert.equal(record(a,sample(now),[rows[0],{...rows[1],test:true}],now),null);
 for(let i=40;i>=0;i--)record(a,sample(now-i*600000),rows,now-i*600000);
 assert.equal(a.history.length,36);
});
function series(values){
 return {history:values.map((n,i)=>({...sample(now-(values.length-1-i)*600000,n)}))};
}
test('watch comparisons use preceding samples only, including even medians',()=>{
 const a=series([6,1,3,7,9,2,4]);
 for(const [size,median] of [[1,2],[3,7],[6,4.5]]){
   const r=watch.insight(a,now,now,size);
   assert.equal(r.reference.length,size);
   assert.equal(r.median,median);
   assert.equal(r.delta,4-median);
 }
 assert.equal(watch.insight(series([4,4]),now,now,1).delta,0);
});
test('gaps, capped or empty inputs anywhere in the reference block comparisons',()=>{
 for(const patch of [{capped:true},{n:0},{at:now-3500000}]){
   const a=series([2,4,3,8]);
   Object.assign(a.history[0],patch);
   assert.equal(watch.insight(a,now,now,3).delta,undefined);
   assert.equal(watch.insight(a,now,now,1).delta,5);
 }
 const a=series([2,4,3,8]);
 assert.equal(watch.insight(a,now,now,6).delta,undefined);
 assert.equal(watch.insight(a,now,now,2).delta,undefined);
});
test('historical points never replace unavailable current input',()=>{
 const a=series([3,5]);
 for(const at of [null,now-1,now+1])assert.equal(watch.insight(a,at,now,1).b,null);
 assert.equal(watch.insight(a,now,now+1200001,1).delta,undefined);
 assert.equal(watch.insight(a,now,now+21600001,1).points.length,0);
});
