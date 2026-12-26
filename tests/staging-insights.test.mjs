import test from 'node:test';
import assert from 'node:assert/strict';
import insights from '../staging-insights.js';
import brief from '../staging-brief.js';
const now=Date.parse('2026-12-15T10:00:00Z');
function snapshot(offset,n,kind='morning',source='example.org'){
  const t=now-offset*86400000;
  const articles=Array.from({length:n},(_,i)=>({id:String(i),title:'Bulletin '+i,
    url:'https://'+source+'/item',timestampSource:'publishedAt',articlePublishedAt:new Date(t-60000).toISOString(),
    risk:{why:['temporal relevance (80)']}}));
  return brief.build({snapshot:{t,kind},newsCoverage:{status:'SUFFICIENT'},news:{articles}});
}
const series=counts=>counts.map((n,i)=>snapshot(i+1,n));
const check=(reports,current=snapshot(0,5),days=7)=>insights.compare(reports,current,days)[0];
test('median and MAD tolerate an outlier and explain a change at the threshold',()=>{
  const r=check(series([3,3,3,3,3,3,22]));
  assert.deepEqual([r.base,r.delta,r.mad,r.threshold,r.flag],[3,2,0,2,true]);
  assert.equal(check(series([3,3,3,3,3]),snapshot(0,4)).flag,false);
  assert.equal(check(series([6,6,6,6,6]),snapshot(0,1)).flag,true);
});
test('dispersion raises threshold and prevents noisy differences being flagged',()=>{
  const r=check(series([1,2,3,4,5,6,7]),snapshot(0,10));
  assert.equal(r.mad,2);assert.equal(r.flag,false);assert.equal(r.base,4);
});
test('one latest UTC snapshot per kind and day, no lookahead, no zero fill',()=>{
  const reports=[snapshot(1,2),snapshot(1.1,9),snapshot(2,7,'evening'),snapshot(-1,9),snapshot(0,9),snapshot(8,9),snapshot(3,0)];
  const r=check(reports);
  assert.equal(r.used,1);assert.equal(r.base,undefined);assert.equal(r.flag,false);
  assert.equal(r.history.at(-1).count,2);assert.equal(r.history.at(-3).count,null);
  const prior=check(reports,snapshot(0,9),1);
  assert.equal(prior.delta,7);assert.equal(prior.threshold,undefined);assert.equal(prior.flag,false);
});
test('7 and 30 day windows require 5 and 15 comparable dates respectively',()=>{
  for(const [days,min] of [[7,5],[30,15]]){
    const reports=series(Array(min).fill(1));
    assert.equal(check(reports,snapshot(0,6),days).flag,true);
    assert.equal(check(reports.slice(1),snapshot(0,6),days).reason,'Insufficient data');
  }
});
test('examples, unknowns, duplicates, unrelated sources and scopes cannot inflate counts',()=>{
  const current=snapshot(0,1),row=current.rows[0];
  current.rows.push({...row},{...row,key:'b',flag:'TEST DATA'},{...row,key:'c',mode:'Unknown'},{...row,key:'d',flag:'EXAMPLE'});
  const other=snapshot(1,1);other.rows[0].scope='Cache sample';
  const before=JSON.stringify(current);
  const r=check([other,snapshot(2,8,'morning','other.example')],current);
  assert.equal(r.count,1);assert.equal(r.used,0);assert.equal(JSON.stringify(current),before);
});
test('degraded, incomplete or capped reports cannot trigger an assessment',()=>{
  const reports=series([1,1,1,1,1]);
  assert.equal(check(reports,snapshot(0,25)).flag,false);
  reports[0].gaps.push('News · coverage incomplete');
  reports[1].rows[0].gaps='Source reports degraded coverage.';
  reports[2]=snapshot(3,25);
  assert.equal(check(reports).used,2);
});
