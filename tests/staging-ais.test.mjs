import test from 'node:test';
import assert from 'node:assert/strict';
import ui from '../staging-ais.js';
const now=Date.UTC(2026,11,15,12);
const row={at:now,lat:60,lon:24,type:'Cargo'};
const data={stage:'ais-staging',status:'AVAILABLE',source:'Fintraffic / Digitraffic',license:'CC BY 4.0',
 sample:{at:now,received:10,eligible:1,rows:[row]},history:[{at:now,count:1}]};
test('only fresh, scoped, civil samples reach the map',()=>{
 assert.equal(ui.model(data,now).rows.length,1);
 for(const change of [{lat:62},{lon:0},{type:'Other'},{test:true},{at:now+1},{at:now-1800001}]){
   assert.equal(ui.model({...data,sample:{...data.sample,rows:[{...row,...change}]}},now).rows.length,0);
 }
 for(const change of [{mock:true},{stage:'live'},{license:''},{sample:{...data.sample,eligible:300}}]){
   assert.equal(ui.model({...data,...change},now).rows.length,0);
 }
});
test('failed reads and elapsed cooldowns never restore cached observations',()=>{
 for(const status of ['NO_SAMPLE','STORAGE_ERROR','RATE_LIMITED','UPSTREAM_ERROR','DAILY_PAUSE']){
   assert.equal(ui.model({...data,status},now).rows.length,0);
 }
 assert.equal(ui.model({...data,status:'RATE_LIMITED',next:now-1000},now).state,'Last result 429');
 const stale=ui.model(data,now+1200001);
 assert.equal(stale.state,'Stale cache');assert.equal(stale.rows.length,0);
 assert.equal(stale.history.length,1);
 assert.equal(ui.model(null,now).state,'Cache unavailable');
});
test('expanded samples accept northern positions and isolate legacy history',()=>{
 const sample={...data.sample,scope:'baltic-v1',rows:[{...row,lat:64}]};
 const result=ui.model({...data,sample,history:[...data.history,{at:now,count:1,scope:sample.scope}]},now);
 assert.equal(result.rows.length,1);
 assert.equal(result.history.length,1);
 assert.equal(ui.model({...data,sample:{...sample,scope:'unexpected'}},now).rows.length,0);
});
