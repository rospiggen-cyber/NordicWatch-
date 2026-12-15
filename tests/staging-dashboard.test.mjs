import test from 'node:test';
import assert from 'node:assert/strict';
import dashboard from '../staging-dashboard.js';
const day=86400000;
function report(offset,count=2,kind='morning'){
  const rows=Array.from({length:count},(_,key)=>({key,mode:'Assessed',scope:'Relevance only',
    source:'example.org',timestamp:'Publication',basis:'Evidence',gaps:''}));
  return {at:Date.UTC(2026,11,15,12)-offset*day,kind,rows,gaps:[]};
}
test('no history and no comparable records are explicit',()=>{
  assert.equal(dashboard.summarize([]),null);
  const x=dashboard.summarize([report(0,0)]);
  assert.equal(x.trend,undefined);assert.equal(x.days,0);
});
test('report availability is distinct from comparable evidence and ignores repeat saves',()=>{
  const latest=report(0);
  latest.rows.push({mode:'Unknown'},{mode:'Unknown',flag:'TEST DATA'},{mode:'Unknown',flag:'EXAMPLE'});
  const data=[latest,report(1),report(1.1),report(2,0),report(3,2,'evening'),report(8),report(-1)];
  const before=JSON.stringify(data);
  const result=dashboard.summarize(data);
  assert.deepEqual(result.counts,[0,2,1]);assert.equal(result.excluded,2);
  assert.equal(result.days,2);assert.equal(result.trend.used,1);
  assert.equal(result.trend.delta,undefined);assert.equal(JSON.stringify(data),before);
});
test('a flagged trend leads and retains the underlying comparison',()=>{
  const reports=[report(0,6),...[1,2,3,4,5,6,7].map(n=>report(n))];
  for(const r of reports)r.rows.unshift({...r.rows[0],source:'second.example'});
  const result=dashboard.summarize(reports);
  assert.equal(result.comparable,2);assert.equal(result.flagged,1);
  assert.equal(result.trend.row.source,'example.org');assert.equal(result.trend.delta,4);
  reports[0].gaps.push('Selection capped at 24 records.');
  assert.equal(dashboard.summarize(reports).comparable,0);
});
