// Fixed publication feeds. Never send watch topics, credentials or user input.
const hour=3600000,day=24*hour,stage='evidence-staging';
const feeds={
  council:'https://www.consilium.europa.eu/en/rss/pressreleases.ashx',
  prop:'https://data.riksdagen.se/dokumentlista/?doktyp=prop&sort=datum&sortorder=desc&utformat=json&sz=40',
  no:'https://data.stortinget.no/eksport/saker?sesjonid=2026-2027&format=json',
  se:'https://data.riksdagen.se/dokumentlista/?doktyp=fr&sort=datum&sortorder=desc&utformat=json&sz=80',
  eu:'https://ec.europa.eu/commission/presscorner/api/rss?language=en&pagesize=100'
};
const origin='https://nordicwatch-staging-51.rospiggen.workers.dev';
const fixture=x=>x&&(x.demo||x.synthetic||x.mock||x.test||x.traceTest||x.fixture);
function rss(text){
  if(/<!DOCTYPE|<!ENTITY|<(?:demo|synthetic|mock|test|fixture)\b/i.test(text)||
    !text.includes('<copyright>Copyright European Commission DG COMM</copyright>')||!text.trimEnd().endsWith('</rss>'))throw Error();
  const items=text.split('<item>').slice(1,101);
  return items.map(part=>{
    const item=part.split('</item>')[0];
    const url=item.match(/<link>([^<]+)<\/link>/)?.[1];
    const id=url?.match(/^https:\/\/ec\.europa\.eu\/commission\/presscorner\/detail\/en\/(ip_\d{2}_\d{1,6})$/)?.[1];
    const title=item.match(/<title>([^<]+)<\/title>/)?.[1]?.replaceAll('&amp;','&').replaceAll('&quot;','"').replaceAll('&apos;',"'");
    const date=Date.parse(item.match(/<pubDate>([^<]+)<\/pubDate>/)?.[1]);
    if(!id||!Number.isFinite(date)||/third.party|joint |copyright|all rights reserved|©/i.test(item))return null;
    return {id,title,date:new Date(date).toISOString()};
  });
}
function council(text){
  if(/<!DOCTYPE|<!ENTITY|<(?:demo|synthetic|mock|test|fixture)\b/i.test(text)||
    !text.includes('<channel><title>Council of the EU</title>')||!text.trimEnd().endsWith('</rss>'))throw Error();
  return text.split('<item>').slice(1,101).map(part=>{
    const item=part.split('</item>')[0];
    const id=item.match(/<link>https:\/\/www\.consilium\.europa\.eu\/en\/press\/press-releases\/(\d{4}\/\d\d\/\d\d\/[a-z0-9-]{1,220})\/<\/link>/)?.[1];
    const title=item.match(/<title>([^<]+)<\/title>/)?.[1]?.replaceAll('&amp;','&').replaceAll('&quot;','"').replaceAll('&apos;',"'");
    if(!id||!title||/joint statement|third.party|copyright|all rights reserved|©/i.test(item))return null;
    // The permalink supplies the publication day. a10:updated is not publication time.
    return {id,title,date:id.slice(0,10).replaceAll('/','-')};
  });
}
function parliament(text){
  const root=JSON.parse(text);
  if(fixture(root)||!Array.isArray(root?.saker_liste)||root.saker_liste.length>5000)throw Error();
  return root.saker_liste.map(d=>{
    const stamp=d?.sist_oppdatert_dato?.match?.(/^\/Date\((\d{13})\+0([12])00\)\/$/);
    if(!stamp||fixture(d)||!Number.isSafeInteger(d.id)||d.id<1||d.id>99999999)return null;
    return {id:String(d.id),title:d.korttittel,date:new Date(+stamp[1]+Number(stamp[2])*hour).toISOString().slice(0,10)};
  });
}
export function parse(key,text,now){
  let items;
  if(key==='se'||key==='prop'){
    const prop=key==='prop';
    const root=JSON.parse(text);
    if(fixture(root)||fixture(root?.dokumentlista)||!Array.isArray(root?.dokumentlista?.dokument))throw Error();
    items=root.dokumentlista.dokument.slice(0,80).map(d=>
      !fixture(d)&&d?.doktyp===(prop?'prop':'fr')&&typeof d.dok_id==='string'&&(prop?/^H[A-Z]03[1-9]\d{0,5}$/:/^H[A-Z]11[1-9]\d{0,5}$/).test(d.dok_id)
        ?{id:d.dok_id,title:d.titel,date:d.publicerad}:null);
  }else if(key==='eu')items=rss(text);
  else if(key==='no')items=parliament(text);
  else if(key==='council')items=council(text);
  else throw Error();
  const seen=new Set(),rows=[];
  for(const item of items){
    if(!item||typeof item.title!=='string'||typeof item.date!=='string')continue;
    const {id,date}=item,title=item.title.replace(/\s+/g,' ').trim(),ms=Date.parse(date);
    if(!title||title.length>280||/[<>\x00-\x1f@]|https?:|\b(?:fixture|synthetic)\b/i.test(title)||
      !Number.isFinite(ms)||ms>now||seen.has(id))continue;
    if(key!=='eu'&&date!==new Date(ms).toISOString().slice(0,10))continue;
    seen.add(id);
    rows.push({id,date,title});
  }
  if(!rows.length)throw Error();
  return rows.sort((a,b)=>b.date.localeCompare(a.date)).slice(0,100);
}
export function deadline(value,now,status){
  const seconds=/^\d+$/.test(value);
  let t=seconds?now+Number(value)*1000:/GMT$/i.test(value)?Date.parse(value):NaN;
  if(t>8640000000000000)return 8640000000000000;
  if(!Number.isFinite(t)||t<=now)t=now+([401,403,429].includes(status)?day:hour);
  return Math.max(t,now+hour);
}
async function read(res){
  if(!res.body)throw Error();
  const reader=res.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
  let bytes=0,text='';
  for(;;){
    const {value,done}=await reader.read();
    if(done)return text+decoder.decode();
    bytes+=value.length;
    if(bytes>2000000){await reader.cancel();throw Error();}
    text+=decoder.decode(value,{stream:true});
  }
}
// Fixed publisher endpoints. Derive tags in memory, never store the RSS text.
export const press={
  SWE:'https://www.svt.se/rss.xml',
  NOR:'https://www.aftenposten.no/rss',
  FIN:'https://yle.fi/rss/news',
  DNK:'https://cphpost.dk/feed/',
  ISL:'https://www.ruv.is/rss/frettir',
  EST:'https://news.err.ee/rss',
  LVA:'https://eng.lsm.lv/rss/',
  LTU:'https://www.lrt.lt/en/news-in-english?rss='
};
const topics=[
  ['Cyber security',/cyber|ransomware|malware|data breach|dataintrång|dataangrep|nettangrep|netöryggi|netárás|it-attack|ddos|security vulnerability/],
  ['Defence',/\bnato\b|militär|militær|military|defen[cs]e (plan|minister|forces|budget|system|spending|industry)|armed forces|försvarsmakt|forsvaret|forsvarsminister|missile|air defence|landmine|loftvarn|hernað|heræfing/],
  ['Hybrid threats',/sabotage|hybrid (war|attack|threat)|hybridhot|hybridtrussel|espionage|spionage|spionasje|disinformation|påverkansoperation|gps (jamming|spoofing)|gps-störning/],
  ['Energy & infrastructure',/power (grid|outage|plant)|electricity (market|grid|supply)|blackout|nuclear (plant|power)|undersea cable|subsea cable|pipeline|critical infrastructure|elnät|kraftnett|strömavbrott|strømbrudd|rafmagnsleysi|kärnkraft|sjökabel|sjøkabel|energiförsörjning/],
  ['Maritime & aviation',/airspace|airspace violation|luftrom|luftrum|lofthelgi|shadow fleet|skuggflott|skyggeflåt|maritime security|coast guard|kustbevak|kystvakt|landhelgisgæsl|airport (closed|closure)|shipping disruption/],
  ['Civil preparedness',/civil (defen[cs]e|protection)|emergency preparedness|state of emergency|totalförsvar|beredskap|almannavarn|evacuation order|evakueringsorder|rýming/],
  ['Economic security',/sanctions|sanktioner|sanksjoner|export controls|trade embargo|supply chain disruption|critical minerals|strategic reserves/],
  ['Geopolitics',/ceasefire|peace talks|vapenstillestånd|vapenvila|våpenhvile|vopnahlé|baltic tensions|border (security|closure|incursion)|invasion|ukrain.*(attack|angrep|angrepp|krig|war|support|aid|stöd)|(?:angrep|krig|war|attack|stöd|aid).*ukrain/]
];
// Finnish and Swedish security terminology is evaluated on the same in-memory
// headline as the existing topic dictionary. This adds relevance tags only;
// it does not establish an incident, location, attribution or threat level.
const regionalSecurityTerms=[
  ['Defence',/(?<![\p{L}\p{N}])(?:(?:risteily|ilmatorjunta|torjunta|meri|täsmä)?ohju(?:s|kse|ksi)\p{L}*|(?:kryssnings|luftvärns)robot\p{L}*|ballistisk\p{L}*\s+robot\p{L}*)(?![\p{L}\p{N}])/u],
  ['Maritime & aviation',/(?<![\p{L}\p{N}])(?:ilmatilan\s+loukkau\p{L}*|alueloukkau\p{L}*|luftrumskränk\p{L}*)(?![\p{L}\p{N}])/u],
  ['Hybrid threats',/(?<![\p{L}\p{N}])(?:(?:gps|gnss)[\s-]*häiri\p{L}*|satelliittipaikannuksen\s+häiri\p{L}*)(?![\p{L}\p{N}])/u],
  ['Energy & infrastructure',/(?<![\p{L}\p{N}])(?:meri|tietoliikenne|sähkö)kaapel\p{L}*(?![\p{L}\p{N}])/u]
];
export function classify(title){
  const text=title.normalize('NFC').toLowerCase();
  if(/football|fotboll|fotball|hockey|jääkiekko|jalkapallo|championship|sporting events|eurovision|olympic|olympiad|knattspyrn|íþrótt|champions league|box office|film festival|video game/.test(text))return [];
  const found=new Set([...topics,...regionalSecurityTerms].filter(([,pattern])=>pattern.test(text)).map(([label])=>label));
  // Avoid tagging unrelated consumer drones: require an explicit incident or
  // security context with a Finnish/Swedish drone term.
  if(/(?<![\p{L}\p{N}])(?:lennok\p{L}*|droon\p{L}*|drönar\p{L}*)(?![\p{L}\p{N}])/u.test(text)&&
     /rajalla|rajan|ilmatila|puolustusvoim|rajavartiolaitos|havaitti|havaittu|ammuttiin|tuhottiin|luftrum|gräns|militär|skjutits|sköts|observerad/.test(text))found.add('Maritime & aviation');
  return topics.map(([label])=>label).filter(label=>found.has(label));
}
function field(item,key){
  const value=item.match(new RegExp('<'+key+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+key+'>','i'))?.[1].trim()||'';
  return value.replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/,'$1').replaceAll('&amp;','&').trim();
}
export function parsePress(key,xml,now){
  if(/<!DOCTYPE|<!ENTITY|<(?:fixture|mock|synthetic|demo|test)\b/i.test(xml)||!/<\/rss>\s*$/i.test(xml))throw Error();
  const origin=new URL(press[key]).origin;
  const links=new Set(),titles=new Set(),rows=[];
  for(const chunk of xml.split(/<item(?:\s[^>]*)?>/i).slice(1,151)){
    const item=chunk.split('</item>')[0];
    const title=field(item,'title').replace(/\s+/g,' ').normalize('NFC');
    const at=Date.parse(field(item,'pubDate'));
    if(!title||title.length>400||/[<>]|\b(fixture|synthetic)\b/i.test(title)||!Number.isFinite(at)||at<=0||at>now)continue;
    let u;
    try{u=new URL(field(item,'link'));}catch{continue;}
    if(u.origin!==origin||u.username||u.password||u.pathname==='/'||u.href.length>600)continue;
    u.hash='';u.search='';
    const signature=title.toLowerCase();
    if(links.has(u.href)||titles.has(signature))continue;
    links.add(u.href);titles.add(signature);
    const mentions=countries.filter(r=>r.match.test(title)).map(r=>r.id);
    rows.push({url:u.href,at,mentions,tags:classify(title)});
  }
  if(!rows.length)throw Error();
  return rows.sort((a,b)=>b.at-a.at).slice(0,100);
}
const pressKeys=Object.keys(press);
const pressHistory='regional-v1';
export function regionalSnapshot(data,now){
  const sources={},counts={};
  for(const key of pressKeys){
    const feed=data.get(key);
    const fresh=feed?.status==='OK'&&feed.success<=now&&feed.success>=now-2*hour;
    const rows=fresh?feed.rows.filter(r=>r.at>now-day&&r.at<=now):[];
    sources[key]={status:fresh?'OK':feed?.status==='OK'?'STALE':feed?.status||'STARTING',success:feed?.success,rows};
    if(fresh)counts[key]={coverage:rows.length,strategic:rows.filter(r=>r.tags.length).length};
  }
  if(Object.keys(counts).length===pressKeys.length){
    const rows=Object.values(sources).flatMap(f=>f.rows);
    for(const key of pressKeys)counts[key].mentions=rows.filter(r=>r.mentions.includes(key)).length;
  }
  return {sources,counts};
}
async function saveRegional(store){
  const data=await store.get([...pressKeys,pressHistory]),at=Date.now();
  const today=Math.floor(at/day);
  const history=(data.get(pressHistory)||[]).filter(s=>Math.floor(s.at/day)>=today-90);
  const {counts}=regionalSnapshot(data,at);
  if(Object.keys(counts).length){
    const last=history.at(-1);
    if(Math.floor(last?.at/day)===today){
      if(Object.keys(last.counts).length>Object.keys(counts).length)return;
      history.pop();
    }
    history.push({at,counts});
  }
  await store.put(pressHistory,history);
}

export async function collect(store,key,now,send=fetch,clock=Date.now){
  const regional=Object.hasOwn(press,key);
  if(!regional&&!Object.hasOwn(feeds,key))throw Error('Unknown publication feed');
  const json=['no','se','prop'].includes(key);
  const old=await store.get(key);
  if(old&&(!Number.isSafeInteger(old.next)||old.next>now))return;
  const state={checked:now,next:now+hour,status:'PENDING',http:null,success:old?.success??null,rows:old?.rows||[],attempts:(old?.attempts||0)+1,limited:old?.limited||0};
  await store.put(key,state);
  try{
    const res=await send(regional?press[key]:feeds[key],{redirect:'manual',signal:AbortSignal.timeout(20000),headers:{
      Accept:json?'application/json':'application/rss+xml','User-Agent':'NordicWatch-Evidence-Staging/5.3'}});
    state.http=res.status;
    if(!res.ok){
      state.status=res.status===429?'RATE_LIMITED':'UPSTREAM_ERROR';
      state.next=deadline(res.headers.get('Retry-After'),clock(),res.status);
      if(res.status===429)state.limited++;
    }else{
      const type=res.headers.get('content-type')||'';
      if(!(json?/^application\/json\b/i:/^(application\/(rss\+)?xml|text\/xml)\b/i).test(type))throw Error();
      const rows=(regional?parsePress:parse)(key,await read(res),clock());
      state.rows=rows;
      state.success=clock();
      state.status='OK';
    }
  }catch(e){
    state.status=['TimeoutError','AbortError'].includes(e?.name)?'TIMEOUT':state.http?'INVALID_DATA':'NETWORK_ERROR';
  }
  await store.put(key,state);
}
function response(data,status=200){
  return Response.json({stage,...data},{status,headers:{'Access-Control-Allow-Origin':origin,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}
// Keep literal name patterns in sync with staging-geographic.js (covered by parity test).
  const countries=[
    ['ISL','Iceland','ísland'],
    ['NOR','Norway','norge|noreg'],
    ['SWE','Sweden','sverige'],
    ['FIN','Finland','suomi'],
    ['DNK','Denmark','danmark'],
    ['EST','Estonia','estland|eesti'],
    ['LVA','Latvia','lettland|latvija'],
    ['LTU','Lithuania','litauen|lietuva']
  ].map(([id,name,aliases])=>({id,
    match:new RegExp('(?<![\\p{L}\\p{N}_])(?:'+name+'|'+aliases+')(?![\\p{L}\\p{N}_])','iu')}));

export function dailySample(sources,now){
  const counts=Object.fromEntries(countries.map(r=>[r.id,0]));
  const sizes={};
  for(const key of Object.keys(feeds)){
    const feed=sources[key];
    if(feed?.status!=='OK'||!Number.isSafeInteger(feed.success)||feed.success>now||
       now-feed.success>2*hour||!feed.rows?.length||feed.rows.length>100)return null;
    sizes[key]=feed.rows.length;
    for(const row of feed.rows){
      if(fixture(row)||!row.title)return null;
      for(const r of countries)if(r.match.test(row.title.normalize('NFC')))counts[r.id]++;
    }
  }
  return {at:now,counts,sizes};
}
const historyKey='geo-daily-v1';
export async function saveSample(store){
  const data=await store.get([...Object.keys(feeds),historyKey]);
  const now=Date.now(),today=Math.floor(now/day);
  const history=(data.get(historyKey)||[]).filter(x=>Math.floor(x.at/day)>=today-90);
  const sample=dailySample(Object.fromEntries(data),now);
  if(sample){
    if(Math.floor(history.at(-1)?.at/day)===today)history.pop();
    history.push(sample);
  }
  await store.put(historyKey,history);
}
export class EvidenceIndex{
  constructor(ctx){this.store=ctx.storage;}
  async alarm(){
    // Schedule first so an upstream failure cannot stop subsequent collections.
    await this.store.setAlarm(Date.now()+hour+5000);
    await Promise.all(Object.keys(feeds).map(key=>collect(this.store,key,Date.now())));
    await saveSample(this.store);
    // Keep press failures independent of official sampling.
    await Promise.all(pressKeys.map(key=>collect(this.store,key,Date.now())));
    await saveRegional(this.store);
  }
  async fetch(req){
    const now=Date.now(),sources={};
    const alarm=await this.store.getAlarm();
    // Bootstrap newly added feeds once. Existing per-source reservations still apply.
    if(alarm===null||(alarm>now+5000&&!await this.store.get('SWE')))await this.store.setAlarm(now+1500);
    // Seed from existing validated cache on upgrade, without extra publisher requests.
    if(!await this.store.get(historyKey))await saveSample(this.store);
    const snapshot=await this.store.get([...Object.keys(feeds),historyKey,...pressKeys,pressHistory]);
    for(const key of Object.keys(feeds)){
      const {rows=[],...info}=snapshot.get(key)||{status:'STARTING'};
      const stale=!info.success||now-info.success>2*hour;
      const available=info.success&&now-info.success<=day?rows:[];
      sources[key]={...info,stale,count:available.length};
      if(new URL(req.url).pathname==='/publications')sources[key].rows=available;
    }
    const regional=regionalSnapshot(snapshot,now).sources;
    const full=new URL(req.url).pathname==='/publications';
    for(const feed of Object.values(regional)){
      feed.count=feed.rows.length;
      if(!full)delete feed.rows;
    }
    return response({sources,geoDaily:snapshot.get(historyKey),regional,regionalDaily:full?snapshot.get(pressHistory):undefined});
  }
}
export default {
  async fetch(req,env){
    const url=new URL(req.url);
    if(req.method!=='GET'||url.search||!['/health','/publications'].includes(url.pathname))return response({status:'NOT_FOUND'},404);
    try{return await env.INDEX.get(env.INDEX.idFromName('publications-v1')).fetch(req);}
    catch{return response({status:'STORAGE_ERROR'},503);}
  }
};
