// Fixed publication feeds. Never send watch topics, credentials or user input.
const hour=3600000,day=24*hour,stage='evidence-staging';
const feeds={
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
export function parse(key,text,now){
  let items;
  if(key==='se'){
    const root=JSON.parse(text);
    if(fixture(root)||fixture(root?.dokumentlista)||!Array.isArray(root?.dokumentlista?.dokument))throw Error();
    items=root.dokumentlista.dokument.slice(0,80).map(d=>
      !fixture(d)&&d?.doktyp==='fr'&&typeof d.dok_id==='string'&&/^H[A-Z]11[1-9]\d{0,5}$/.test(d.dok_id)
        ?{id:d.dok_id,title:d.titel,date:d.publicerad}:null);
  }else if(key==='eu')items=rss(text);
  else throw Error();
  const seen=new Set(),rows=[];
  for(const item of items){
    if(!item||typeof item.title!=='string'||typeof item.date!=='string')continue;
    const {id,date}=item,title=item.title.replace(/\s+/g,' ').trim(),ms=Date.parse(date);
    if(!title||title.length>280||/[<>\x00-\x1f@]|https?:|\b(?:fixture|synthetic)\b/i.test(title)||
      !Number.isFinite(ms)||ms>now||seen.has(id))continue;
    if(key==='se'&&date!==new Date(ms).toISOString().slice(0,10))continue;
    seen.add(id);
    rows.push({id,date,title});
  }
  if(!rows.length)throw Error();
  return rows.sort((a,b)=>b.date.localeCompare(a.date));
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
export async function collect(store,key,now,send=fetch,clock=Date.now){
  const old=await store.get(key);
  if(old&&(!Number.isSafeInteger(old.next)||old.next>now))return;
  const state={checked:now,next:now+hour,status:'PENDING',http:null,success:old?.success??null,rows:old?.rows||[],attempts:(old?.attempts||0)+1,limited:old?.limited||0};
  await store.put(key,state);
  try{
    const res=await send(feeds[key],{redirect:'manual',signal:AbortSignal.timeout(20000),headers:{
      Accept:key==='se'?'application/json':'application/rss+xml','User-Agent':'NordicWatch-Evidence-Staging/4.5'}});
    state.http=res.status;
    if(!res.ok){
      state.status=res.status===429?'RATE_LIMITED':'UPSTREAM_ERROR';
      state.next=deadline(res.headers.get('Retry-After'),clock(),res.status);
      if(res.status===429)state.limited++;
    }else{
      const type=res.headers.get('content-type')||'';
      if(!(key==='se'?/^application\/json\b/i:/^(application\/(rss\+)?xml|text\/xml)\b/i).test(type))throw Error();
      const rows=parse(key,await read(res),clock());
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
export class EvidenceIndex{
  constructor(ctx){this.store=ctx.storage;}
  async alarm(){
    // Schedule first so an upstream failure cannot stop subsequent collections.
    await this.store.setAlarm(Date.now()+hour+5000);
    await Promise.all(Object.keys(feeds).map(key=>collect(this.store,key,Date.now())));
  }
  async fetch(req){
    const now=Date.now(),sources={};
    if(await this.store.getAlarm()===null)await this.store.setAlarm(now+1500);
    for(const key of Object.keys(feeds)){
      const {rows=[],...info}=await this.store.get(key)||{status:'STARTING'};
      const stale=!info.success||now-info.success>2*hour;
      const available=info.success&&now-info.success<=day?rows:[];
      sources[key]={...info,stale,count:available.length};
      if(new URL(req.url).pathname==='/publications')sources[key].rows=available;
    }
    return response({sources});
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
