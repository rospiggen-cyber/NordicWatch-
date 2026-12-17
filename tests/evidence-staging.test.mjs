import test from 'node:test';
import assert from 'node:assert/strict';
import worker,{parse,collect,deadline} from '../cloudflare/evidence-staging.mjs';
const now=Date.parse('2026-12-17T08:00Z');
const se={doktyp:'fr',dok_id:'HE1138',titel:'GNSS',publicerad:'2026-12-16',text:'private'};
const body=rows=>JSON.stringify({dokumentlista:{dokument:rows}});
const rss=(id,title='Baltic')=>'<item><title>'+title+'</title><link>https://ec.europa.eu/commission/presscorner/detail/en/'+id+'</link><pubDate>Wed, 16 Dec 2026 17:38:26 GMT</pubDate></item>';
test('select only approved metadata, deduplicate and drop fixtures and malformed dates',()=>{
  assert.deepEqual(parse('se',body([se,se,{...se,dok_id:'HE1139',mock:true},{...se,dok_id:'HE1140',publicerad:'2027-01-01'}]),now),
    [{id:'HE1138',date:'2026-12-16',title:'GNSS'}]);
  assert.throws(()=>parse('se',body([]),now));
  assert.throws(()=>parse('other','',now));
});
test('only Commission IP releases, no joint statements, markup or third party links',()=>{
  const text='<rss><copyright>Copyright European Commission DG COMM</copyright>'+rss('ip_26_1')+rss('jp_26_2')+rss('ip_26_3','Joint statement')+rss('ip_26_4','<img>')+rss('ip_26_5').replace('ec.europa.eu','example.org')+'</rss>';
  assert.deepEqual(parse('eu',text,now).map(x=>x.id),['ip_26_1']);
  assert.throws(()=>parse('eu','<!DOCTYPE x>'+text,now));
});
test('hourly reservations, Retry-After and invalid input preserve previous timestamp',async()=>{
  const store=new Map();store.put=(k,v)=>store.set(k,structuredClone(v));
  let n=0;
  const run=(time,res)=>collect(store,'se',time,async(url,o)=>{
    n++;assert.equal(o.redirect,'manual');assert.equal(new URL(url).hostname,'data.riksdagen.se');return res;
  },()=>time);
  await run(now,Response.json(JSON.parse(body([se]))));
  await run(now+1);
  await run(now+3600000,new Response(null,{status:429,headers:{'Retry-After':'7200'}}));
  await run(now+7200000);
  assert.equal(n,2);
  assert.equal(store.get('se').status,'RATE_LIMITED');
  await run(now+10800000,Response.json({}));
  assert.equal(store.get('se').status,'INVALID_DATA');
  assert.equal(store.get('se').success,now);
  assert.equal(store.get('se').rows.length,1);
  assert.equal(deadline(null,now,429),now+86400000);
  assert.equal(deadline(new Date(now+2*86400000).toUTCString(),now,429),now+2*86400000);
});
test('no manual refresh, custom URL or credential forwarding',async()=>{
  for(const [path,method] of [['/publications?url=x','GET'],['/health','POST'],['/tick','GET']])
    assert.equal((await worker.fetch(new Request('https://localhost'+path,{method}),{})).status,404);
  assert.equal((await worker.fetch(new Request('https://localhost/health'),{})).status,503);
});
