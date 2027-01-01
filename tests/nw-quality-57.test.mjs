import test from 'node:test'
import assert from 'node:assert/strict'
import events from '../event-state.js'
import trace from '../staging-trace.js'
import brief from '../staging-brief.js'
import {collectEurope,feeds,parseFeed,coverage} from '../didm/europe.mjs'
const now=Date.UTC(2026,11,15,12)
const article={id:'a',url:'https://example.org/a',articlePublishedAt:new Date(now-60000).toISOString(),risk:{why:['temporal relevance (80)']}}
test('NW-TC-002 Norway · official dismissal preserves original report',()=>{
 const raw={...article,title:'Possible Norwegian airspace violation'}
 const old=events.reconcile(raw,null,[],{now})
 const update={linkedEventId:old.id,url:'https://www.forsvaret.no/example',publishedAt:now,title:'Airspace violation ruled out'}
 const next=events.reconcile(raw,old,[update],{now})
 assert.equal(next.status,'RESOLVED')
 assert.equal(next.active,false)
 assert.equal(old.sources.length,1)
 assert.deepEqual(next.sources[0],old.sources[0])
 assert.equal(next.sources.length,2)
 assert.equal(events.reconcile(raw,old,[{...update,url:'https://example.org/b'}],{now}).active,true)
})
test('NW-TC-003 PSE · cyber report alone does not establish a physical outage',()=>{
 const m=trace.model('news',{...article,title:'PSE cyberattack reported'},now)
 assert.equal(m.scope,'IT incident report')
 assert.match(m.gaps,/Physical operations: impact unconfirmed/)
})
test('NW-TC-004 GNSS · missing and partial samples cannot support conclusions',()=>{
 for(const observationCoverage of [undefined,{observed:0,expected:0,complete:true},{observed:2,expected:4}]){
  const m=trace.model('news',{...article,title:'GNSS observations',observationCoverage},now)
  assert.equal(m.mode,'Unknown')
  assert.equal(m.recent,false)
  assert.match(m.uncertainty,/incomplete/)
 }
})
test('NW-TC-005 Same original report, distinct copies and independent article',()=>{
 const a={...article,title:'Original'}
 const b={...article,id:'b',url:'https://example.net/b',title:'Revision',originUrl:a.url+'?utm_source=x',updatedAt:new Date(now-1000).toISOString()}
 const c={...b,id:'c',title:'Different story',originUrl:'https://example.org/c'}
 const report=brief.build({snapshot:{t:now,kind:'morning'},developments:[{article:a}],news:{articles:[a,b,c]}})
 assert.equal(report.news,2)
 assert.deepEqual(report.rows.map(r=>r.title),['Revision','Different story'])
})
test('European sources · strict dates, backoff, no follow-up fetch or automatic publication',async()=>{
 const item='<entry><title>Industrial disruption in defence industry</title><link rel="alternate" type="text/html" href="https://www.gov.uk/news/example"/><updated>2026-12-15T10:00:00Z</updated></entry>'
 const xml='<feed>'+item+item+'</feed>'
 assert.throws(()=>parseFeed(feeds[0],xml,now-86400000))
 assert.throws(()=>parseFeed(feeds[0],xml.replaceAll('gov.uk','example.org'),now))
 let calls=0
 const fetcher=async url=>{
  calls++
  return url===feeds[0].url?new Response(xml,{headers:{'content-type':'application/atom+xml'}}):new Response(null,{status:429,headers:{'retry-after':'86400'}})
 }
 const batch=await collectEurope([],now,fetcher)
 assert.equal(batch.queue.length,1)
 assert.equal(batch.queue[0].evidence.url,feeds[0].url)
 assert.equal(batch.queue[0].approved,undefined)
 assert.equal(coverage(batch.entries,now+9*3600000)[0].status,'STALE')
 await collectEurope(batch.entries,now+3600000,fetcher)
 assert.equal(calls,7)
})
