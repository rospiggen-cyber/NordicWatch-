import test from 'node:test';
import assert from 'node:assert/strict';
import registry from '../staging-sources.js';
const {entries,allowed,permits,estimate}=registry;
test('staging permissions are source and purpose specific',()=>{
 assert.equal(new Set(entries.map(e=>e.id)).size,entries.length);
 for(const e of entries){
   assert.ok(e.credit&&e.use&&e.retention&&e.cost&&e.budget&&e.license);
   for(const action of ['cache','asset','tiles','none','evidence','reference','commercial','regional']){
     assert.equal(permits(e.id,action),['adsb/cache','ais/cache','density/asset','osm/tiles','seDocs/evidence','euDocs/evidence','noDocs/evidence','propDocs/evidence','councilDocs/evidence',...['ISL','NOR','SWE','FIN','DNK','EST','LVA','LTU'].map(id=>id+'/regional')].includes(e.id+'/'+action));
   }
 }
 assert.equal(permits('unknown','cache'),false);
});
test('expired or invalid grants are denied and future grants keep their scope',()=>{
 const now=Date.parse('2026-12-16T00:00Z'),e=entries.find(x=>x.id==='ais');
 for(const expires of ['','bad',new Date(now).toISOString(),new Date(now-1).toISOString()]){
   assert.equal(allowed({...e,expires},'cache',now),false);
 }
 assert.equal(allowed({...e,expires:new Date(now+1).toISOString()},'cache',now),true);
 assert.equal(allowed({...e,policy:'Paused'},'cache',now),false);
});
test('plan estimates do not assume actual account credits',()=>{
 assert.deepEqual(estimate(5),{calls:288,percent:4.8});
 assert.deepEqual(estimate(15),{calls:96,percent:1.6});
 assert.equal(estimate(0),null);
});
