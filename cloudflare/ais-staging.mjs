// Fixed Fintraffic endpoints. Only one staging object may contact the provider.
const origin='https://nordicwatch-staging-51.rospiggen.workers.dev';
const base='https://meri.digitraffic.fi/api/ais/v1/';
const interval=600000,day=86400000;
const MAX=300;
function category(n){
  if(!Number.isInteger(n))return;
  if(n===30)return 'Fishing';
  if(n>=60&&n<70)return 'Passenger';
  if(n>=70&&n<80)return 'Cargo';
  if(n>=80&&n<90)return 'Tanker';
}
function test(x){return x&&(x.test||x.demo||x.mock||x.synthetic||x.traceTest||x.fixture);}
const id=x=>/^[2-7]\d{8}$/.test(String(x));
export function select(locations,vessels,now){
  if(test(locations)||locations?.type!=='FeatureCollection'||!Array.isArray(locations.features)||!Array.isArray(vessels)||test(vessels))throw Error('schema');
  const types=new Map();
  for(const v of vessels){
    if(test(v)||!id(v?.mmsi)||!Number.isSafeInteger(v.timestamp)||v.timestamp>now||now-v.timestamp>7*day)continue;
    const k=String(v.mmsi);
    if(!types.has(k)||v.timestamp>=types.get(k).at)types.set(k,{at:v.timestamp,type:category(v.shipType)});
  }
  const unique=new Map();
  for(const f of locations.features){
    const p=f?.properties,k=String(f?.mmsi??p?.mmsi),type=types.get(k)?.type;
    if(!type||!p||test(f)||test(p)||test(f.geometry)||String(p.mmsi??k)!==k||f.geometry?.type!=='Point'||!Array.isArray(f.geometry.coordinates))continue;
    const [lon,lat]=f.geometry.coordinates,at=p.timestampExternal;
    if(!Number.isFinite(lon)||!Number.isFinite(lat)||lon<9.5||lon>31||lat<53.3||lat>66.4||(lat>59.4&&lon<16)||
      !Number.isSafeInteger(at)||at>now||now-at>1800000||unique.get(k)?.at>=at)continue;
    unique.set(k,{type,at,lat:Math.round(lat*100)/100,lon:Math.round(lon*100)/100});
  }
  // Approximate sampling windows only. Reserve up to 20 recent rows per
  // populated window before filling remaining slots by recency.
  const sorted=[...unique.values()].sort((a,b)=>b.at-a.at);
  // Same ordered display windows as staging-ais.js. Count each rounded row once.
  const windows=[[55.2,12,56.3,13.3],[56.3,9.5,59.4,13.3],[60.5,16,66.4,26],
    [59,23,60.5,31],[53.3,13.3,59,31],[59,13.3,60.5,23],[53.3,9.5,66.4,31]];
  const regionalV1=windows.map(()=>0);
  for(const {lat,lon} of sorted){
    const i=windows.findIndex(([s,w,n,e])=>lat>=s&&lat<=n&&lon>=w&&lon<=e);
    if(i<0)throw Error('schema');
    regionalV1[i]++;
  }
  const sizes=new Map(),selected=new Set();
  for(const row of sorted){
    const {lon,lat}=row;
    const area=lon>=12&&lon<=13.3&&lat>=55.2&&lat<=56.3?'sound':
      lon<=13.3&&lat>=56&&lat<=59.4?'west':lat>=61.5?'north':
      lat>=58.5&&lon>=19?'finland':'other';
    const size=sizes.get(area)||0;
    if(size<20){selected.add(row);sizes.set(area,size+1);}
  }
  for(const row of sorted){
    if(selected.size>=MAX)break;
    selected.add(row);
  }
  return {scope:'baltic-v1',at:now,received:locations.features.length,eligible:unique.size,regionalV1,
    rows:sorted.filter(row=>selected.has(row))};
}
function retry(header,now){
  const at=/^\d+$/.test(header)?now+Number(header)*1000:Date.parse(header);
  return Number.isFinite(at)&&at>now?at:0;
}
async function request(path,send){
  const res=await send(base+path,{headers:{'Digitraffic-User':'NordicWatch/Staging 2.2',Accept:'application/json','Accept-Encoding':'gzip'},
    signal:AbortSignal.timeout(15000),redirect:'manual'});
  if(!res.ok)throw {status:res.status,retry:res.headers.get('Retry-After')};
  if(Number(res.headers.get('Content-Length'))>4000000)throw {status:res.status,kind:'SIZE_LIMIT'};
  const text=await res.text();
  if(text.length>4000000)throw {status:res.status,kind:'SIZE_LIMIT'};
  try{return JSON.parse(text);}catch{throw {status:res.status,kind:'INVALID_JSON'};}
}
const hour=3600000;
const floorDay=now=>Math.floor(now/day)-90;
export function hourly(history,now){
  const slots=new Map();
  for(const h of (Array.isArray(history)?history.slice(-36):[])){
    if(!h||test(h)||h.scope!=='baltic-v1'||!Number.isSafeInteger(h.at)||h.at>now||h.at<floorDay(now)*day||
      !Number.isSafeInteger(h.eligible)||h.eligible<=0||h.eligible>10000000||
      h.count!==Math.min(MAX,h.eligible)||h.capped!==(h.eligible>MAX)||
      !Array.isArray(h.regionalV1)||h.regionalV1.length!==7||
      !h.regionalV1.every(n=>Number.isSafeInteger(n)&&n>=0)||
      h.regionalV1.reduce((a,b)=>a+b,0)!==h.eligible)continue;
    const slot=Math.floor(h.at/hour);
    if(!slots.has(slot)||slots.get(slot).at<h.at)slots.set(slot,{slot,at:h.at,bins:h.regionalV1});
  }
  return [...slots.values()];
}
// SQLite is attached to the existing staging Durable Object. Only hour, sample time
// and regional totals enter the long-lived table. Replaying a tick is idempotent.
function retain(sql,history,now){
  sql.exec('DELETE FROM civil_hour_v1 WHERE slot < ?',floorDay(now)*24);
  for(const p of hourly(history,now)){
    sql.exec(`INSERT INTO civil_hour_v1(slot,at,bins) VALUES (?,?,?)
      ON CONFLICT(slot) DO UPDATE SET at=excluded.at,bins=excluded.bins
      WHERE excluded.at>civil_hour_v1.at`,p.slot,p.at,JSON.stringify(p.bins));
  }
}
function baseline(sql,now,at,health){
  const min=floorDay(now)*24,max=Math.floor(now/hour);
  const stats=sql.exec('SELECT COUNT(*) AS hours, MIN(at) AS first, MAX(at) AS last FROM civil_hour_v1 WHERE slot BETWEEN ? AND ?',min,max).one();
  const result={scope:'baltic-v1',...stats};
  if(!health&&Number.isSafeInteger(at)&&at<=now&&now-at<=1200000){
    // Only the matching UTC hour is needed for all three rolling comparisons.
    const ref=Math.floor(at/hour);
    result.points=sql.exec('SELECT at,bins FROM civil_hour_v1 WHERE slot BETWEEN ? AND ? AND slot%24=? ORDER BY slot',
      ref-90*24,ref,ref%24).toArray().map(p=>({at:p.at,bins:JSON.parse(p.bins)}));
  }
  return result;
}
export async function collect(store,now,send=(url,options)=>globalThis.fetch(url,options)){
  const state=await store.get('state')||{history:[]};
  if(now<state.next){
    // A cron tick can arrive a few milliseconds early. Defer that tick,
    // never a public read or a provider cooldown, until the full interval.
    if(state.next-now<=60000&&['AVAILABLE','NO_SAMPLE'].includes(state.status)&&state.attempts<288){
      await store.setAlarm(state.next);
    }
    return;
  }
  if(state.day!==Math.floor(now/day)){
    state.day=Math.floor(now/day);state.attempts=0;state.limited=0;
  }
  if(state.attempts>=288)return;
  // Reserve each attempt before I/O, including on process restart.
  state.checked=now;state.next=now+interval;state.status='UPDATING';state.http=null;state.error=null;state.endpoint=null;
  let positions;
  for(const path of ['locations','vessels']){
    if(state.attempts>=288){state.status='DAILY_PAUSE';state.next=(state.day+1)*day;break;}
    state.attempts++;state.endpoint=path;
    await store.put('state',state);
    try{
      const data=await request(path,send);
      if(path==='locations'){
        if(data?.type!=='FeatureCollection'||!Array.isArray(data.features)||test(data))throw Error('schema');
        positions=data;
      }else{
        const sample=select(positions,data,now);
        state.sample=sample;
        state.history=[...state.history,{scope:sample.scope,at:now,count:sample.rows.length||null,capped:sample.eligible>MAX,
          eligible:sample.eligible,regionalV1:sample.regionalV1}].slice(-36);
        state.status=sample.rows.length?'AVAILABLE':'NO_SAMPLE';
        state.http=200;state.failures=0;state.endpoint=null;

      }
    }catch(error){
      state.http=error.status||(error.message==='schema'?200:null);
      state.error=(['SIZE_LIMIT','INVALID_JSON'].includes(error.kind)?error.kind:null)|| (error.status?'HTTP':error.message==='schema'?'INVALID_SCHEMA':
        ['TimeoutError','AbortError'].includes(error.name)?'TIMEOUT':
        /illegal invocation/i.test(error.message)?'RUNTIME_BINDING':
        /dns|resolve/i.test(error.message)?'DNS':
        /certificate|tls/i.test(error.message)?'TLS':
        /not supported|not a function/i.test(error.message)?'UNSUPPORTED_RUNTIME':'NETWORK');
      state.failures=(state.failures||0)+1;
      if(state.http===429)state.limited++;
      state.status=state.http===429?'RATE_LIMITED':'UPSTREAM_ERROR';
      const floor=state.http===429?3600000:interval*Math.pow(2,Math.min(state.failures-1,4));
      state.next=Math.max(now+floor,retry(error.retry,now));
      break;
    }
  }
  await store.put('state',state);
  if(store.sql)retain(store.sql,state.history,now);
}
function response(data,status=200){
  return Response.json(data,{status,headers:{'Access-Control-Allow-Origin':origin,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}
export class Pilot {
  constructor(ctx){
    this.ctx=ctx;this.store=ctx.storage;
    const sql=this.store.sql;
    if(sql)ctx.blockConcurrencyWhile(async()=>{
      sql.exec('CREATE TABLE IF NOT EXISTS civil_hour_v1(slot INTEGER PRIMARY KEY, at INTEGER NOT NULL, bins TEXT NOT NULL)');
      retain(sql,(await this.store.get('state'))?.history,Date.now());
    });
  }
  async run(){
    if(!this.running)this.running=collect(this.store,Date.now()).finally(()=>{this.running=null;});
    return this.running;
  }
  async alarm(){await this.run();}
  async fetch(req){
    const url=new URL(req.url);
    try{
      if(req.method==='POST'){await this.run();return response({ok:true});}
      const state=await this.store.get('state');
      // Bootstrap once on first use. Later client reads cannot trigger refreshes.
      if(!state&&await this.store.getAlarm()===null)await this.store.setAlarm(Date.now()+1000);
      const {sample,history,...info}=state||{status:'STARTING'};
      const body={source:'Fintraffic / Digitraffic',license:'CC BY 4.0',stage:'ais-staging',...info};
      if(this.store.sql)body.baseline=baseline(this.store.sql,Date.now(),sample?.at,url.pathname==='/health');
      return response(url.pathname==='/health'?body:{...body,history:history||[],sample:sample||null});
    }catch{return response({status:'STORAGE_ERROR'},503);}
  }
}
function object(env){return env.PILOT.get(env.PILOT.idFromName('fintraffic-civil-v1'));}
export default {
  async fetch(req,env){
    const u=new URL(req.url);
    if(req.method!=='GET'||u.search||!['/health','/ais'].includes(u.pathname))return response({status:'NOT_FOUND'},404);
    try{return await object(env).fetch(req);}catch{return response({status:'STORAGE_ERROR'},503);}
  },
  async scheduled(event,env){
    const result=await object(env).fetch('https://internal/tick',{method:'POST'});
    if(!result.ok)throw Error('Staging AIS storage unavailable');
  }
};
