import test from 'node:test';
import assert from 'node:assert/strict';
import trace from '../staging-trace.js';
const now=Date.parse('2026-12-15T14:00:00Z');
const iso=delta=>new Date(now+delta).toISOString();
const read=(kind,r)=>trace.model(kind,r,now);
const record={timestamp:now-60000,sourceUrl:'https://example.org/report?token=hidden#private'};
const news={url:record.sourceUrl,articlePublishedAt:iso(-60000),timestampSource:'publishedAt',risk:{why:['temporal relevance (80)']}};
const sample={snapshotAt:iso(-60000),now:now/1000,source:'adsb.lol',live:false,observation:'DELAYED_CACHED_PUBLIC_ADSB',ac:[]};

test('a cache position uses the aged position field once and has limited scope',()=>{
  const a={lat:57,lon:12,seen_pos:73};
  assert.equal(read('air',a).mode,'Unknown');
  trace.capture({...sample,ac:[a]});
  const m=read('air',a);
  assert.equal(m.mode,'Observed');assert.match(m.timestamp,/13:58:47 UTC/);
  assert.match(m.scope,/Position only/);assert.match(m.gaps,/partial/i);
  assert.equal(trace.model('air',a,now+700000).mode,'Unknown');
  assert.equal(read('snapshot',sample).mode,'Observed');
  assert.equal(read('snapshot',{...sample,live:true}).mode,'Unknown');
});
test('a provider label on an import is not proof of provenance',()=>{
  const r={...record,source:{name:'Fintraffic AIS'},type:'vessel_position',lat:59,lon:20};
  assert.equal(read('maritime',r).mode,'Unknown');
  trace.registerAIS([r]);
  assert.equal(read('maritime',r).mode,'Observed');
  assert.equal(read('maritime',{...r}).mode,'Unknown');
  assert.equal(trace.model('maritime',r,now+1800001).quality,'Stale');
});
test('a sourced relevance explanation is assessed, never a verified incident',()=>{
  const m=read('news',news);
  assert.equal(m.mode,'Assessed');assert.match(m.timestamp,/Publication/);
  assert.match(m.scope,/Relevance/);assert.ok(m.basis);
  for(const field of [{risk:{}},{risk:{why:[]}},{url:null},{articlePublishedAt:iso(1000)},{timeStatus:'TIME_UNCERTAIN'}])
    assert.equal(read('news',{...news,...field}).mode,'Unknown');
  assert.match(read('news',{...news,timestampSource:'updatedAt'}).timestamp,/Updated/);
  assert.match(read('news',{...news,timestampSource:'seendate'}).timestamp,/Indexed/);
});
test('a geographic assessment needs a dated source, original record and explanation',()=>{
  const match={...record,linkedHotspot:'Region',originalRecord:record,reason:'Signal region matches Region.'};
  assert.equal(read('match',match).mode,'Assessed');
  for(const delta of [{originalRecord:null},{reason:''},{linkedHotspot:null},{timestamp:null},{originalRecord:{mock:true}}])
    assert.equal(read('match',{...match,...delta}).mode,'Unknown');
});
test('examples and test data never acquire observed or assessed status',()=>{
  for(const field of [{mock:true},{test:true},{seed:true},{source:{quality:'mock'}},{demo:true},{synthetic:true},{tags:['mock']},{traceTest:true}]){
    for(const [kind,row] of [['news',news],['snapshot',sample]]){
      const m=read(kind,{...row,...field});
      assert.equal(m.mode,'Unknown');assert.ok(m.flag);
    }
  }
  trace.rememberExamples([{seed:true,id:'abc'}]);
  assert.equal(read('record',{...record,id:'event-abc'}).flag,'EXAMPLE');
  assert.equal(read('demo',{}).flag,'TEST DATA');
});
test('missing, future and date-only timestamps never manufacture an observation',()=>{
  for(const timestamp of [null,undefined,'bad',0,NaN,'2026-02-31','2026-01-01T12:00:00']){
    assert.equal(read('record',{...record,timestamp}).timestamp,'Unknown');
  }
  const fixture=read('fixture',{...record,timePrecision:'DATE'});
  assert.match(fixture.timestamp,/date only/);assert.doesNotMatch(fixture.timestamp,/13:59/);
  const event=read('event',{...record,startTime:iso(5000)});
  assert.match(event.timestamp,/Scheduled/);assert.equal(event.mode,'Unknown');
});
test('five visible fields are present even without data and never include raw URLs or markup',()=>{
  for(const value of [null,record,{sourceUrl:'https://user:pass@example.org/x',title:'<img onerror=alert()>'}]){
    const output=trace.html('record',value);
    for(const field of ['Source','Timestamp','Data quality','Uncertainty','Data gaps'])assert.ok(output.includes(field));
    assert.doesNotMatch(output,/token|private|pass|img|onerror|https:/i);
  }
  assert.equal(read('record',record).source,'example.org');
  assert.equal(read('empty',{}).mode,'Unknown');
});
test('collector evidence retains the original clock and test flag without changing the collector payload',()=>{
  const input={id:'fixture'},row={timestamp:now};
  trace.link(input,'news',{...news,traceTest:true});
  trace.inherit(input,row);
  const m=read('record',row);
  assert.equal(m.flag,'TEST DATA');
  assert.match(m.timestamp,/Publication/);
  assert.deepEqual(row,{timestamp:now});
});
test('untrusted assessment labels and free text cannot supply evidence',()=>{
  const bad={...news,risk:{why:['secret=hidden']},evidence:'OBSERVED'};
  assert.equal(read('news',bad).mode,'Unknown');
  assert.doesNotMatch(trace.html('news',bad),/secret|hidden/);
  assert.match(read('news',news).basis,/temporal relevance/);
});
