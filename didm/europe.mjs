// Feed metadata only. Never fetch an item URL or persist source prose.
const hour=3600000, day=24*hour
const uk=(name,slug)=>({name,url:'https://www.gov.uk/government/organisations/'+slug+'.atom',kind:'updated',origin:'GOV.UK',days:30})
export const feeds=[
 uk('UK Ministry of Defence','ministry-of-defence'),
 uk('UK Department for Transport','department-for-transport'),
 uk('UK Health and Safety Executive','health-and-safety-executive'),
 uk('UK NCSC on GOV.UK','national-cyber-security-centre'),
 {name:'EASA',url:'https://www.easa.europa.eu/en/newsroom-and-events/news/feed.xml',kind:'published',origin:'EASA',days:30},
 {name:'CERT-FR · bulletins',url:'https://cert.cyber.gouv.fr/actualite/feed/',kind:'published',origin:'ANSSI',days:30},
 {name:'CERT-FR · studies',url:'https://cert.cyber.gouv.fr/cti/feed/',kind:'published',origin:'ANSSI',days:90}
]
const ukPath=/^https:\/\/www\.gov\.uk\/[a-z0-9/-]+$/
const agencyPath=/^https:\/\/www\.easa\.europa\.eu\/(?:en\/)?newsroom-and-events\/[a-z0-9/-]+$/
const frPath=/^https:\/\/(?:www\.)?cert\.cyber\.gouv\.fr\/(?:actualite|cti)\/CERTFR-\d{4}-(?:ACT|CTI)-\d+\/$/
export function parseFeed(feed,text,now){
 const atom=feed.kind==='updated'
 if(!feeds.includes(feed)||/<!DOCTYPE|<!ENTITY/i.test(text)||!(atom?/<\/feed>\s*$/:/<\/rss>\s*$/).test(text))throw Error('Invalid feed')
 const blocks=text.split(atom?'<entry>':'<item>')
 if(blocks.length<2||blocks.length>151)throw Error('Invalid size')
 const rows=new Map()
 for(const block of blocks.slice(1)){
  const [item,end]=block.split(atom?'</entry>':'</item>')
  if(end===undefined)throw Error('Incomplete document')
  const url=atom?item.match(/<link rel="alternate" type="text\/html" href="([^"]+)"/)?.[1]:item.match(/<link>([^<]+)<\/link>/)?.[1]?.trim()
  const date=atom?item.match(/<updated>([^<]+)<\/updated>/)?.[1]:item.match(/<pubDate>([^<]+)<\/pubDate>/)?.[1]
  const title=item.match(/<title>([^<]{1,400})<\/title>/)?.[1]
  if(!title||!url||url.length>350||!(atom?ukPath:feed.origin==='EASA'?agencyPath:frPath).test(url)||/\b(?:fixture|synthetic|mock)\b/i.test(title))continue
  const at=Date.parse(date)
  if(!/(?:Z|GMT|[+-]\d{4})$/.test(date)||!Number.isSafeInteger(at)||at<946684800000||at>now)continue
  const match=/\b(?:defen[cs]e industr\w*|ammunition|munitions|arms manufactur\w*|industrie de défense)\b/i.test(title)&&
    /\b(fire|explosion|shutdown|production stoppage|industrial disruption|incendie|interruption de production)\b/i.test(title)&&
    !/\b(drill|exercise|training|consultation|prevention|guidance|simulation|exercice)\b/i.test(title)
  if(!rows.has(url)||at>rows.get(url).at)rows.set(url,{at,match})
 }
 if(!rows.size)throw Error('No valid dated items')
 return rows
}
async function load(feed,now,fetcher){
 const res=await fetcher(feed.url,{redirect:'error',signal:AbortSignal.timeout(6000),headers:{accept:'application/atom+xml, application/rss+xml, application/xml, text/xml'}})
 if(!res.ok){
  await res.body?.cancel()
  const retry=res.headers.get('retry-after')
  const delay=/^\d+$/.test(retry)?Number(retry)*1000:Date.parse(retry)-now
  return {status:res.status===429?'RATE_LIMITED':[401,403].includes(res.status)?'DISABLED':'FETCH_FAILED',delay:Number.isFinite(delay)&&delay>0?delay:0}
 }
 if(!/xml/i.test(res.headers.get('content-type')||'')){await res.body?.cancel();throw Error()}
 const reader=res.body.getReader(),decoder=new TextDecoder()
 let bytes=0,text=''
 for(;;){
  const {value,done}=await reader.read()
  if(done)break
  if((bytes+=value.length)>256000){await reader.cancel();throw Error()}
  text+=decoder.decode(value,{stream:true})
 }
 const rows=parseFeed(feed,text+decoder.decode(),now)
 const latest=Math.max(...[...rows.values()].map(x=>x.at))
 const queue=[]
 for(const [url,{match,at}] of rows){
   if(!match||now-at>30*day)continue
   const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(url))
   const id=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
   const published=new Date(at).toISOString().slice(0,10)
   queue.push({category:'unspecified',date:published,sector:'unknown',evidence:{id,published,retrieved:new Date(now).toISOString().slice(0,10),publisher:feed.name+' · '+feed.kind,lineage:feed.origin,type:'official',url:feed.url}})
 }
 return {status:now-latest>feed.days*day?'STALE':'OK',success:now,count:rows.size,latest,queue}
}
export async function collectEurope(previous,now,fetcher=fetch){
 const entries=[],queue=[]
 for(const f of feeds){
  const old=previous?.find(x=>x.name===f.name)
  if(old?.status==='DISABLED'||old?.next>now){entries.push(old);continue}
  let result
  try{result=await load(f,now,fetcher)}catch{result={status:'FETCH_FAILED'}}
  const {queue:leads,delay,...meta}=result
  if(meta.status==='OK')queue.push(...leads)
  const errors=meta.success?0:(old?.errors||0)+1
  entries.push({name:f.name,kind:f.kind,url:f.url,origin:f.origin,success:old?.success??null,latest:old?.latest??null,count:null,...meta,errors,checked:now,
   next:now+Math.max(delay||0,Math.min(24,5*2**Math.min(errors,3))*hour)+Math.floor(Math.random()*60000)})
 }
 return {entries,queue}
}
export function coverage(entries,now){
 return (entries||[]).map(({name,kind,url,origin,latest,success,status,count})=>({
  name,kind,url,origin,latest,success,count,status:status==='OK'&&(now-success>8*hour||now-latest>day*feeds.find(f=>f.name===name).days)?'STALE':status
 }))
}
