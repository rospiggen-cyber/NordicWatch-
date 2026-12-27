/* Private artifact only: no persistent product state, no external browser data fetches. */
(function(){
  'use strict';
  const nativeFetch=window.fetch.bind(window), life=new AbortController();
  const allowed=new Set(['/api/air','/api/events','/api/news','/api/event-states','/api/germany-infrastructure','/api/infra-watch','/api/fintraffic/ais']);
  const denyCodes=new Set(['sign_in_required','activation_required','account_unavailable','entitlement_unavailable','trial_inactive','mfa_required','beta_unavailable']);
  let productAnalytics=false, initialView=false;
  const view=feature=>{if(!productAnalytics||locked||document.visibilityState!=='visible')return;void nativeFetch('/beta/analytics/event',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'content-type':'application/json'},body:JSON.stringify({eventId:crypto.randomUUID(),feature}),signal:life.signal}).catch(()=>{})};
  let locked=false, checking=null, heartbeat=null, accountContext=null;
  const memory=new Map();
  window.NordicWatchStorage={getItem:k=>memory.get(k)??null,setItem(k,v){if(locked)return false;memory.set(k,String(v));return true},removeItem:k=>memory.delete(k),clear:()=>memory.clear(),degraded:false};
  let channel=null;try{channel=new BroadcastChannel('nordicwatch-beta-access');channel.onmessage=e=>{if(e.data==='signed-out')lock(true)}}catch{}
  function lock(navigate){
    if(locked)return;locked=true;life.abort();memory.clear();clearInterval(heartbeat);
    document.documentElement.setAttribute('data-nw-locked','');
    if(document.body){const msg=document.createElement('p');msg.textContent='Product access ended. Returning to your account…';document.body.replaceChildren(msg)}
    if(navigate)location.replace('/beta/welcome');
  }
  async function check(){
    if(locked)return false;
    if(checking)return checking;
    checking=(async()=>{try{
      const r=await nativeFetch('/beta/account',{credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.any([life.signal,AbortSignal.timeout(8000)])});
      if(!r.ok)throw Error('account unavailable');const state=await r.json();
      if(!['active','owner'].includes(state.access)||!(/^[a-f0-9]{64}$/.test(state.context||''))||(accountContext&&accountContext!==state.context))throw Error('access ended or changed');accountContext=state.context;
      if(locked)return false;
      const link=document.getElementById('nwBetaFeedback');if(state.feedback===true&&!link&&document.body){const a=document.createElement('a');a.id='nwBetaFeedback';a.href='/beta/feedback';a.textContent='Give feedback';a.style.cssText='position:fixed;bottom:12px;right:12px;z-index:1100;padding:9px 13px;border:1px solid #5ecfb8;border-radius:5px;background:#102633;color:#c5f7ea;font:600 13px system-ui;text-decoration:none';document.body.appendChild(a)}else if(state.feedback!==true&&link)link.remove();
      productAnalytics=state.analytics?.enabled===true;document.documentElement.removeAttribute('data-nw-locked');if(!initialView&&document.visibilityState==='visible'&&productAnalytics){initialView=true;view('DASHBOARD')}return true;
    }catch{lock(true);return false}finally{checking=null}})();return checking;
  }
  const ready=check();heartbeat=setInterval(check,10000);
  const features={morningBrief:'BRIEFINGS',eveningBrief:'BRIEFINGS',changed:'WHAT_CHANGED',regionalDeltaButton:'REGIONAL_DELTA',regionalDeltaOpen:'REGIONAL_DELTA',intelligenceHistory:'ARCHIVE',activityDetails:'AIR_ACTIVITY',newsSourceDetails:'SOURCE_HEALTH'};
  document.addEventListener('click',e=>{if(!e.isTrusted)return;const element=e.target.closest?.('[id]');if(element&&Object.hasOwn(features,element.id))view(features[element.id])});
  window.fetch=async function(input,init={}){
    const request=new Request(input instanceof Request?input:new URL(String(input),location.origin),init),url=new URL(request.url);
    if(request.method!=='GET'||url.origin!==location.origin||url.search||!allowed.has(url.pathname))throw Error('Beta source not approved');
    if(!await ready||locked)throw Error('Beta access ended');
    const response=await nativeFetch(url.pathname,{method:'GET',headers:{accept:'application/json'},cache:'no-store',credentials:'same-origin',redirect:'error',signal:AbortSignal.any([life.signal,request.signal])});
    if([401,403,503].includes(response.status)){let code;try{code=(await response.clone().json()).error}catch{}if(denyCodes.has(code)||response.status===401){lock(true);throw Error('Beta access ended')}}
    if(response.ok&&response.headers.get('x-nw-account-context')!==accountContext){lock(true);throw Error('Beta account changed')}
    if(locked)throw Error('Beta access ended');return response;
  };
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){document.documentElement.setAttribute('data-nw-locked','');check()}});
  window.addEventListener('pagehide',()=>lock(false));window.addEventListener('pageshow',e=>{if(e.persisted)location.replace('/beta/welcome')});
  document.addEventListener('submit',e=>{if(e.target.id==='betaLogout'){try{channel?.postMessage('signed-out')}catch{};locked=true;memory.clear();life.abort();document.documentElement.setAttribute('data-nw-locked','');clearInterval(heartbeat)}});
})();
