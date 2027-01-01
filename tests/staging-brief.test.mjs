import test from 'node:test';
import assert from 'node:assert/strict';
import api from '../staging-brief.js';
const now=Date.parse('2026-12-15T10:00:00Z');
const news={id:'a',title:'Regional infrastructure update',url:'https://example.org/report?token=do-not-store',
  timestampSource:'publishedAt',articlePublishedAt:new Date(now-60000).toISOString(),risk:{why:['temporal relevance (80)']}};
function report(articles=[],previous,inputs={}){
  return api.build({snapshot:{t:previous?now+3600000:now,kind:previous?'evening':'morning'},news:{articles},developments:[]},inputs,previous);
}
test('missing feeds and first run do not imply quiet conditions or a prior comparison',()=>{
  const result=report();
  assert.equal(result.comparison,null);assert.equal(result.rows.length,0);
  assert.match(result.gaps.join(' '),/no current verified snapshot/);
  assert.ok(api.valid(result));
});
test('comparison tracks added, updated and omitted records but does not mutate prior reports',()=>{
  const first=report([news,{...news,id:'b'}]),copy=structuredClone(first);
  const next=report([{...news,title:'New headline'},{...news,id:'c'},{...news,id:'c'}],first);
  assert.deepEqual(next.comparison,{at:now,kind:'morning',added:1,updated:1,missing:1});
  assert.deepEqual(first,copy);
  assert.equal(next.rows.length,2);
  assert.equal(next.rows[0].mode,'Assessed');
  assert.match(next.rows[0].basis,/temporal relevance/);
  assert.equal(report([news],report([news])).comparison.updated,0);
});
test('test data stays separate and source credentials are not copied',()=>{
  const r=report([{...news,title:'Example token=hidden',mock:true}],report());
  assert.equal(r.rows[0].flag,'TEST DATA');
  assert.equal(r.rows[0].mode,'Unknown');
  assert.equal(r.comparison.added,0);
  assert.doesNotMatch(JSON.stringify(r),/do-not-store|hidden|https:/);
});
test('fresh sample can only support a scoped observation, stale sample is unknown',()=>{
  const sample={source:'adsb.lol',snapshotAt:new Date(now-5000).toISOString(),live:false,observation:'DELAYED_CACHED_PUBLIC_ADSB',ac:[]};
  const r=report([],null,{sample});
  assert.equal(r.rows[0].mode,'Observed');assert.equal(r.rows[0].scope,'Cache sample');
  assert.equal(report([],r,{sample}).rows[0].mode,'Unknown');
});
test('report selection is bounded and explicitly discloses truncation',()=>{
  const result=report(Array.from({length:100},(_,id)=>({...news,id:String(id)})));
  assert.equal(result.rows.length,api.MAX);
  assert.match(result.gaps.join(' '),/capped/);
});
test('invalid archive and unsupported evidence do not load as valid reports',()=>{
  const r=report([news]);
  const load=x=>api.read({getItem:()=>JSON.stringify(x)});
  assert.deepEqual(load([r]),[r]);assert.equal(load(Array(31).fill(r)),null);
  assert.equal(api.read({getItem:()=>'{'}),null);
  r.rows[0].basis='';
  assert.equal(load([r]),null);
});
test('authorization schemes are removed and raw URLs in saved content are rejected',()=>{
  const r=report([{...news,title:'Bulletin Authorization: Bearer private-value'}]);
  assert.doesNotMatch(JSON.stringify(r),/private-value/);
  assert(api.valid(r));
  r.rows[0].title='https://example.org/?token=sample';
  assert(!api.valid(r));
});
test('24 hour selection excludes stale, future, imprecise and example reports',()=>{
  const timed=offset=>({...news,articlePublishedAt:new Date(now+offset).toISOString()});
  assert.equal(report([timed(-86400000)]).rows[0].recent,true);
  for(const item of [timed(-86400001),timed(1),{...news,timePrecision:'DATE'},{...news,mock:true},{...news,timeStatus:'TIME_UNCERTAIN'}])
    assert.ok(!report([item]).rows[0].recent);
});
test('military cache separates empty, expired, missing and future samples',()=>{
  const data={at:now-120000,count:0,times:[]};
  assert.deepEqual(api.airReading(data,now),{count:0,expired:0});
  assert.deepEqual(api.airReading({...data,count:2,times:[now-601000,now-120000]},now),{count:1,expired:1});
  for(const x of [null,{...data,at:now+1},{...data,at:now-600001},{...data,count:1}])assert.equal(api.airReading(x,now),null);
});
test('AIS assessment requires continuous samples and aligned historical reference',()=>{
  const sea={at:now,total:120,series:[0,1,2,3].map(i=>({at:now-(3-i)*600000,n:90+i*10}))};
  const b={current:120,ref:now,used:5,delta:20,base:100,threshold:25};
  assert.match(api.assess(sea,b).summary,/up 30 .*33.3%/);
  assert.match(api.assess(sea,b).references[0],/median 100/);
  for(const x of [{...b,used:4},{...b,ref:now-1},{...b,current:100},null])
    assert.doesNotMatch(api.assess(sea,x).references.join(),/median/);
  sea.series.splice(1,1);
  assert.equal(api.assess(sea,null).points.length,2);
  assert.doesNotMatch(api.assess(sea,null).summary,/up 30/);
});
test('placeholder callsigns are labelled and indexed news is not a timed development',()=>{
  assert.equal(api.displayTitle('AN28 · @@@@@@@@'),'AN28 · Unknown callsign');
  assert.equal(api.displayTitle('LJ35 · BR301'),'LJ35 · BR301');
  assert.ok(!report([{...news,timestampSource:'seendate'}]).rows[0].recent);
});
test('same-hour references require 5, 15 or 45 matching dates and the current total',()=>{
  for(const [days,used] of [[7,5],[30,15],[90,45]]){
    const sea={at:now,total:140},b={used,ref:now,current:140,base:100,delta:40,threshold:25};
    assert.match(api.reference(sea,b,days),/median 100.*review/);
    for(const bad of [{used:used-1},{current:130},{ref:now-1},{reason:'Missing'}])
      assert.doesNotMatch(api.reference(sea,{...b,...bad},days),/median/);
  }
});
