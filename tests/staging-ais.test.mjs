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
test('coverage partitions rounded positions and distinguishes unknown from filtered',()=>{
 const rows=[[12.7,55.8],[11,57],[18,56],[20,63],[25,60],[20,60],[10,54],[12.7,56.3]].map(([lon,lat],i)=>({...row,lat,lon,type:i?'Cargo':'Fishing'}));
 const {areas,cells}=ui.coverage(rows,new Set(['Cargo']));
 assert.deepEqual(areas.map(a=>a.total),[2,1,1,1,1,1,1]);
 assert.equal(areas[0].shown,1);
 assert.equal(areas[1].shown,0);
 assert.equal(cells.length,1);
 assert.equal(ui.coverage(rows,new Set(),'north').cells.length,1);
 assert.equal(ui.coverage([]).areas[0].total,0);
 assert.equal(ui.coverage([row,row]).cells[0].count,2);
});
test('timeline marks missing intervals and retains unknown counts',()=>{
 const a={at:now,count:300,capped:true},b={at:now-1200000,count:null};
 assert.deepEqual(ui.timeline([a,b,a]),[b,{gap:true},a]);
 assert.equal(ui.timeline([a,{at:now-600000,count:240}]).length,2);
});
test('regional timeline stores complete civil counts only, without positions or test data',()=>{
 const sample={...data.sample,scope:'baltic-v1'};
 const item=ui.collect({...data,sample},now);
 assert.deepEqual(item,{at:now,n:1,capped:false,bins:[0,0,0,1,0,0,0]});
 assert.equal(ui.collect({...data,sample},now+1200001),null);
 assert.equal(ui.collect({...data,sample:{...sample,rows:[{...row,test:true}]}},now),null);
 assert.equal(ui.collect(data,now),null);
 const history=[{scope:'baltic-v1',at:now,count:1,capped:false}];
 assert.deepEqual(ui.series(history,[item,item],item,now),[item]);
 for(const invalid of [{test:true},{at:now+1},{at:now-21600001},{bins:[1]},{n:3},{capped:true}]){
   assert.deepEqual(ui.series([], [{...item,...invalid}],null,now),[]);
 }
 assert.equal(ui.series([],Array.from({length:40},(_,i)=>({...item,at:now-1000*i})),null,now).length,36);
});
test('selection review is explained and suppressed on caps, missing regions and gaps',()=>{
 const points=[10,11,9,20].map((n,i)=>({n,at:now-(3-i)*600000,bins:[n,0],capped:false}));
 assert.match(ui.compareSeries(points,3,0),/Median 10 .*threshold ±5.*for review/);
 assert.match(ui.compareSeries(points,3,1),/Unknown/);
 assert.match(ui.compareSeries(points,2,-1),/needs 3/);
 points[2].capped=true;
 assert.match(ui.compareSeries(points,3,0),/No adjacent/);
 points[2].capped=false;
 points[3].at+=600000;
 assert.match(ui.compareSeries(points,3,0),/No adjacent/);
 points[3].capped=true;
 assert.match(ui.compareSeries(points,3,0),/withheld/);
});
test('adjacent capped samples support composition only with matching caps and regional evidence',()=>{
 const a={at:now-600000,n:300,bins:[30,0],capped:true};
 const b={at:now,n:300,bins:[42,1],capped:true};
 assert.deepEqual(ui.sharePair(b,a,0),['10.0%','14.0%']);
 assert.equal(ui.sharePair(b,a,1),null);
 assert.equal(ui.sharePair(b,{...a,capped:false},0),null);
 assert.equal(ui.sharePair(b,{...a,at:now-1000000},0),null);
 assert.match(ui.compareSeries([a,b],1,0),/withheld/);
});
test('regional comparisons use validated pre-limit counts, never infer omitted regions',()=>{
 const scope='baltic-v1',bins=[0,0,0,300,0,0,0],regionalV1=[0,0,0,320,0,5,0];
 const entry={at:now,n:300,capped:true,bins};
 const sample={scope,at:now,eligible:325,regionalV1};
 const end={...sample,count:300,capped:true},prev={...end,at:now-600000};
 const read=(s=sample,p=prev,t=now)=>ui.quality(entry,{sample:s,history:[p,end]},t);
 assert.deepEqual(read().bins,regionalV1);
 assert.deepEqual(read().previous.bins,regionalV1);
 for(const invalid of [undefined,bins,[0,0,0,299,26,0,0],[0,0,0,326,-1,0,0],[325]]){
   assert.equal(read({...sample,regionalV1:invalid}).bins,null);
 }
 for(const change of [{at:now},{at:now-900001},{fixture:true},{scope:'old'},{regionalV1:undefined},{count:200}]){
   assert.equal(read(sample,{...prev,...change}).previous,null);
 }
 assert.equal(read(sample,prev,now+1200001),null);
});
const regionalInput=(values)=>{
 const history=values.map((n,i)=>({scope:'baltic-v1',at:now-600000*(values.length-1-i),count:300,
   capped:true,eligible:n+320,regionalV1:[n,320,0,0,0,0,0]}));
 const last=history.at(-1);
 return {history,q:{at:now,total:last.eligible,bins:last.regionalV1}};
};
test('regional changes use full eligible bins even when the map is capped',()=>{
 const {history,q}=regionalInput([90,20,20,20,20,20,20,25]);
 const points=ui.regionalSeries(history,q,now);
 const r=ui.regionalStats(points,0);
 assert.equal(r.used,6);
 assert.equal(r.base,20);
 assert.equal(r.threshold,5);
 assert.equal(r.delta,5);
 assert.equal(r.flag,true);
 assert.equal(ui.regionalStats(points,1).flag,false);
 assert.equal(ui.regionalStats(points,2).base,undefined);
});
test('regional dashboard withholds comparisons across missing and untrusted data',()=>{
 const {history,q}=regionalInput([10,10,10,10,20]);
 for(const patch of [{test:true},{scope:'old'},{regionalV1:null},{at:now+1},{count:299},{at:now-600000}]){
   const rows=history.map((h,i)=>i===2?{...h,...patch}:h);
   assert.equal(ui.regionalStats(ui.regionalSeries(rows,q,now),0).base,undefined);
 }
 assert.equal(ui.regionalSeries(history,q,now+1200001).length,0);
 assert.equal(ui.regionalSeries(history,null,now).length,0);
 assert.equal(ui.regionalSeries(history,{...q,bins:[21,319,0,0,0,0,0]},now).length,1);
});
test('no bridging over 20 minute gaps or regional zeros',()=>{
 const {history,q}=regionalInput([40,40,40,0,40,40]);
 const points=ui.regionalSeries(history,q,now);
 assert.equal(ui.regionalStats(points,0).used,1);
 assert.equal(ui.regionalStats(points.filter((_,i)=>i!==3),0).used,1);
});
