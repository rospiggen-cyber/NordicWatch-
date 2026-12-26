import test from 'node:test';
import assert from 'node:assert/strict';
import worker,{select,collect,Pilot} from '../cloudflare/ais-staging.mjs';
const now=Date.UTC(2026,11,15,12);
const feature=(mmsi=230000001,at=now)=>({mmsi,geometry:{type:'Point',coordinates:[22.3456,60.1234]},properties:{timestampExternal:at}});
const feed=(...features)=>({type:'FeatureCollection',features});
const ship=(mmsi=230000001,shipType=70)=>({mmsi,shipType,name:'private',timestamp:now-60000});
function memory(){
  let state;
  return {get:async()=>structuredClone(state),put:async(k,v)=>{state=structuredClone(v);}};
}
test('civil pilot excludes fixtures, unknown types, old, duplicate and invalid observations',()=>{
 const features=[feature(),feature(undefined,now-30000),feature(230000002),feature(230000003),
   feature(230000004,now-1800001),feature(230000005,now+1),{...feature(230000006),mock:true},
   {...feature(230000007),geometry:{type:'Point',coordinates:[0,0]}}];
 const sample=select(feed(...features),[ship(),ship(230000002,35),ship(230000004),ship(230000005),ship(230000006),ship(230000007)],now);
 assert.deepEqual(sample.rows,[{at:now,lat:60.12,lon:22.35,type:'Cargo'}]);
 assert.doesNotMatch(JSON.stringify(sample),/mmsi|private|230000001/);
 assert.throws(()=>select({...feed(),test:true},[],now));
});
test('429 stops both requests, honors Retry-After and recovers after deadline',async()=>{
 const store=memory();let calls=0;
 const send=async()=>{calls++;return new Response(null,{status:429,headers:{'retry-after':'7200'}});};
 await collect(store,now,send);await collect(store,now+7199999,send);
 assert.equal(calls,1);assert.equal((await store.get()).limited,1);
 const later=now+7200000;
 await collect(store,later,async url=>Response.json(url.endsWith('vessels')?[ship()]:feed(feature(undefined,later))));
 const result=await store.get();
 assert.equal(result.status,'AVAILABLE');assert.equal(result.attempts,3);
 assert.equal(result.history[0].count,1);
});
test('metadata failure is an upstream gap, with no overwrite of a valid sample',async()=>{
 const store=memory();
 await collect(store,now,async url=>Response.json(url.endsWith('vessels')?[ship()]:feed(feature())));
 await collect(store,now+600000,async url=>url.endsWith('vessels')?new Response(null,{status:503}):Response.json(feed()));
 const state=await store.get();assert.equal(state.status,'UPSTREAM_ERROR');
 assert.equal(state.sample.at,now);assert.equal(state.attempts,4);
});
test('durable budget fails closed on write failure and cannot exceed UTC maximum',async()=>{
 let calls=0;const send=async()=>{calls++;return Response.json(feed());};
 await assert.rejects(collect({get:async()=>null,put:async()=>{throw Error('storage');}},now,send));
 const store=memory();await store.put('state',{day:Math.floor(now/86400000),attempts:288});
 await collect(store,now,send);assert.equal(calls,0);
 const object=new Pilot({storage:{get:async()=>{throw Error('sensitive');}}});
 const res=await object.fetch(new Request('https://local/ais'));
 assert.deepEqual(await res.json(),{status:'STORAGE_ERROR'});
});
test('read-only public routes reject trigger methods and query parameters',async()=>{
 for(const r of [new Request('https://local/ais',{method:'POST'}),new Request('https://local/ais?refresh=1'),new Request('https://local/tick')]){
   assert.equal((await worker.fetch(r,{})).status,404);
 }
 const store=memory();await store.put('state',{status:'NO_SAMPLE',history:[]});
 const obj=new Pilot({storage:store});
 const result=await obj.fetch(new Request('https://local/ais'));
 assert.equal(result.headers.get('access-control-allow-origin'),'https://nordicwatch-staging-51.rospiggen.workers.dev');
 assert.equal((await result.json()).status,'NO_SAMPLE');
});
test('diagnostics do not disclose provider payloads or network exception text',async()=>{
 for(const [kind,send] of [['INVALID_JSON',async()=>new Response('sensitive')],['NETWORK',async()=>{throw Error('sensitive');}],['INVALID_SCHEMA',async()=>Response.json({})]]){
   const store=memory();await collect(store,now,send);const state=await store.get();
   assert.equal(state.error,kind);assert.equal(state.endpoint,'locations');
   assert.doesNotMatch(JSON.stringify(state),/sensitive/);
 }
});
test('regional sampling retains sparse windows without exceeding the global cap',()=>{
 const points=Array.from({length:310},()=>[22,60]).concat([[11,58],[12.6,55.8],[22,64],[16,55],[10,65],[18,67]]);
 const features=points.map((coordinates,i)=>({...feature(230000001+i,now-i),geometry:{type:'Point',coordinates}}));
 const s=select(feed(...features),features.map(f=>ship(f.mmsi)),now);
 assert.equal(s.scope,'baltic-v1');
 assert.equal(s.eligible,314);
 assert.equal(s.rows.length,300);
 assert.deepEqual(s.rows.slice(-4).map(r=>[r.lon,r.lat]),points.slice(-6,-2));
});
test('slightly early cron defers to the full interval and never schedules around a 429',async()=>{
 const store=memory(),alarms=[];
 store.setAlarm=async t=>alarms.push(t);
 let calls=0;
 const send=async url=>{calls++;return Response.json(url.endsWith('vessels')?[ship()]:feed(feature()));};
 const t=now+12000;
 await collect(store,t,send);
 await collect(store,t+599900,send);
 assert.equal(calls,2);
 assert.deepEqual(alarms,[t+600000]);
 await collect(store,t+600000,async()=>new Response(null,{status:429}));
 await collect(store,t+600000+3599000,send);
 assert.equal(calls,2);
 assert.equal(alarms.length,1);
});
test('seven pre-limit windows include each eligible position once and match the UI boundaries',async()=>{
 const {default:ui}=await import('../staging-ais.js');
 const coords=[[12,55.2],[13.3,56.3],[13.3,59.4],[16,60.5],[23,60.5],[23,59],[18,59],[20,59.2],[30,65],[10,54],[31,66.4]];
 const features=Array.from({length:351},(_,i)=>({...feature(230000001+i,now-i),geometry:{type:'Point',coordinates:coords[i%coords.length]}}));
 const vessels=features.map(f=>ship(f.mmsi));
 const sample=select(feed(...features,features[0]),vessels,now);
 assert.equal(sample.rows.length,300);
 assert.equal(sample.eligible,351);
 const expected=ui.coverage(features.map(f=>({lat:f.geometry.coordinates[1],lon:f.geometry.coordinates[0],type:'Cargo'}))).areas.map(a=>a.total);
 assert.deepEqual(sample.regionalV1,expected);
 assert.equal(sample.regionalV1.reduce((a,b)=>a+b),351);
 const store=memory();
 await collect(store,now,async url=>Response.json(url.endsWith('locations')?feed(...features):vessels));
 const state=await store.get();
 assert.deepEqual(state.history[0].regionalV1,expected);
 assert.equal(state.history[0].eligible,351);
 assert.doesNotMatch(JSON.stringify(state.history),/mmsi|rows|lat|lon/);
});
test('central hourly history selects latest valid pre-cap counts, no identifiers or gap filling',async()=>{
 const {hourly}=await import('../cloudflare/ais-staging.mjs');
 const t=Math.floor(now/3600000)*3600000+600000;
 const h={scope:'baltic-v1',at:t,count:300,capped:true,eligible:305,regionalV1:[1,2,3,4,5,6,284],rows:['private']};
 const invalid=[{test:true},{capped:false},{at:t+1},{at:t-91*86400000},{count:1},{eligible:300},{regionalV1:[305]}];
 assert.deepEqual(hourly(invalid.map(b=>({...h,...b})),t),[]);
 const rows=hourly([h,{...h,at:t-600000},{...h,at:t-7200000}],t);
 assert.equal(rows.length,2);
 assert.deepEqual(rows[0],{at:t,slot:Math.floor(t/3600000),bins:h.regionalV1});
});
