import test from 'node:test';
import assert from 'node:assert/strict';
import geo from '../staging-geographic.js';
import brief from '../staging-brief.js';
const at=Date.UTC(2026,11,15,12);
function report(offset,titles,kind='morning'){
  const t=at-offset*86400000;
  return brief.build({snapshot:{t,kind},newsCoverage:{status:'SUFFICIENT'},news:{
    articles:titles.map((title,i)=>({title,id:String(i),url:'https://example.org/item?token=hidden',
      articlePublishedAt:new Date(t-60000).toISOString(),timestampSource:'publishedAt',risk:{why:['temporal relevance (80)']}}))
  }});
}
const get=(now,refs=[],id='SWE')=>geo.analyze(refs,now).items.find(v=>v.id===id);
test('stored headline evidence needs no migration and counts once per named country',()=>{
  const now=report(0,['Sverige Sweden and Suomi','Swedenborg and Swedish publishers','Southeastern Finland']);
  now.rows.push(now.rows[0]);
  const copy=JSON.stringify(now);
  assert.equal(get(now).rows.length,1);assert.equal(get(now,[],'FIN').rows.length,2);
  assert.equal(geo.analyze([],now).unmatched,1);
  assert.equal(get(now).rows[0].word,'Sverige');
  assert.equal(JSON.stringify(now),copy);
  assert.doesNotMatch(copy,/hidden/);
});
test('all eight regions recognize explicit local or English names',()=>{
  const now=report(0,['Ísland Norge Finland Danmark Sweden Eesti Latvija Lietuva']);
  assert.deepEqual(geo.analyze([],now).items.map(x=>x.rows.length),Array(8).fill(1));
});
test('previous is latest of same type on an earlier UTC date, never same-day or future',()=>{
  const prior=report(1,['Sweden','Sweden update']);
  const refs=[report(-1,['Sweden']),report(0.1,['Sweden']),report(1,['Sweden'],'evening'),report(1.2,['Sweden']),prior];
  assert.equal(get(report(0,['Sweden']),refs).delta,-1);
  assert.equal(get(report(0,['Sweden']),[report(1,['Sweden'])]).delta,0);
});
test('missing mentions, changed sources, truncation or gaps never produce false changes',()=>{
  const prior=report(1,['Sweden']);
  const current=report(0,['Sweden']);
  assert.equal(get(current,[report(1,[]),report(2,['Sweden'])]).delta,null);
  assert.equal(get(report(0,[]),[prior]).delta,null);
  assert.equal(get(report(0,Array(25).fill('Sweden')),[prior]).delta,null);
  prior.rows[0].source='other.example';
  assert.equal(get(current,[prior]).reason,'Source mix changed');
  current.gaps.push('News · coverage incomplete');
  assert.equal(get(current,[report(1,['Sweden'])]).delta,null);
});
test('exclude fixtures, unknowns, degraded data, unrelated scopes and sources without evidence',()=>{
  for(const field of [{flag:'TEST DATA'},{flag:'EXAMPLE'},{mode:'Unknown'},{scope:'Cache sample'},{source:'Unknown'},{basis:''},{gaps:'Source reports degraded coverage.'}]){
    const current=report(0,['Sweden']);
    Object.assign(current.rows[0],field);
    assert.equal(get(current).rows.length,0);
  }
});

import {dailySample,saveSample} from '../cloudflare/evidence-staging.mjs';
test('official feeds match daily server counts, compare exact dates and withhold partial deltas',async()=>{
  const keys=['se','prop','no','eu','council'];
  const sources=Object.fromEntries(keys.map((k,i)=>[k,{status:'OK',success:at,rows:[{title:[
    'Sverige Sverige Suomi','Norway and Ísland','Denmark Danmark Eesti','Latvija Lietuva','Sweden Finlandia'
  ][i]}]}]));
  const older=dailySample(sources,at);
  const sample={ready:5,rows:Object.values(sources).flatMap(s=>s.rows),history:[older],at:at+7*86400000};
  const items=geo.official(sample,7).items;
  assert.equal(items.length,8);
  for(const item of items){
    assert.equal(item.total,item.id==='SWE'?2:1);
    assert.equal(item.delta,0);
  }
  assert.equal(geo.official(sample,30).items[0].delta,null);
  sample.ready=4;sample.rows.pop();
  assert.equal(geo.official(sample,7).items[2].total,'≥1');
  assert.equal(geo.official({...sample,rows:[]},7).items[0].total,'—');
  assert.equal(geo.official(sample,7).items[0].delta,null);
  assert.equal(dailySample(sources,at+7200001),null);
  const now=Date.now();
  for(const s of Object.values(sources))s.success=now;
  let saved=[{at:now-91*86400000},{at:now-90*86400000}];
  const store={get:async()=>new Map(Object.entries({...sources,'geo-daily-v1':saved})),put:async(k,v)=>saved=v};
  await saveSample(store);await saveSample(store);
  assert.equal(saved.length,2);
  assert.equal(saved[1].counts.SWE,2);
  assert.equal(JSON.stringify(saved).includes('Sverige'),false);
  sources.no.status='TIMEOUT';
  assert.equal(dailySample(sources,now),null);
});
