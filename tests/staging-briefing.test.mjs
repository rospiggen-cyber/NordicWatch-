import test from 'node:test';
import assert from 'node:assert/strict';
import api from '../staging-briefing.js';
import ais from '../staging-ais.js';
const now=Date.now();
const points=[8,9,10,20].map((n,i)=>({at:now-(3-i)*600000,bins:[n,0,0,0,0,0,0]}));
const regions=points[0].bins.map((_,i)=>({name:'Region '+i,...ais.regionalStats(points,i)}));
const sea={at:now,selected:20,total:20,regions};
const air={at:now,count:0};
const watch={name:'private label',point:{at:now,n:3,capped:false},history:[{n:2,at:now-600000}],delta:1};
test('briefing carries supporting references and a bounded confidence statement',()=>{
 const r=api.build(now,sea,air,[watch]);
 assert.match(r.headline,/Region 0/);
 assert.equal(r.rows[0].kind,'Assessed');
 assert.match(r.rows[0].text,/Median 9 .*change \+11/);
 assert.equal(r.rows[0].evidence.length,5);
 assert.match(r.airLine,/0 aircraft/);
 assert.equal(r.rows[1].usable,false);
 assert.equal(r.watches[0].usable,true);
});
test('exports exclude air and user input, with numbered area aggregates only by explicit choice',()=>{
 const r=api.build(now,{...sea,rows:[{token:'private'}]},air,[{...watch,name:'secret area',lat:62,lon:24}]);
 assert.doesNotMatch(api.plain(r),/Area 1|aircraft|secret|private/);
 assert.match(api.plain(r,true),/Area 1/);
 assert.doesNotMatch(api.plain(r,true),/secret|private|aircraft|lat:|lon:/);
 assert.match(api.plain(r),/Fintraffic .*CC BY 4.0/);
});
test('stale, unavailable or flagged inputs cannot support a conclusion',()=>{
 for(const bad of [null,{...sea,test:true},{...sea,at:now+1},{...sea,at:now-1200001}]){
   const r=api.build(now,bad,{...air,mock:true},[watch]);
   assert.equal(r.rows.length,0);
   assert.equal(r.watches[0].kind,'Unknown');
   assert.match(r.headline,/unavailable/);
   assert.match(r.airLine,/Unknown/);
 }
 assert.equal(api.build(now,{...sea,total:21,selected:21}).rows.length,0);
});
test('capped circle, missing history or a discontinuity withholds a change',()=>{
 for(const item of [{...watch,point:{...watch.point,capped:true}},{...watch,history:[]},
    {...watch,history:[{n:2,at:now-910000}]},{...watch,history:[{n:2,at:now-600000,test:true}]}]){
   assert.equal(api.build(now,sea,null,[item]).watches[0].usable,false);
 }
});
