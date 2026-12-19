// Display only. The reader and the scheduled collector retain their own retry gates.
(function(){
  'use strict';
  const base='https://nordicwatch-adsb-cache-staging.rospiggen.workers.dev';
  const causes=new Map(Object.entries({
    NETWORK_ERROR:'Network failure',UPSTREAM_TIMEOUT:'Provider timeout',READ_FAILED:'Response interrupted',
    FETCH_FAILED:'Fetch failed',INVALID_PAYLOAD:'Invalid data',NOT_JSON:'Unexpected content',
    TOO_LARGE:'Payload too large',UNEXPECTED_REDIRECT:'Redirect blocked'
  }));
  function monitoring(m){
    if(m?.windowHours!==72||!count(m.attempts)||!m.attempts||!Array.isArray(m.recent))return [];
    const labels=new Map([...causes,['OK','Success'],['INTERNAL_STORAGE','Storage failure'],
      ['AUTH_REJECTED','Authentication rejected'],['RATE_LIMITED','Rate limited'],['UPSTREAM_ERROR','Provider error']]);
    return [['First attempt',stamp(m.since)],['As of',stamp(m.asOf)],['Attempts',number(m.attempts)],
      ['Success / failure',number(m.successes)+' / '+number(m.failures)],['Recoveries',number(m.recoveries)],
      ['Gaps over 10 min',number(m.gaps)],['Last successful fetch',stamp(m.lastSuccess)],
      ...m.recent.slice(0,6).map(x=>[stamp(x?.at),(labels.get(x?.state)||'Unknown')+(count(x?.http)?' · '+http(x.http):'')])];
  }
  const policies=new Map([['RETRY_AFTER','Provider Retry-After'],['FALLBACK_24H','Local 24 h fallback'],
    ['AUTH_BACKOFF','Authentication backoff'],['DAILY_SAFETY_STOP','Daily safety stop']]);
  const authLabels=new Map([['INVALID','Key reported invalid'],['EXPIRED','Expiry reported'],
    ['DISABLED','Key reported disabled'],['MISSING','Missing key reported'],['REJECTED','No specific reason']]);
  const count=x=>Number.isSafeInteger(x)&&x>=0;
  const number=x=>count(x)?String(x):'Unknown';
  const time=x=>typeof x==='string' && Number.isFinite(Date.parse(x))?Date.parse(x):NaN;
  const stamp=x=>Number.isFinite(time(x))?new Date(x).toISOString().slice(5,19).replace('T',' ')+' UTC':'Unknown';
  const http=x=>count(x)&&x>=100&&x<=599?'HTTP '+x:'Unknown';
  function quota(q){
    const p=q?.provider;
    const valid=count(p?.limit)&&p.limit>0;
    const usable=valid&&count(p.remaining)&&p.remaining<=p.limit;
    const used=usable?100*(p.limit-p.remaining)/p.limit:null;
    return {
      daily:valid&&p.window==='DAY',
      limit:valid?String(p.limit):'Unknown',
      left:usable?String(p.remaining):'Unknown',
      used, level:used===null?'Unknown':used>=90?'High':used>=70?'Warning':'Within limit',
      attempts:number(q?.requests),unauthorized:number(q?.unauthorized),limited:number(q?.rateLimited),
      policy:policies.get(q?.retrySource)||'Unknown'
    };
  }
  function inspect(body,status,health,now){
    const unknown={label:'Unavailable',tone:'neutral',kv:'Unknown',reads:null};
    if(!body||typeof body!=='object')return unknown;
    if(body.test||body.demo||body.synthetic||body.mock)return {...unknown,label:'Test data excluded'};
    const storage=['INTERNAL_STORAGE','KV_ERROR','KV_READ_FAILED','KV_WRITE_FAILED','KV_QUOTA_EXCEEDED'].includes(body.code);
    if(storage)return {...unknown,label:'Internal storage error',tone:'storage',kv:body.health==='NO_BINDING'?'Missing binding':'Storage error'};
    const report=health&&status===200&&body.source==='adsb.lol'&&typeof body.configured==='boolean';
    const cached=!health&&status===200&&body.source==='adsb.lol'&&body.live===false&&
      body.observation==='DELAYED_CACHED_PUBLIC_ADSB'&&Array.isArray(body.ac);
    const miss=!health&&status===503&&['STALE_SNAPSHOT','STALE_POSITIONS','NO_VERIFIED_SNAPSHOT'].includes(body.status);
    if(!report&&!cached&&!miss){
      if(body.status==='SOURCE_NOT_AUTHORIZED')return {...unknown,label:'Access paused'};
      if(body.status==='INVALID_CACHE')return {...unknown,label:'Invalid cache',tone:'storage',reads:1,kv:'Invalid snapshot'};
      return unknown;
    }
    const d={...unknown,kv:'Read succeeded',reads:cached?1:3,
      snapshot:stamp(body.snapshotAt),checked:stamp(body.checkedAt),upstream:http(body.upstreamStatus),
      q:quota(body.quota),since:stamp(body.quota?.observedSince),deadline:stamp(body.cooldownUntil)};
    const active=time(body.cooldownUntil)>now;
    const limited=body.code==='UPSTREAM_RATE_LIMITED'||body.upstreamStatus===429;
    const fail=body.code==='UPSTREAM_ERROR'||body.upstreamStatus>=400;
    const stale=body.status==='STALE_POSITIONS'||body.status==='STALE_SNAPSHOT'||body.snapshotAgeSeconds>600||now-time(body.snapshotAt)>600000;
    const fresh=(cached||report&&body.snapshotAvailable===true)&&!stale&&count(body.snapshotAgeSeconds)&&time(body.snapshotAt)<=now+30000;
    d.cache=stale?'Expired':fresh?'Within 10 min':'No current snapshot';
    if(report&&!body.configured)return {...d,label:'Access paused'};
    if(body.code==='QUOTA_PAUSED'&&active)return {...d,label:'Quota safety pause',tone:'warn'};
    if(limited)return {...d,label:active?'429 · Cooldown':'Last result 429',tone:'warn'};
    if(body.upstreamStatus===401||body.code==='UPSTREAM_AUTH_REJECTED')
      return {...d,auth:authLabels.get(body.authReason)||'No specific reason',label:active?'401 · Authentication paused':'401 · Authentication rejected',tone:'error'};
    if(causes.has(body.health))return {...d,label:causes.get(body.health)+(active?' · Cooldown':''),tone:'error'};
    if(fail)return {...d,label:active?'Upstream error · Cooldown':'Upstream error',tone:'error'};
    if(active)return {...d,label:'Cooldown',tone:'warn'};
    if(stale)return {...d,label:'Stale snapshot',tone:'warn'};
    if(report&&body.health!=='OK')return {...d,label:'Source unverified'};
    if(fresh)return {...d,label:'Cached · current',tone:'ok'};
    return {...d,label:'No current snapshot'};
  }

  function countdown(deadline,now){
    const seconds=Math.ceil((time(deadline)-now)/1000);
    if(!(seconds>0))return '';
    return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60]
      .map(n=>String(n).padStart(2,'0')).join(':');
  }
  if(typeof module==='object'&&module.exports){module.exports={inspect,quota,countdown};return;}
  const root=document.getElementById('nwHealth');
  if(!root)return;
  const get=id=>root.querySelector('#'+id);
  function node(tag,text){const el=document.createElement(tag);el.textContent=text;return el;}
  const history=[],sources=new Map(['GDELT','Event feed','Infrastructure','Fintraffic'].map(name=>[name,'Not checked']));
  let last,lastSuccess,reads=0,unknown=0,calls=0,hits=0,manual=0,busy=false,next=0;
  function log(message){
    if(history[0]?.message===message)return;
    history.unshift({message,at:new Date().toISOString().slice(11,19)});
    history.length=Math.min(8,history.length);
    get('nwLog').replaceChildren(...history.map(x=>node('li',x.at+'  '+x.message)));
  }
  function rows(id,values){
    get(id).replaceChildren(...values.flatMap(([k,v])=>[node('dt',k),node('dd',v??'Unknown')]));
  }
  const warning=node('div','');
  warning.id='nwAirGap';
  warning.hidden=true;
  warning.setAttribute('role','status');
  document.querySelector('.mapwrap')?.append(warning);
  let deadline,air,stats=[];
  function tick(now){
    const wait=countdown(deadline,now);
    get('nwWait').hidden=!wait;
    get('nwCountdown').textContent=wait;
  }
  function snapshot(now=Date.now()){
    const d=last?inspect(last.body,last.status,last.health,now):{label:'Awaiting cache',tone:'neutral'};
    const q=d.q||quota(null);
    return {d,q,at:last?time(last.at):null,cooldown:!!d.deadline&&time(last.body.cooldownUntil)>now,
      sources:[...sources],reads,unresolved:unknown};
  }
  function render(){
    const now=Date.now();
    const {d,q}=snapshot(now);
    if(last&&last.label!==d.label){
      log('Time check · '+d.label);
      last.label=d.label;
    }
    deadline=d.deadline&&last.body.cooldownUntil;
    tick(now);
    const badge=get('nwState');
    badge.textContent=d.label;badge.dataset.tone=d.tone;
    get('nwHint').textContent=last?'ADS-B · '+(d.deadline&&time(last.body.cooldownUntil)>now?'Retry no earlier than '+d.deadline:
      'Last read '+stamp(last.at)):'ADS-B · Waiting for first response';
    if(air){
      warning.hidden=air.valid&&now-air.at<=600000;
      const message='ADS-B · '+(air.valid?'Snapshot expired':air.label)+' · Air activity unknown';
      if(warning.textContent!==message)warning.textContent=message;
    }
    rows('nwStability',stats.length?stats:[['Scheduled attempts','Awaiting telemetry']]);
    rows('nwCache',[
      ['Cache response',last?http(last.status):'Unknown'],['Read time',last?last.ms+' ms':'Unknown'],
      ['Snapshot',d.snapshot],['Freshness',d.cache],['Last success seen',lastSuccess],['Last source check',d.checked],
      ['Provider response',d.upstream],...(d.auth?[['Authentication',d.auth]]:[]),['Retry policy',q.policy],['Retry deadline',d.deadline]
    ]);
    const bar=get('nwMeter');
    bar.hidden=q.used===null;
    if(!bar.hidden){bar.value=q.used;bar.setAttribute('aria-valuetext',q.level);}
    rows('nwQuota',[
      ['Daily limit',q.daily?q.limit:'Unknown'],
      ...(!q.daily&&q.limit!=='Unknown'?[['Unspecified window',q.limit]]:[]),
      ['Remaining in window',q.left],['Usage',q.used===null?'Unknown':Math.floor(q.used*10)/10+'% · '+q.level],
      ['Provider reset','Unknown'],['Meter since',d.since],['Attempts / 429s',q.attempts+' / '+q.limited],['HTTP 401s',q.unauthorized]
    ]);
    rows('nwKv',[
      ['Last KV read',d.kv],['Snapshot hits',hits+' of '+calls+' requests'],
      ['Health checks',manual],['Estimated reads',reads+(unknown?' + '+unknown+' unresolved calls':'')],
      ['Writes by these routes','0'],['Account usage','Unknown']
    ]);
    rows('nwSources',[...sources]);
    get('nwCheck').disabled=busy||now<next;
    get('nwCheck').textContent=busy?'Checking…':now<next?'Check again in '+Math.ceil((next-now)/1000)+' s':'Check cache health';
    document.dispatchEvent(new Event('nw-health-render'));
  }
  function record(...sample){
    // A display failure must never change how the cache reader processes a response.
    try{update(...sample);}catch{console.warn('Staging diagnostics unavailable');}
  }
  function update(body,status,health,start){
    if(health)manual++;else calls++;
    const d=inspect(body,status,health,Date.now());
    if(!health)air={valid:d.cache==='Within 10 min'&&status===200,at:time(body?.snapshotAt),label:d.label};
    if(d.reads!=null)stats=monitoring(body?.stability);
    if(d.cache==='Within 10 min')lastSuccess=d.snapshot;
    if(d.reads===null)unknown++;else reads+=d.reads;
    if(!health&&status===200&&d.reads===1)hits++;
    // Keep only diagnostic fields in memory. Never retain aircraft or response text.
    const fields=['source','live','observation','snapshotAt','snapshotAgeSeconds','snapshotAvailable','health','state','status','configured','code','upstreamStatus','authReason','checkedAt','cooldownUntil','test','demo','mock','synthetic'];
    const safe=Object.fromEntries(fields.map(k=>[k,body?.[k]]));
    if(!authLabels.has(safe.authReason))delete safe.authReason;
    const q=body?.quota;
    safe.quota={observedSince:q?.observedSince,retrySource:q?.retrySource,requests:q?.requests,unauthorized:q?.unauthorized,rateLimited:q?.rateLimited,
      provider:{window:q?.provider?.window,limit:q?.provider?.limit,remaining:q?.provider?.remaining}};
    if(Array.isArray(body?.ac))safe.ac=[];
    last={label:d.label,body:safe,status,health,at:new Date().toISOString(),ms:Math.round(performance.now()-start)};
    log((health?'Health':'Cache')+' · '+d.label+' · '+http(status));
    render();
  }
  // Adapt the existing reader without a second fetch or a second JSON decode.
  async function tracked(url,options){
    const start=performance.now();
    let r;
    try{r=await fetch(url,options);}
    catch(e){record(null,null,false,start);throw e;}
    return {status:r.status,ok:r.ok,headers:r.headers,async json(){
      let data;
      try{data=await r.json();return data;}
      finally{record(data,r.status,false,start);}
    }};
  }
  get('nwCheck').onclick=async()=>{
    if(busy||Date.now()<next)return;
    busy=true;render();
    const start=performance.now();
    let r,data;
    try{
      r=await fetch(base+'/health',{cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(9000)});
      data=await r.json();
    }catch{/* No error strings or response payloads in the log. */}
    finally{
      busy=false;next=Date.now()+60000;
      record(data,r?.status,true,start);
    }
  };
  const names=new Map([['api.gdeltproject.org','GDELT'],...['event-feed','infra-watch'].map((x,i)=>
    ['nordicwatch-'+x+'.rospiggen.workers.dev',['Event feed','Infrastructure'][i]])]);
  names.set('nordicwatch-ais-staging.rospiggen.workers.dev','Fintraffic');
  document.addEventListener('securitypolicyviolation',e=>{
    if(e.effectiveDirective!=='connect-src'||e.disposition!=='enforce')return;
    let key;
    try{key=names.get(new URL(e.blockedURI).hostname);}catch{return;}
    if(key&&sources.get(key)!=='Blocked by staging'){
      sources.set(key,'Blocked by staging');log(key+' · staging policy');render();
    }
  });
  window.NWHealth={tracked,snapshot,ais(label){
    if(label===sources.get('Fintraffic'))return;
    sources.set('Fintraffic',label);log('Fintraffic · '+label);render();
  }};
  render();
  // Refresh only the visible clock between normal health renders. Never poll a feed here.
  setInterval(()=>{
    if(document.hidden||get('nwWait').hidden)return;
    const now=Date.now();
    if(time(deadline)<=now)render();else tick(now);
  },1000);
  setInterval(()=>{if(!document.hidden)render();},10000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)render();});
})();
