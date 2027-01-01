import {REGIONS,CATEGORIES,evaluateNewsAlert} from './news-alert-core.mjs';

// Owner-only transport pilot, separate from the dry-run alert outbox.
// No scheduled delivery, endpoint retention, production credential or real event input.
export const NEWS_TEST_PATH='/beta/news-alerts-test/';
const settingsKey='news-test-prefs-v1';
const rateKey='news-test-rate-v1';
const minuteMs=60_000,dailyLimit=5;
const defaults=()=>({optedIn:false,regions:['FIN'],categories:['MISSILE_INCIDENT'],minimumPriority:'HIGH'});
const json=(data,status=200)=>Response.json(data,{status});
const validList=(value,allowed)=>Array.isArray(value)&&value.length<=allowed.length&&
  value.every(v=>allowed.includes(v))&&new Set(value).size===value.length;

export function normalizePreferences(value){
  if(!value||typeof value.optedIn!=='boolean'||!validList(value.regions,REGIONS)||
     !validList(value.categories,CATEGORIES)||!['MEDIUM','HIGH','CRITICAL'].includes(value.minimumPriority))return null;
  return {optedIn:value.optedIn,regions:value.regions,categories:value.categories,minimumPriority:value.minimumPriority};
}

export function previewFixture(prefs,now=Date.now()){
  const timestamp=new Date(now).toISOString();
  // Explicit fixture, not a reconstruction of any actual Finnish missile report.
  const event={eventId:'synthetic-fi-missile-v1',revision:1,origin:'SYNTHETIC',
    reviewStatus:'APPROVED',sourceHealth:'ADEQUATE',region:'FIN',category:'MISSILE_INCIDENT',
    priority:'HIGH',verification:'REPORTED',change:'NEW',firstPublishedAt:timestamp,
    revisionPublishedAt:timestamp,canonicalStoredAt:timestamp,
    sources:[{sourceId:'fixture-source',url:'https://example.test/fixture',publishedAt:timestamp,
      health:'HEALTHY',relation:'SUPPORTS',citesAuthorityVerified:true}]};
  return evaluateNewsAlert(event,{...prefs,key:'owner-test',environment:'STAGING',testOptIn:prefs.optedIn},
    {environment:'STAGING',mode:'DRY_RUN',enabled:true,killSwitch:false,allowSynthetic:true,
      approvedSources:[{id:'fixture-source',kind:'RELIABLE_MEDIA',independenceGroup:'fixture',
        origin:'https://example.test',testOnly:true,pushUseApproved:true}]},null,now);
}

// Read-only view of the same ledger and clock used by the atomic reservation.
// An attempt is counted before contacting a provider; never call it a delivery.
function rateStatus(prior,now){
  const day=new Date(now).toISOString().slice(0,10);
  const reset=Date.parse(day+'T00:00:00Z')+86_400_000;
  const used=prior?.day===day?prior.count:0;
  const remaining=Math.max(0,dailyLimit-used);
  const cooldown=prior?prior.last+minuteMs:0;
  const next=Math.max(cooldown,remaining===0?reset:0);
  return {remaining,limit:dailyLimit,blocked:next>now,
    reason:remaining===0?'DAILY_LIMIT':cooldown>now?'MINUTE_COOLDOWN':null,
    availableAt:next>now?new Date(next).toISOString():null,
    resetAt:new Date(reset).toISOString()};
}

// A single isolated Durable Object is used only for the owner pilot. No subscription
// endpoint, email, payload or provider response is stored here.
export async function newsTestStorage(store,req,now=Date.now()){
  if(req.method!=='POST')return json({error:'METHOD'},405);
  const input=await req.json();
  return store.transaction(async tx=>{
    const prefs=normalizePreferences(await tx.get(settingsKey))??defaults();
    switch(input.action){
      case 'status':return json({prefs,rate:rateStatus(await tx.get(rateKey),now)});
      case 'save':{
        const next=normalizePreferences(input.prefs);
        if(!next)return json({error:'INVALID_PREFERENCES'},400);
        await tx.put(settingsKey,next);
        return json({prefs:next,rate:rateStatus(await tx.get(rateKey),now)});
      }
      case 'preview':return json({decision:previewFixture(prefs,now)});
      case 'reserve-transport':{
        if(!prefs.optedIn)return json({error:'OPT_IN_REQUIRED'},403);
        const day=new Date(now).toISOString().slice(0,10);
        const prior=await tx.get(rateKey);
        const rate=rateStatus(prior,now);
        if(rate.blocked)return json({error:'RATE_LIMITED',rate},429);
        const updated={day,last:now,count:prior?.day===day?prior.count+1:1};
        await tx.put(rateKey,updated);
        return json({reserved:true,rate:rateStatus(updated,now)});
      }
      default:return json({error:'UNKNOWN_ACTION'},400);
    }
  });
}

// Fixed hosts and path shapes only. No user-supplied host, custom port, redirection,
// query parameter or credential. Unknown browser providers fail closed.
export function pushEndpoint(input){
  if(typeof input!=='string'||input.length>2048)return null;
  let url;
  try{url=new URL(input);}catch{return null;}
  if(url.href!==input||url.protocol!=='https:'||url.port||url.username||url.password||url.search||url.hash)return null;
  const token='[A-Za-z0-9._~:-]{16,1900}';
  const patterns={
    'fcm.googleapis.com':new RegExp('^/(?:fcm/send|wp)/'+token+'$'),
    'updates.push.services.mozilla.com':new RegExp('^/wpush/v[12]/'+token+'$'),
    'web.push.apple.com':new RegExp('^/'+token+'$')
  };
  return Object.hasOwn(patterns,url.hostname)&&patterns[url.hostname].test(url.pathname)?url:null;
}
const encode=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const decode=str=>Uint8Array.from(atob(str.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const text64=value=>encode(new TextEncoder().encode(JSON.stringify(value)));
const coord=/^[A-Za-z0-9_-]{43}$/;

// This key is intentionally not the existing aircraft alert VAPID key.
export async function testVapid(env){
  if(env.NEWS_TEST_PUSH_ENABLED!=='1'||env.NEWS_TEST_PUSH_KILL_SWITCH!=='0')return null;
  try{
    const {kty,crv,x,y,d}=JSON.parse(env.NEWS_TEST_VAPID_JWK);
    if(kty!=='EC'||crv!=='P-256'||![x,y,d].every(v=>typeof v==='string'&&coord.test(v)))return null;
    const publicJwk={kty,crv,x,y};
    const algorithm={name:'ECDSA',namedCurve:'P-256'};
    const privateKey=await crypto.subtle.importKey('jwk',{...publicJwk,d},algorithm,false,['sign']);
    const publicKey=await crypto.subtle.importKey('jwk',publicJwk,algorithm,false,['verify']);
    const check=new Uint8Array([0x4e,0x57]);
    const signature=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},privateKey,check);
    if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},publicKey,signature,check))return null;
    return {privateKey,publicKey:encode(Uint8Array.of(4,...decode(x),...decode(y)))};
  }catch{return null;}
}

export async function deliverTest(endpoint,vapid,send=fetch,now=Date.now()){
  // Revalidate at the egress boundary. Never relay arbitrary content or headers.
  const url=pushEndpoint(endpoint);
  if(!url||!vapid)return {status:'NOT_SENT'};
  const unsigned=text64({typ:'JWT',alg:'ES256'})+'.'+text64({aud:url.origin,
    exp:Math.floor(now/1000)+300,sub:'mailto:beta@nordicwatch.eu'});
  const sig=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},vapid.privateKey,new TextEncoder().encode(unsigned));
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),10_000);
  try{
    const res=await send(url.href,{method:'POST',redirect:'error',signal:ctrl.signal,
      headers:{TTL:'60',Urgency:'normal',Authorization:'vapid t='+unsigned+'.'+encode(new Uint8Array(sig))+', k='+vapid.publicKey}});
    if(res.body)await res.body.cancel().catch(()=>{});
    const httpStatus=res.status;
    if([201,202].includes(httpStatus))return {status:'PROVIDER_ACCEPTED',httpStatus};
    if([404,410].includes(httpStatus))return {status:'SUBSCRIPTION_EXPIRED',httpStatus};
    if(httpStatus===429)return {status:'PROVIDER_RATE_LIMITED',httpStatus};
    return {status:'PROVIDER_REJECTED',httpStatus};
  }catch{return {status:'TRANSPORT_UNKNOWN'};}
  finally{clearTimeout(timer);}
}

async function boundedJSON(request){
  if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||'')||!request.body)return null;
  const reader=request.body.getReader(),decoder=new TextDecoder();
  let size=0,body='';
  try{
    for(;;){
      const {value,done}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>4096){await reader.cancel();return null;}
      body+=decoder.decode(value,{stream:true});
    }
    return JSON.parse(body+decoder.decode());
  }catch{return null;}
  finally{reader.releaseLock();}
}
export async function newsTestApi(request,env){
  const stub=env.TESTERS.get(env.TESTERS.idFromName('news-push-owner-pilot-v1'));
  const internal=(action,fields={})=>stub.fetch('https://internal/news-test',{method:'POST',body:JSON.stringify({action,...fields})});
  if(request.method==='GET'){
    const r=await internal('status');
    if(!r.ok)return json({error:'STORAGE_UNAVAILABLE'},503);
    const vapid=await testVapid(env);
    return json({...await r.json(),transportEnabled:!!vapid,publicKey:vapid?.publicKey??null});
  }
  if(request.method!=='POST')return json({error:'METHOD'},405);
  const input=await boundedJSON(request);
  if(!input||typeof input!=='object')return json({error:'INVALID_REQUEST'},400);
  if(input.action==='save')return internal('save',{prefs:input.prefs});
  if(input.action==='preview')return internal('preview');
  if(input.action!=='send-test')return json({error:'UNKNOWN_ACTION'},400);
  const vapid=await testVapid(env);
  if(!vapid)return json({error:'TRANSPORT_DISABLED'},503);
  if(!pushEndpoint(input.endpoint))return json({error:'UNSUPPORTED_ENDPOINT'},400);
  const reservation=await internal('reserve-transport');
  if(!reservation.ok)return reservation;
  const {rate}=await reservation.json();
  // No automatic retry: a timeout is ambiguous, not proof of failure.
  return json({...await deliverTest(input.endpoint,vapid),rate});
}

// Separate narrow-scope worker. It cannot turn a real or synthetic event into an
// urgent alert: even malformed/nonempty messages only receive this fixed TEST label.
export const NEWS_TEST_SW=`self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('push',e=>e.waitUntil(self.registration.showNotification('TEST · NordicWatch',{
  body:'Staging transport test only. No security incident is being reported.',
  tag:'nw-staging-news-push-test'
})));
self.addEventListener('notificationclick',e=>{
  e.notification.close();
  e.waitUntil(self.clients.openWindow('/beta/news-alerts-test/'));
});`;
