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
