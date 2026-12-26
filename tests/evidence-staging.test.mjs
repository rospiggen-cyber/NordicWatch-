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
test('official extensions constrain permalinks, update dates and bill ids',()=>{
  const item='<item><link>https://www.consilium.europa.eu/en/press/press-releases/2026/12/14/energy-security/</link><title>Energy security</title><a10:updated>2026-12-16T10:00:00Z</a10:updated></item>';
  const xml='<rss><channel><title>Council of the EU</title>'+item+item+'</channel></rss>';
  assert.deepEqual(parse('council',xml,now),[{id:'2026/12/14/energy-security',date:'2026-12-14',title:'Energy security'}]);
  assert.throws(()=>parse('council',xml.replaceAll('www.consilium.europa.eu','example.com'),now));
  const n={id:123,korttittel:'Beredskap',sist_oppdatert_dato:'/Date('+Date.parse('2026-12-15T23:00Z')+'+0100)/'};
  assert.deepEqual(parse('no',JSON.stringify({saker_liste:[n,n,{...n,id:124,test:true}]}),now),[{id:'123',title:'Beredskap',date:'2026-12-16'}]);
  assert.equal(parse('prop',body([{...se,doktyp:'prop',dok_id:'HE031'}]),now).length,1);
  assert.throws(()=>parse('prop',body([se]),now));
});

import {press,parsePress,classify,regionalSnapshot} from '../cloudflare/evidence-staging.mjs';
test('regional links are canonical, publisher-bound, dated and stripped of text',()=>{
  const item=(url,title)=>'<item><title><![CDATA['+title+']]></title><link>'+url+'</link><pubDate>Thu, 17 Dec 2026 07:00:00 GMT</pubDate></item>';
  const data=new Map();
  for(const [key,feed] of Object.entries(press)){
    const base=new URL(feed).origin;
    const xml='<rss>'+item(base+'/a?utm_source=x','NATO and Sweden')+item(base+'/a','Other')+
      item(base+'/b','NATO and Sweden')+item('https://example.org/a','NATO')+'</rss>';
    const rows=parsePress(key,xml,now);
    assert.deepEqual(rows,[{at:now-3600000,url:base+'/a',mentions:['SWE'],tags:['Defence']}]);
    data.set(key,{rows,status:'OK',success:now});
  }
  assert.equal(regionalSnapshot(data,now).counts.SWE.mentions,8);
  data.delete('FIN');
  const partial=regionalSnapshot(data,now).counts;
  assert.equal(partial.SWE.mentions,undefined);
  assert.equal(partial.EST.strategic,1);
  assert.deepEqual(regionalSnapshot(data,now+7200001).counts,{});
});
test('relevance prefers explicit security terms over broad country or sport matches',()=>{
  for(const title of ['Russian football sanctions','Electric car sales','Sweden wins','NATO sporting events'])assert.deepEqual(classify(title),[]);
  for(const title of ['Netöryggi','Försvarsmakten','Forsvaret','Cyber incidents','Baltic Sea sabotage','NATO exercise','Strømbrudd'])assert.ok(classify(title).length);
});

test('Finnish and Swedish security terminology survives headline classification',()=>{
  const examples=[
    ['Suomessa havaittiin ohjus','Defence'],
    ['Suomessa havaittu risteilyohjus tuhottiin','Defence'],
    ['Puolustusvoimat tutkii risteilyohjuksen jäänteitä','Defence'],
    ['Finland undersöker en kryssningsrobot','Defence'],
    ['Rajalla havaittiin lennokki','Maritime & aviation'],
    ['Ilmatilan loukkausta tutkitaan','Maritime & aviation'],
    ['GPS-häiriöitä havaittiin','Hybrid threats'],
    ['Merikaapeli vaurioitui','Energy & infrastructure']
  ];
  for(const [title,tag] of examples)assert.ok(classify(title).includes(tag),`${title}: expected ${tag}`);
  for(const title of ['Suomen talous kasvaa','Sää Helsingissä','Jääkiekko: hurja ohjus maaliin','Ohjaus uudistuu'])assert.deepEqual(classify(title),[]);
});

test('Finnish missile report reaches strategic selection without retaining the headline or inferring attribution',()=>{
  // Synthetic replay, fixed clock, no network or assertion about a real incident.
  const url='https://yle.fi/a/example-fi-missile';
  const item='<item><title>Suomessa havaittu risteilyohjus tuhottiin</title><link>'+url+'</link><pubDate>Thu, 17 Dec 2026 07:00:00 GMT</pubDate></item>';
  const rows=parsePress('FIN','<rss>'+item+item+'</rss>',now);
  assert.equal(rows.length,1);
  assert.deepEqual(rows[0],{url,at:now-3600000,mentions:[],tags:['Defence']});
  const snapshot=regionalSnapshot(new Map([['FIN',{rows,status:'OK',success:now}]]),now);
  assert.equal(snapshot.counts.FIN.strategic,1);
  assert.equal(snapshot.counts.FIN.coverage,1);
  assert.deepEqual(regionalSnapshot(new Map([['FIN',{rows,status:'OK',success:now}]]),now+7200001).counts,{});
});
