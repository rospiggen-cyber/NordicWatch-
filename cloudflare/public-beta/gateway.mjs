import {accessDecision,publicAccount,validIdentity,validMs} from './access.mjs';
import {accountFor,activate,settings,changeEntitlement,changeSettings} from './store.mjs';

const BASE_HEADERS={'cache-control':'private, no-store, max-age=0','pragma':'no-cache','x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-frame-options':'DENY','content-security-policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...BASE_HEADERS,'content-type':'application/json; charset=utf-8'}});
const fail=(code,status)=>json({error:code},status);
const landing=()=>new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>NordicWatch — Public Beta</title><h1>NordicWatch</h1><p>Public Beta registration is not yet available.</p></html>',{headers:{...BASE_HEADERS,'content-type':'text/html; charset=utf-8'}});
const idPattern=/^[a-zA-Z0-9_-]{1,100}$/;
// Exact, minimal routes only; do not enable until private backing bindings and redistribution rights are verified.
const PRODUCT=new Map([['/api/events',['EVENT_FEED','/events']],['/api/situations',['EVENT_FEED','/situations']],['/api/news',['EVENT_FEED','/news']],['/api/strategic',['EVENT_FEED','/strategic']],['/api/earth-observation',['EVENT_FEED','/earth-observation']],['/api/infra-watch',['INFRA_FEED','/infra-watch']],['/api/fintraffic/ais',['MARITIME_FEED','/fintraffic/ais']],['/api/air',['AIR_FEED','/mil']]]);
const AUTH=new Map([['/auth/login','GET'],['/auth/register','GET'],['/auth/callback','GET'],['/auth/recover','GET'],['/auth/logout','POST']]);
function matchesOrigin(request,env) {
  try {const u=new URL(request.url);return u.protocol==='https:' && u.origin===env.PUBLIC_ORIGIN && new URL(env.PUBLIC_ORIGIN).origin===env.PUBLIC_ORIGIN;} catch{return false}
}
function sameOriginMutation(request,env) {return request.headers.get('origin')===env.PUBLIC_ORIGIN && (!request.headers.has('sec-fetch-site') || request.headers.get('sec-fetch-site')==='same-origin');}
async function boundedJSON(request,limit=4096) {
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||'')) throw Error('invalid_body');
  if(!request.body)throw Error('invalid_body');
  const reader=request.body.getReader(), chunks=[];let size=0;
  try {while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw Error('invalid_body')}chunks.push(value)}} finally{reader.releaseLock()}
  const buffer=new Uint8Array(size);let offset=0;for(const c of chunks){buffer.set(c,offset);offset+=c.byteLength}
  const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buffer));if(!value||typeof value!=='object'||Array.isArray(value))throw Error('invalid_body');return value;
}
async function identityFor(request,env) {
  if(!env.IDENTITY || !env.IDENTITY_ISSUER)throw Error('identity_unavailable');
  const cookie=request.headers.get('cookie');if(!cookie)return null;
  // Only private service-binding response is trusted. Never accept user claims/roles or identity headers from the browser.
  const response=await env.IDENTITY.fetch(new Request('https://identity.internal/session',{method:'GET',headers:{cookie},redirect:'manual'}));
  if(response.status===401 || response.status===403)return null;
  if(!response.ok)throw Error('identity_unavailable');
  const data=await response.json();
  if(!validIdentity(data,env.IDENTITY_ISSUER))return null;
  return data;
}
function protectedResponse(upstream) {
  // No redirect, cookies, HTML fallback or upstream headers from data Workers.
  if(!upstream.ok)return fail('source_unavailable',503);
  if(!/^application\/json(?:\s*;|$)/i.test(upstream.headers.get('content-type')||''))return fail('invalid_source_response',502);
  return new Response(upstream.body,{status:upstream.status,headers:{...BASE_HEADERS,'content-type':'application/json; charset=utf-8'}});
}
function authResponse(upstream,env) {
  // A deliberately narrow adapter contract: redirect or JSON, no provider HTML executed at our origin.
  const headers=new Headers(BASE_HEADERS);
  if([301,302,303,307,308].includes(upstream.status)){
    const location=upstream.headers.get('location');if(!location)return fail('identity_unavailable',503);
    let target,loginOrigin;try{target=new URL(location,env.PUBLIC_ORIGIN);loginOrigin=new URL(env.IDENTITY_LOGIN_ORIGIN||env.IDENTITY_ISSUER).origin}catch{return fail('identity_unavailable',503)}
    if(target.protocol!=='https:'||target.username||target.password||!(target.origin===loginOrigin||target.origin===env.PUBLIC_ORIGIN && ['/', '/auth/login','/auth/callback','/beta/account'].includes(target.pathname)))return fail('identity_unavailable',503);
    headers.set('location',target.href);
  } else if(upstream.status!==204){
    if(!/^application\/json(?:\s*;|$)/i.test(upstream.headers.get('content-type')||''))return fail('identity_unavailable',503);
    headers.set('content-type','application/json; charset=utf-8');
  }
  // The trusted identity adapter owns its cookie policy; validate it in staging before enabling.
  for(const cookie of upstream.headers.getSetCookie())headers.append('set-cookie',cookie);
  return new Response([204,301,302,303,307,308].includes(upstream.status)?null:upstream.body,{status:upstream.status,headers});
}
const validReason=x=>typeof x==='string'&&x.trim().length>=1&&x.trim().length<=500;
const only=(x,keys)=>Object.keys(x).every(k=>keys.includes(k));
const integer=x=>Number.isSafeInteger(x)&&x>=0;

export function createGateway({clock=()=>Date.now(),newID=()=>crypto.randomUUID()}={}) {
  return {async fetch(request,env) {
    try {
      if(!matchesOrigin(request,env))return fail('not_found',404);
      const url=new URL(request.url),path=url.pathname,method=request.method;
      if(path==='/' && method==='GET')return landing();
      // Explicit staging flag; no existing product route is automatically exposed.
      if(env.BETA_GATEWAY_ENABLED!=='1')return fail('beta_unavailable',503);
      if(!['GET','POST'].includes(method))return fail('method_not_allowed',405);
      if(method==='POST'&&!sameOriginMutation(request,env))return fail('request_forbidden',403);
      if(AUTH.has(path)){
        if(method!==AUTH.get(path))return fail('method_not_allowed',405);
        if(env.IDENTITY_ROUTES_ENABLED!=='1'||!env.IDENTITY)return fail('identity_unavailable',503);
        if(path==='/auth/register'){
          const s=await settings(env.BETA_DB);if(!s||s.signup_open!==1||s.enrolled>=s.signup_cap)return fail('registration_unavailable',403);
        }
        // Forward query only on callback; no arbitrary return URL or caller-supplied identity headers.
        const internal=new URL(path,'https://identity.internal');if(path==='/auth/callback')internal.search=url.search;
        const headers=new Headers();for(const key of ['cookie','origin']){const v=request.headers.get(key);if(v)headers.set(key,v)}
        return authResponse(await env.IDENTITY.fetch(new Request(internal,{method,headers,redirect:'manual'})),env);
      }
      const isProduct=PRODUCT.has(path),isAccount=path==='/beta/account',isActivate=path==='/beta/activate',isSettings=path==='/beta/admin/settings',isChange=path==='/beta/admin/entitlement';
      if(!isProduct&&!isAccount&&!isActivate&&!isSettings&&!isChange)return fail('not_found',404);
      if((isProduct||isAccount)&&method!=='GET'||(isActivate||isChange)&&method!=='POST')return fail('method_not_allowed',405);
      const identity=await identityFor(request,env);if(!identity)return fail('sign_in_required',401);
      if(isActivate){
        const now=clock();if(!validMs(now))return fail('beta_unavailable',503);
        const existing=await accountFor(env.BETA_DB,identity);
        const account=existing||await activate(env.BETA_DB,identity,now,newID());
        if(!account)return fail('registration_unavailable',403);
        const decision=accessDecision(account,identity,clock());if(account.role==='OWNER_ADMIN'&&decision.code!=='owner')return fail('mfa_required',403);
        return json(publicAccount(account,decision));
      }
      const account=await accountFor(env.BETA_DB,identity),decision=accessDecision(account,identity,clock());
      if(!account)return fail(decision.code,decision.status);
      if(account.role==='OWNER_ADMIN'&&decision.code!=='owner')return fail(decision.code,decision.status);
      if(isAccount)return json(publicAccount(account,decision)); // Expired verified users may read their own minimal status.
      if(decision.status!==200)return fail(decision.code,decision.status);
      if(isSettings||isChange){
        if(decision.code!=='owner')return fail('forbidden',403);
        if(isSettings&&method==='GET')return json(await settings(env.BETA_DB));
        let data;try{data=await boundedJSON(request)}catch{return fail('invalid_body',400)}
        const now=clock();if(!validMs(now))return fail('beta_unavailable',503);
        if(!integer(data.version)||!validReason(data.reason))return fail('invalid_body',400);
        data.reason=data.reason.trim();
        if(isSettings){
          if(!only(data,['version','reason','open','cap'])||typeof data.open!=='boolean'||!integer(data.cap)||data.cap>100000)return fail('invalid_body',400);
          return await changeSettings(env.BETA_DB,account.id,data,now)?json({updated:true}):fail('change_conflict',409);
        }
        if(!only(data,['version','reason','accountId','action','endAt'])||typeof data.accountId!=='string'||!idPattern.test(data.accountId)||!['EXTEND','SUSPEND','REVOKE','REINSTATE'].includes(data.action))return fail('invalid_body',400);
        if(data.action==='EXTEND'?(!validMs(data.endAt)||data.endAt<=now):Object.hasOwn(data,'endAt'))return fail('invalid_body',400);
        return await changeEntitlement(env.BETA_DB,account.id,data.accountId,data,now)?json({updated:true}):fail('change_conflict',409);
      }
      // Product data withheld by default, even with a valid user. Explicit per-path allowlist, no query forwarding.
      const approved=new Set((env.APPROVED_BETA_API_ROUTES||'').split(',').map(s=>s.trim()).filter(Boolean));
      if(env.PRODUCT_ROUTES_ENABLED!=='1'||!approved.has(path))return fail('feature_unavailable',403);
      if(url.search)return fail('invalid_request',400);
      const [binding,target]=PRODUCT.get(path);if(!env[binding])return fail('source_unavailable',503);
      return protectedResponse(await env[binding].fetch(new Request(new URL(target,'https://feed.internal'),{headers:{accept:'application/json'},redirect:'manual'})));
    } catch {return fail('beta_unavailable',503)} // Do not leak credentials, SQL errors or identifiers.
  }};
}
export default createGateway();
