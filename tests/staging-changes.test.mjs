import test from 'node:test';
import assert from 'node:assert/strict';
import api from '../staging-changes.js';
const {review,difference,publications}=api;
const at=1800000000000,air={at:at-600000,total:0},sea={at:at-1200000,total:7};
const docs=['HE1135@2026-12-15','ip_26_2771@2026-12-14T23:00:00Z'];
test('review stores only aggregate fields and document references',()=>{
  const value={at,air,sea,docs,gaps:0};
  assert.deepEqual(review({...value,extra:'discard',sea:{...sea,rows:[{}]}},at),value);
  assert.equal(review({...value,test:true},at),null);
  assert.equal(review(value,at-1),null);
  assert.equal(review({at,docs:['invalid'],gaps:11},at).docs,null);
});
test('stale, invalid and test samples are unavailable',()=>{
  const stale=review({at:at+1,sea,air},at+1);
  assert.equal(stale.sea,null);
  assert.equal(stale.air,null);
  assert.equal(review({at,air:{...air,traceTest:true}},at).air,null);
  assert.equal(review({at,sea:air},at).sea,null);
});
test('coverage and counts stay separate',()=>{
  assert.equal(difference(sea,null,true).title,'Coverage lost');
  assert.equal(difference(null,air,true).title,'Now available');
  assert.equal(difference(sea,air,true).title,'-7 positions');
  assert.equal(difference(air,sea,true).gap,true);
  assert.equal(difference(air,air,true).title,'Same sample');
  assert.equal(difference(air,{...air,total:1},true).gap,true);
});
test('document revision changes need both selections',()=>{
  assert.equal(publications(null,docs),null);
  assert.deepEqual(publications([docs[0]],[docs[1]]),{added:[docs[1]],removed:[docs[0]]});
});
