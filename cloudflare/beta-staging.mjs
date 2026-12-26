import {service as disruptionService,admin as disruptionAdmin} from '../didm/service.mjs';
import {NEWS_TEST_PATH,NEWS_TEST_SW,newsTestStorage,newsTestApi} from './news-test-push.mjs';
import {newsTestBody,newsTestScript} from './news-test-ui.mjs';
function disruptions(env,action,body){
  const stub=env.TESTERS.get(env.TESTERS.idFromName('didm-staging-v1'));
  return stub.fetch('https://internal/didm/'+action,{method:'POST',body});
}
const BUILD_REVISION="local";
// Protected staging UI and aggregate review. Optional transactional mail is isolated from map data.
const origin='https://nordicwatch-staging-51.rospiggen.workers.dev';
const cookie='__Host-nw_beta';
const lifetime=8*3600;
const encoder=new TextEncoder();
const slots=Array.from({length:10},(_,i)=>String(i+1).padStart(2,'0'));
const hex=bytes=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
const bytes=s=>Uint8Array.from(s.match(/../g),v=>parseInt(v,16));
const keyPattern=/^[a-f0-9]{64}$/;
const version=(env,id)=>id==='00'?'owner':env['BETA_SLOT_'+id]??'initial';
function valid(env,id){
  return id==='00'||(slots.includes(id)&&/^[a-zA-Z0-9_-]{1,64}$/.test(version(env,id))&&version(env,id)!=='off');
}
function mac(key,env,id,purpose,signature){
  const payload=encoder.encode(['nw-staging',purpose,id,version(env,id)+(env.slotGeneration?':'+env.slotGeneration:'')].join(':'));
  return signature?crypto.subtle.verify('HMAC',key,bytes(signature),payload):
    crypto.subtle.sign('HMAC',key,payload).then(hex);
}
function headers(extra={}){
  return {'cache-control':'private, no-store','x-content-type-options':'nosniff',
    'referrer-policy':'same-origin','x-robots-tag':'noindex, nofollow',
    'x-frame-options':'DENY','x-nw-staging':BUILD_REVISION,...extra};
}
function page(label,body,status=200,script='',newsTest=false){
  const nonce=hex(crypto.getRandomValues(new Uint8Array(16)));
  const csp="default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'; script-src 'nonce-"+nonce+"'"+(newsTest?"; connect-src 'self'; worker-src 'self'":"");
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>NordicWatch · Closed beta</title><style>
*{box-sizing:border-box}body{background:#07121f;color:#e4effb;font:16px/1.5 system-ui;margin:0;padding:8vh 16px}
main{max-width:480px;margin:auto;background:linear-gradient(140deg,#123248,#0d1d30 60%);border:1px solid #30526c;border-radius:20px;padding:clamp(20px,5vw,36px)}
small{color:#81e7fa;font-weight:bold;letter-spacing:.13em}h1{margin:.25em 0;font-size:30px}
p{color:#bed1df}input,button,select{display:block;width:100%;margin:8px 0 16px;font:inherit;border:1px solid #42627d;background:#081727;color:inherit;padding:12px;border-radius:10px}
button{color:#031829;background:#80e5fa;font-weight:700;cursor:pointer}a{color:#82e7f6}code{overflow-wrap:anywhere}strong{color:#ffcb77}
main:has(.directory){max-width:880px}
.directory{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(325px,100%),1fr));gap:14px;margin:18px 0}
.directory article,.notice{border:1px solid #33536b;background:#0a1a2c;border-radius:14px;padding:16px;min-width:0;overflow-wrap:anywhere}
.directory h2{margin:0;font:700 17px/1.5 system-ui}
.directory p,.notice{font-size:14px}
.directory summary{cursor:pointer;color:#86e6fa;min-height:44px;display:flex;align-items:center;font-weight:650}
.directory input{font-size:16px}
.flex{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between}
.flex button,.flex form{flex:1;min-width:110px;margin:0}
.flex button{margin:4px 0;font-size:14px;min-height:44px;padding:9px}
.flex span{border:1px solid currentColor;border-radius:30px;color:#75dfc5;padding:3px 9px;font-size:12px}
.download{display:block;text-align:center;background:#80e5fa;color:#031829;margin:12px 0;padding:13px;border-radius:10px;font-size:16px;font-weight:700;text-decoration:none}
.download:hover,.download:focus-visible{background:#bcf3ff}
#android{margin:16px 0}#android details{margin-top:10px;color:#a6eafa}#android summary{cursor:pointer}
button.secondary{color:#afe4ff;background:#18364e}
button.danger{color:#ffb5a2;background:#301c22;border-color:#76424a}
details{margin-top:8px;border-top:1px solid #29455b}
textarea{width:100%;padding:12px;min-height:235px;background:#07121f;border:1px solid #42627d;border-radius:8px;color:#e4effb;font:15px/1.5 system-ui}
:focus-visible{outline:3px solid #ffcc69;outline-offset:3px}
nav{display:flex;flex-wrap:wrap;gap:8px;margin:20px 0}
nav a,.cta{border:1px solid #377084;border-radius:10px;padding:11px 15px;text-decoration:none;background:#103347;font-weight:600}
nav a:hover,.cta:hover{background:#1b485e}
.cta{display:inline-block;margin-bottom:16px}
summary{cursor:pointer;padding:12px 0;color:#80e5fa}
article,.notice,p{overflow-wrap:anywhere}
h3{margin:24px 0 8px}
[hidden]{display:none}
</style><main><small>NORDICWATCH · v5.4 STAGING</small><h1>${label}</h1>${body}</main>${script?'<script nonce="'+nonce+'">'+script+'</script>':''}</html>`,
    {status,headers:headers({'content-type':'text/html;charset=utf-8','content-security-policy':csp})});
}
const redirect=(path,value)=>new Response(null,{status:303,headers:headers({location:path,...(value?{'set-cookie':cookie+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+lifetime}:{})})});
const deny=(status=401)=>new Response(null,{status,headers:headers()});
const signin=(error='')=>page('Closed beta',`<p>Already invited? Use your code below or request a sign-in link. New here? Apply for access.</p>
<form action="/beta/login" method="post"><label>Access code<input type="password" name="code" maxlength="67" required autocomplete="current-password"></label>
<strong role="alert">${error}</strong><button>Sign in</button></form>${portalNav}<p>Sessions last up to 8 hours. Do not share your code. Local reports and settings can remain on this device.</p>`,error?401:200);
async function matchesOwner(key,code){
  const candidate=await crypto.subtle.importKey('raw',bytes(code),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const challenge=encoder.encode('nw-owner-check');
  const signature=await crypto.subtle.sign('HMAC',candidate,challenge);
  return crypto.subtle.verify('HMAC',key,signature,challenge);
}
const escapeHtml=value=>String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch]);
function contact(email,name){
  if(typeof email!=='string'||typeof name!=='string'||/[\x00-\x1f\x7f]/.test(email+name))return null;
  email=email.trim();
  name=name.trim();
  if(name.length>80||email.length>254||email.includes('..')||
     !/^[a-zA-Z0-9_+-][a-zA-Z0-9_.+-]{0,63}@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,63}$/.test(email))return null;
  const [user,domain]=email.split('@');
  if(user.endsWith('.')||domain.split('.').some(p=>!p||p.length>63||p.startsWith('-')||p.endsWith('-')))return null;
  return {email:user+'@'+domain.toLowerCase(),name};
}
function invitation(name,code){
  return [
    name?'Hello '+name+',':'Hello,','',
    'Welcome to the NordicWatch closed beta.','',
    'Sign in at '+origin+'/beta/login',
    'Your personal tester code is','',code,'',
    'Keep this code private. Please do not forward this invitation or include your code in feedback.',
    'NordicWatch is experimental. Coverage is incomplete and test layers are labelled. Do not rely on it for navigation or safety decisions.',
    'Please reply with feedback or to request removal.','',
    'Thank you for testing NordicWatch!'
  ].join('\r\n');
}
// One staging-only object, reachable exclusively through the authenticated Worker.
// Keep legacy slot derivation until the first management action on that slot.
function blank(id){return {id,name:'',email:'',enabled:true,generation:'',revision:0,lastLogin:null};}
const rotate=()=>hex(crypto.getRandomValues(new Uint8Array(16)));
const apkHash='cd6ba46d2fda1b34f82f757741b9ed824bea56ee66dd2bae4bf4515c91ed518c';
const digest=async data=>hex(await crypto.subtle.digest('SHA-256',data));
function androidStorage(env){
  return env.TESTERS.get(env.TESTERS.idFromName('android-staging-v1'));
}
export class TesterDirectory {
  constructor(ctx){this.store=ctx.storage;}
  async alarm(){
    await this.store.transaction(async tx=>{
      const data=await tx.get('portal');
      if(!data)return;
      prune(data,Date.now());
      await tx.put('portal',data);
      if(data.queue.length||data.feedback.length)await tx.setAlarm(Date.now()+hour);
    });
  }
  async fetch(req){
    if(req.url==='https://internal/news-test')return newsTestStorage(this.store,req);
    if(req.url.startsWith('https://internal/didm/'))return disruptionService(this.store,req);
    if(req.url==='https://internal/android'){
      const apk=await this.store.get(apkHash);
      if(!apk||await digest(apk)!==apkHash)return deny(503);
      return new Response(apk);
    }
    const input=await req.json();
    const {action,id,revision,email,name,generation}=input;
    return this.store.transaction(async tx=>{
      const rows=await tx.get('slots')??slots.map(blank);
      const row=rows.find(x=>x.id===id);
      const fail=status=>new Response(null,{status});
      if(action==='portal')return portalTransaction(tx,rows,input);
      if(action==='list')return Response.json(rows);
      if(!row)return fail(400);
      if(action==='check')return Response.json({id,enabled:row.enabled,generation:row.generation});
      if(action==='login'){
        if(!row.enabled||generation!==row.generation)return fail(409);
        row.lastLogin=Date.now();
      }else{
        if(revision!==row.revision)return fail(409);
        if(action==='draft')return row.enabled&&row.email?Response.json(row):fail(409);
        const previousGeneration=row.generation;
        if(action==='assign'){
          const person=contact(email,name);
          if(!person)return fail(400);
          if(rows.some(x=>x.id!==id&&x.email.toLowerCase()===person.email.toLowerCase()))return fail(422);
          if(row.email!==person.email){
            row.enabled=true;
            row.generation=rotate();
            row.lastLogin=null;
          }
          Object.assign(row,person);
        }else if(['disable','enable','rotate','remove'].includes(action)){
          if(action==='remove')Object.assign(row,{name:'',email:'',lastLogin:null});
          if(action!=='rotate')row.enabled=action==='enable';
          row.generation=rotate();
        }else return fail(400);
        if(action!=='assign'||row.generation!==previousGeneration){
          delete row.ticket;
          delete row.requested;
          const data=await tx.get('portal');
          if(data){
            if(action==='remove'||action==='assign')data.feedback=data.feedback.filter(f=>f.slot!==id);
            if(row.email)data.queue=data.queue.filter(q=>!sameEmail(q.email,row.email));
            await tx.put('portal',data);
          }
        }
        row.revision++;
      }
      await tx.put('slots',rows);
      return Response.json(row);
    });
  }
}
async function directory(env,action,id,fields={}){
  const stub=env.TESTERS.get(env.TESTERS.idFromName('beta-directory-v1'));
  const r=await stub.fetch('https://internal/slots',{method:'POST',body:JSON.stringify({...fields,id,action})});
  if(!r.ok){
    if([400,409,422].includes(r.status))return {error:r.status};
    throw Error('Directory unavailable');
  }
  return r.json();
}
function scoped(env,row){
  if(!row||row.error||!row.enabled||!valid(env,row.id))return null;
  return row.generation?{['BETA_SLOT_'+row.id]:version(env,row.id),slotGeneration:row.generation}:env;
}
const back='<p><a href="/beta/account">Back to account</a></p>';
function card(row,env){
  const {id,email,name,enabled,revision,lastLogin}=row;
  const allowed=valid(env,id);
  const state=!allowed?'Blocked in settings':!enabled?'Disabled':!email?'Unassigned':lastLogin?'Active':'Awaiting login';
  const form='<form action="/beta/manage" method="post"><input type="hidden" name="slot" value="'+id+'"><input type="hidden" name="revision" value="'+revision+'">';
  const action=(op,label,style='secondary')=>form+'<button class="'+style+'" name="action" value="'+op+'">'+label+'</button></form>';
  return `<article id="slot-${id}"><div class="flex"><h2>Tester ${id}</h2><span>${state}</span></div>
    <p>${escapeHtml(name)} ${escapeHtml(email)||'No contact saved'}<br>
    Last login · ${lastLogin?new Date(lastLogin).toISOString().slice(0,16).replace('T',' ')+' UTC':'No record'}</p>
    <div class="flex">${allowed&&enabled&&email?action('draft','Reusable code',''):''}
    ${allowed&&enabled&&email?'<form action="/beta/review" method="post"><input type="hidden" name="choice" value="'+id+':'+revision+'"><button class="secondary" name="op" value="send">One-time link</button></form>':''}
    ${allowed?action(enabled?'disable':'enable',enabled?'Disable':'Reactivate with new code'):''}</div>
    ${allowed?`<details><summary>${email?'Edit contact':'＋ Add tester'}</summary>
    ${form}<label>Email<input type="email" name="email" value="${escapeHtml(email)}" required maxlength="254"></label>
    <label>Name (optional)<input name="name" value="${escapeHtml(name)}" maxlength="80"></label>
    <p>Assigning a new address immediately revokes the previous code and session.</p>
    <button name="action" value="assign">Save &amp; prepare invitation</button></form></details>`:''}
    <details><summary>Reset or remove</summary><p>Both options revoke access with the old code immediately. Removal also clears contact and login details.</p>
    ${enabled&&allowed?action('rotate','Generate replacement code'):''}${action('remove','Remove tester','danger')}</details></article>`;
}
async function management(env){
  const data=await portal(env,'dashboard'),rows=data.rows;
  const options=rows.filter(r=>r.enabled&&valid(env,r.id)&&!r.email);
  return `<h2 id="testers">Tester management</h2><p>${rows.filter(r=>r.email).length} of 10 contacts · Last login recorded from v4.6 onward.</p>
  ${inbox(data,rows.filter(r=>!r.email&&valid(env,r.id)),!!env.BETA_RESEND_KEY)}
  <p class="notice">An unassigned slot may already have a working code. Confirm the slot before assigning it. Use One-time link for email access. Reusable codes remain available for existing testers.</p>
  <div class="directory">${rows.map(r=>card(r,env)).join('')}</div>
  ${options.length?'<form method="post" action="/beta/invite"><label>Unassigned slot<select name="slot">'+options.map(r=>'<option>'+r.id+'</option>').join('')+'</select></label><button class="secondary">Show individual code</button></form>':''}`;
}
async function manage(request,env,key,path){
  if(!/^application\/x-www-form-urlencoded(?:;|$)/i.test(request.headers.get('content-type')||'')||
    !/^\d{1,4}$/.test(request.headers.get('content-length')||'')||Number(request.headers.get('content-length'))>2500)return deny(400);
  const data=new URLSearchParams(await request.text()),slot=data.get('slot');
  const op=path==='/beta/invite'?'legacy':data.get('action');
  if(!slots.includes(slot)||(!valid(env,slot)&&op!=='remove'))return deny(400);
  let row;
  if(op==='legacy'){
    row=(await directory(env,'list')).find(r=>r.id===slot);
    if(row.email||!row.enabled)return deny(409);
  }else{
    if(!['assign','enable','disable','remove','rotate','draft'].includes(op)||!/^\d+$/.test(data.get('revision')))return deny(400);
    row=await directory(env,op,slot,{revision:Number(data.get('revision')),email:data.get('email'),name:data.get('name')||''});
    if(row.error)return page('Review tester',({400:'Check the email address and name.',409:'This slot changed. Reload the list.',422:'That address is already assigned.'})[row.error]+back,row.error);
    if(!row.enabled)return redirect('/beta/account#slot-'+slot);
  }
  const code=slot+'-'+await mac(key,scoped(env,row),slot,'invite');
  let body=back+'<p>Share privately with one tester. Reopening this slot shows the same code.</p><code>'+code+'</code>';
  if(row.email){
    const text=invitation(row.name,code);
    const link='mailto:'+row.email+'?subject=NordicWatch%20closed%20beta&body='+encodeURIComponent(text);
    body+=`<p>To · ${escapeHtml(row.email)}</p><a href="${escapeHtml(link)}">Open email draft ↗</a>
      <p>Review the address and send in your mail app. Nothing has been sent automatically. You can also copy the invitation below.</p>
      <textarea readonly aria-label="Invitation">${escapeHtml(text)}</textarea>`;
  }
  return page('Tester '+slot,body);
}
// The directory serializes registration, slot changes and one-time link consumption.
const hour=3600000;
const sameEmail=(a,b)=>a.toLowerCase()===b.toLowerCase();
function issue(entry,now,kind){
  const ttl=kind==='login'?hour/4:24*hour;
  entry.ticket={nonce:rotate(),expires:now+ttl,kind,issued:now};
  entry.requested=true;
  return {email:entry.email,ticket:entry.ticket};
}
function prune(data,now){
  data.queue=data.queue.filter(q=>q.until>now);
  data.feedback=data.feedback.filter(f=>f.created+30*24*hour>now);
}
async function portalTransaction(tx,rows,input){
  const {op,ref,email,name,slot,revision,generation,message,category,nonce,allowed}=input;
  const now=Date.now();
  const data=await tx.get('portal')??{queue:[],feedback:[]};
  prune(data,now);
  const q=data.queue.find(x=>x.ref===ref);
  const row=rows.find(x=>x.id===slot);
  const fail=(status=409)=>new Response(null,{status});
  let result={};
  if(op==='dashboard'){
    return Response.json({...data,rows});
  }else if(op==='apply'||op==='request'){
    const existing=rows.find(x=>x.email&&sameEmail(x.email,email));
    if(op==='apply'){
      if(existing||data.queue.some(x=>sameEmail(x.email,email))||data.queue.length>=48)return Response.json({});
      const entry={ref:rotate(),email,name,until:now+24*hour,created:now};
      data.queue.push(entry);
      result=issue(entry,now,'verify');
    }else{
      if(!existing?.enabled||!allowed.includes(existing.id))return Response.json({});
      // A third party knowing the address must never invalidate a pending sign-in link.
      if(existing.ticket?.expires>now){
        if(existing.ticket.issued+300000>now)return Response.json({});
        existing.ticket.issued=now;
        existing.requested=true;
        result={email:existing.email,ticket:existing.ticket};
      }else result=issue(existing,now,'login');
    }
  }else if(op==='consume'){
    const entry=[...data.queue,...rows].find(x=>x.ticket?.nonce===nonce);
    if(!entry||entry.ticket.expires<=now)return fail();
    if(entry.ticket.kind==='verify'){
      entry.verified=true;
      entry.until=now+7*24*hour;
      result={verified:true};
    }else{
      if(!entry.enabled||!allowed.includes(entry.id))return fail();
      entry.lastLogin=now;
      result={id:entry.id,generation:entry.generation,enabled:true};
    }
    delete entry.ticket;
    delete entry.requested;
  }else if(op==='reject'||op==='approve'){
    if(!q)return fail();
    if(op==='approve'){
      if(!q.verified||!row||row.revision!==revision||row.email||!allowed.includes(slot)||
        rows.some(x=>sameEmail(x.email,q.email)))return fail();
      Object.assign(row,{email:q.email,name:q.name,enabled:true,generation:rotate(),lastLogin:null});
      row.revision++;
      result=issue(row,now,'invite');
    }
    data.queue=data.queue.filter(x=>x!==q);
  }else if(op==='send'){
    if(q&&!q.verified)result={email:q.email,ticket:q.ticket};
    else if(row?.enabled&&row.email&&row.revision===revision&&allowed.includes(slot)){
      result=row.ticket?.expires>now?{email:row.email,ticket:row.ticket}:issue(row,now,'login');
    }else return fail();
  }else if(op==='sent'){
    const entry=[...data.queue,...rows].find(x=>x.ticket?.nonce===nonce);
    if(!entry)return fail();
    entry.requested=false;
  }else if(op==='dismiss'){
    data.feedback=data.feedback.filter(f=>f.ref!==ref);
  }else if(op==='feedback'||op==='leave'){
    if(!row?.enabled||row.generation!==generation)return fail();
    if(op==='leave'){
      Object.assign(row,{...blank(slot),enabled:false,generation:rotate(),revision:row.revision+1});
      delete row.ticket;
      delete row.requested;
      data.feedback=data.feedback.filter(f=>f.slot!==slot);
    }else{
      if(data.feedback.length>=24||data.feedback.some(f=>f.slot===slot&&f.created+60000>now))return fail();
      data.feedback.unshift({ref:rotate(),slot,category,message,created:now});
    }
  }else return fail(400);
  if((data.queue.length||data.feedback.length)&&tx.getAlarm&&!(await tx.getAlarm()))await tx.setAlarm(now+hour);
  await tx.put('portal',data);
  await tx.put('slots',rows);
  return Response.json(result);
}

const loginNav='<p><a href="/beta/login">Back to sign in</a></p>';
const portalNav='<nav><a href="/beta/apply">Apply for beta access</a><a href="/beta/request">Request a sign-in link</a></nav>';
function signup(apply){
  return page(apply?'Apply for beta access':'Request a sign-in link',`
    <p>${apply?'Try NordicWatch in your browser. Confirm your email first. The owner reviews each application before granting access.':'Already approved? Enter your registered email. New sign-in links are single use and valid for 15 minutes. Wait five minutes before requesting a resend.'}</p>
    <form method="post" action="/beta/${apply?'apply':'request'}">
    ${apply?'<label>Name (optional)<input name="name" maxlength="80" autocomplete="name"></label>':''}
    <label>Email address<input name="email" type="email" autocomplete="email" required maxlength="254"></label>
    <label hidden>Leave blank<input name="website" tabindex="-1" autocomplete="off"></label>
    ${apply?'<p class="notice">We use your details to administer beta access. Unconfirmed applications expire after 24 hours, pending applications after 7 days. Contact beta@nordicwatch.eu to withdraw.</p>':''}
    <button>${apply?'Request verification':'Request link'}</button></form>${loginNav}`);
}
function linkPage(){
  return page('Confirm your link',`<p>Continue to confirm your email or sign in to the beta on this device.</p>
    <form method="post" action="/beta/consume"><input type="hidden" name="token"><button disabled>Continue</button></form>
    <noscript>Enable JavaScript to use this private link.</noscript>${loginNav}`,200,`
    const token=location.hash.slice(1);
    history.replaceState(null,'',location.pathname);
    if(/^[a-f0-9]{96}$/.test(token)){
      document.querySelector('[name=token]').value=token;
      document.querySelector('button').disabled=false;
    }else document.querySelector('p').textContent='Open the complete link in your email.'`);
}
const allowedSlots=env=>slots.filter(s=>valid(env,s));
const portal=(env,op,fields={})=>directory(env,'portal','',{...fields,op,allowed:allowedSlots(env)});
async function deliver(env,key,result,manual=false){
  const {ticket,email}=result;
  if(!ticket||(!manual&&!env.BETA_RESEND_KEY))return;
  const token=ticket.nonce+await mac(key,env,'00','portal:'+ticket.nonce);
  const url=origin+'/beta/link#'+token;
  const subject='NordicWatch · '+({verify:'Confirm your email',invite:'Your beta application was approved',login:'Your sign-in link'})[ticket.kind];
  const text=[subject,'',ticket.kind==='verify'?'Confirm your email to join the waiting list.':'Use this link to sign in on your personal device.',url,'',
    'Use once before '+new Date(ticket.expires).toUTCString()+'. Do not share this link.',
    'If you did not request access, ignore this message.'].join('\n');
  if(!manual){
    try{
      const response=await fetch('https://api.resend.com/emails',{method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),
        headers:{authorization:'Bearer '+env.BETA_RESEND_KEY,'content-type':'application/json','Idempotency-Key':'nw-'+ticket.nonce+'-'+ticket.issued},
        body:JSON.stringify({from:'NordicWatch <beta@nordicwatch.eu>',to:[email],subject,text})});
      if(response.ok){
        await portal(env,'sent',{nonce:ticket.nonce});
        return true;
      }
    }catch{}
    return false;
  }
  const draft='mailto:'+email+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(text);
  return page('Send private link',`<p>To · ${escapeHtml(email)}</p><p>No automatic delivery confirmed. Review the recipient and send from your mail app.</p>
    <a class="cta" href="${escapeHtml(draft)}">Open email draft ↗</a>
    <textarea readonly aria-label="Private message">${escapeHtml(text)}</textarea>
    <form method="post" action="/beta/review"><input type="hidden" name="nonce" value="${ticket.nonce}"><button name="op" value="sent">Mark as sent</button></form>${back}`);
}
function validForm(request){
  return /^application\/x-www-form-urlencoded(?:;|$)/i.test(request.headers.get('content-type')||'')&&
    /^[1-9]\d{0,3}$/.test(request.headers.get('content-length')||'');
}
async function publicPortal(request,env,key,path,ctx){
  if(request.method!=='POST'){
    if(path==='/beta/link')return linkPage();
    return path==='/beta/consume'?deny(405):signup(path==='/beta/apply');
  }
  if(!validForm(request))return deny(400);
  const ip=request.headers.get('cf-connecting-ip')||'unknown';
  if(!(await env.LOGIN_LIMIT.limit({key:'portal:'+ip})).success)return deny(429);
  const data=new URLSearchParams(await request.text());
  if(path==='/beta/consume'){
    const token=data.get('token')||'',nonce=token.slice(0,32);
    const expired=()=>page('Link unavailable','<p>This link has expired or was already used.</p>'+portalNav+loginNav,409);
    if(!/^[a-f0-9]{96}$/.test(token)||!await mac(key,env,'00','portal:'+nonce,token.slice(32)))return expired();
    const result=await portal(env,'consume',{nonce});
    if(result.error)return expired();
    if(result.verified)return page('Email confirmed','<p>Your application is waiting for owner approval. If approved, you will receive a separate sign-in link.</p>'+loginNav);
    const end=Math.floor(Date.now()/1000)+lifetime;
    return redirect('/',result.id+'.'+end+'.'+await mac(key,scoped(env,result),result.id,'session:'+end));
  }
  if(path==='/beta/link')return deny(405);
  const apply=path==='/beta/apply';
  const person=contact(data.get('email'),apply?data.get('name')||'':'');
  if(!person)return page('Check your details','<p>Enter a valid email address and a shorter name.</p>'+portalNav,400);
  const accepted=page('Request received','<p>If eligible, you will receive a private link by email. Delivery may require manual review. Check your spam folder or contact beta@nordicwatch.eu.</p>'+loginNav);
  if(!data.get('website')&&(await (env.SIGNUP_LIMIT||env.LOGIN_LIMIT).limit({key:'signup:'+ip})).success){
    const result=await portal(env,apply?'apply':'request',person);
    const sending=deliver(env,key,result);
    if(ctx?.waitUntil)ctx.waitUntil(sending);else await sending;
  }
  return accepted;
}

function inbox(data,options,automatic){
  const form='<form action="/beta/review" method="post">';
  const hidden=(name,value)=>`<input type="hidden" name="${name}" value="${value}">`;
  const button=(op,label,style='')=>`<button class="${style}" name="op" value="${op}">${label}</button>`;
  const when=ms=>new Date(ms).toISOString().slice(0,16).replace('T',' ')+' UTC';
  const pending=data.queue.filter(q=>q.verified);
  const verify=data.queue.filter(q=>!q.verified);
  const requests=data.rows.filter(r=>r.requested&&r.enabled&&r.email);
  const slotsMenu=options.map(r=>`<option value="${r.id}:${r.revision}">Tester ${r.id}</option>`).join('');
  const applicant=q=>`<article><h2>${escapeHtml(q.name||'Applicant')}</h2><p>${escapeHtml(q.email)}<br>${when(q.created)}</p>
    ${form}${hidden('ref',q.ref)}
    ${q.verified?(options.length?`<label>Confirm an unused slot<select name="choice" required><option value="">Select a slot</option>${slotsMenu}</select></label>${button('approve','Approve')}`:'<p>No open slots</p>'):
    button('send',q.requested?'Prepare verification email':'Reopen verification draft','secondary')}
    </form>${form}${hidden('ref',q.ref)}${button('reject','Reject & remove','danger')}</form></article>`;
  return `<nav><a href="#pending">Pending · ${pending.length}</a><a href="#verify">Verification · ${verify.length}</a><a href="#links">Links · ${requests.length}</a><a href="#feedback">Feedback · ${data.feedback.length}</a><a href="#contacts">Testers</a></nav>
    <p class="notice">${automatic?'Automatic email configured. Check delivery requests below.':'Manual delivery · Open each draft, send privately and mark it as sent.'} Approving a slot replaces any previous code, even if no contact is listed.</p>
    <h3 id="pending">Pending approval</h3>${pending.length?'<div class="directory">'+pending.map(applicant).join('')+'</div>':'<p>No verified applications yet.</p>'}
    <h3 id="verify">Awaiting email verification</h3><div class="directory">${verify.map(applicant).join('')}</div>
    <h3 id="links">Link requests</h3><div class="directory">${requests.map(r=>`<article>${escapeHtml(r.email)}${form}${hidden('choice',r.id+':'+r.revision)}${button('send','Prepare sign-in email')}</form></article>`).join('')}</div>
    <details id="feedback"><summary>Feedback · ${data.feedback.length}</summary>${data.feedback.map(f=>`<article class="notice"><b>Tester ${f.slot} · ${escapeHtml(f.category)}</b><p>${when(f.created)}</p><p>${escapeHtml(f.message)}</p>${form}${hidden('ref',f.ref)}${button('dismiss','Delete feedback','secondary')}</form></article>`).join('')}</details>
    <h3 id="contacts">Tester slots</h3>`;
}
async function review(request,env,key){
  if(!validForm(request))return deny(400);
  const d=new URLSearchParams(await request.text()),op=d.get('op');
  if(!['approve','reject','send','sent','dismiss'].includes(op))return deny(400);
  const [slot,rev]=(d.get('choice')||'').split(':');
  const result=await portal(env,op,{ref:d.get('ref'),nonce:d.get('nonce'),slot,revision:Number(rev)});
  if(result.error)return page('Review again','<p>Application or slot changed. Check available slots and existing contacts.</p>'+back,409);
  if(result.ticket){
    if(op==='approve'&&await deliver(env,key,result))return page('Approved','<p>Invitation accepted by the email provider.</p>'+back);
    return deliver(env,key,result,true);
  }
  return redirect('/beta/account#testers');
}
const androidPath='/beta/android/NordicWatch-5.5-Beta.apk';
const androidPanel=`<section class="notice" id="android" aria-label="Android beta">
  <div class="flex"><b>NordicWatch 5.5 Beta</b><span>Android 8+ · APK</span></div>
  <a class="download" href="${androidPath}" download>Download Android Beta</a>
  Open the APK on your Android phone and sign in with your beta account. If prompted, allow installation from your browser only for this install.
  <details><summary>Verify download · SHA-256</summary><code>${apkHash}</code></details>
</section>`;
const testerPanel=`<h2>Feedback</h2>
  <form action="/beta/feedback" method="post">
  <label>Topic<select name="category"><option>Bug</option><option>Suggestion</option><option>Other</option></select></label>
  <label>Message<textarea name="message" maxlength="700" required></textarea></label>
  <p>Shared with the owner for up to 30 days. Leave out personal details, locations and access codes.</p>
  <button>Send feedback</button></form>
  <details><summary>Leave the beta</summary><p>This removes your contact and feedback and ends access on all devices.</p>
  <form action="/beta/leave" method="post"><button name="confirm" value="leave" class="danger">Confirm and leave</button></form></details>`;
async function testerAction(request,env,path,id,scope){
  if(!validForm(request))return deny(400);
  const d=new URLSearchParams(await request.text()),leave=path==='/beta/leave';
  const message=(d.get('message')||'').trim(),category=d.get('category');
  if(leave?d.get('confirm')!=='leave':(!message||message.length>700||!['Bug','Suggestion','Other'].includes(category)))return deny(400);
  const result=await portal(env,leave?'leave':'feedback',{slot:id,generation:scope.slotGeneration||'',category,message});
  if(result.error)return page('Unable to save','<p>Wait a minute and try again. If the inbox is full, contact beta@nordicwatch.eu.</p>'+back,409);
  if(leave)return logout();
  return page('Feedback received','<p>Thank you for helping improve NordicWatch.</p><a href="/">Return to map</a>'+back);
}
function logout(){
  return new Response(null,{status:303,headers:headers({
    location:'/beta/login','clear-site-data':'"cache"','set-cookie':cookie+'=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0'})});
}

async function handle(request,env,ctx){
  const url=new URL(request.url),path=url.pathname;
  if(url.origin!==origin)return deny(403);
  const post=request.method==='POST';
  if(!post&&!['GET','HEAD'].includes(request.method))return deny(405);
  if(post&&request.headers.get('origin')!==origin)return deny(403);
  // Public Digital Asset Links for the independently signed Android staging beta.
  if(!post&&path==='/.well-known/assetlinks.json'){
    const links=[{relation:['delegate_permission/common.handle_all_urls'],target:{
      namespace:'android_app',package_name:'eu.nordicwatch.beta',
      sha256_cert_fingerprints:['CC:A1:9C:4D:9A:8E:DB:2A:11:A7:4E:01:06:08:B9:5B:C3:C1:88:56:18:98:54:2A:62:72:05:05:A1:C7:CF:4B']
    }}];
    return new Response(request.method==='HEAD'?null:JSON.stringify(links),{
      headers:headers({'content-type':'application/json','cache-control':'public, max-age=300'})});
  }
  if(!post&&path==='/sw.js')return env.ASSETS.fetch(new Request(origin+'/sw.js'));
  // Static, data-free test worker must remain updatable after the beta session expires.
  if(!post&&path===NEWS_TEST_PATH+'sw.js')return new Response(request.method==='HEAD'?null:NEWS_TEST_SW,{
    headers:headers({'content-type':'application/javascript;charset=utf-8','content-security-policy':"default-src 'none'"})});
  if(post&&path==='/beta/logout')return logout();
  const configured=typeof env.BETA_OWNER==='string'&&keyPattern.test(env.BETA_OWNER);
  if(!post&&path==='/beta/setup'&&!configured){
    return page('Owner setup',`<p>Generate a private owner code locally. Save it in your password manager and set it as the encrypted BETA_OWNER secret on nordicwatch-staging-51 in Cloudflare. Deploy the secret, then sign in.</p>
      <button id="generate">Generate locally</button><input id="result" type="password" aria-label="Owner code" readonly autocomplete="off">
      <button id="copy" disabled>Copy owner code</button><p>Generating a code here grants no access. Never paste the code in chat or send it to testers.</p><a href="/beta/login">Sign in</a>`,
      200,`const input=document.querySelector('#result'),copy=document.querySelector('#copy');
      document.querySelector('#generate').onclick=e=>{input.value=Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');e.target.disabled=true;copy.disabled=false};
      copy.onclick=async()=>{await navigator.clipboard.writeText(input.value);copy.textContent='Copied'};`);
  }
  if(!configured)return path==='/'||path==='/beta/login'?page('Closed beta','<p>Access is paused until owner setup is complete.</p>',503):deny();
  const key=await crypto.subtle.importKey('raw',bytes(env.BETA_OWNER),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
  const now=Math.floor(Date.now()/1000);
  if(['/beta/apply','/beta/request','/beta/link','/beta/consume'].includes(path))
    return publicPortal(request,env,key,path,ctx);
  if(path==='/beta/login'){
    if(!post)return signin();
    if(!(await env.LOGIN_LIMIT.limit({key:request.headers.get('cf-connecting-ip')||'unknown'})).success)
      return page('Please wait','<p>Too many attempts. Wait one minute and try again.</p>',429);
    if(!/^application\/x-www-form-urlencoded(?:;|$)/i.test(request.headers.get('content-type')||'')||
       !/^\d{1,3}$/.test(request.headers.get('content-length')||''))return deny(400);
    const code=new URLSearchParams(await request.text()).get('code')?.trim()||'';
    const match=/^(\d{2})-([a-f0-9]{64})$/.exec(code);
    const id=match?.[1]||'00';
    const owner=keyPattern.test(code)&&await matchesOwner(key,code);
    let scope=env;
    if(!owner){
      const row=match&&slots.includes(id)&&valid(env,id)&&await directory(env,'check',id);
      scope=scoped(env,row);
      if(!scope||!await mac(key,scope,id,'invite',match[2])||
        (await directory(env,'login',id,{generation:row.generation})).error)
        return signin('Code not recognized. Check with the beta owner.');
    }
    const end=now+lifetime;
    return redirect('/',id+'.'+end+'.'+await mac(key,scope,id,'session:'+end));
  }
  const token=(request.headers.get('cookie')||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(cookie+'='))?.slice(cookie.length+1);
  const [,id,end,sig]=/^(\d{2})\.(\d{10})\.([a-f0-9]{64})$/.exec(token||'')||[];
  const scope=valid(env,id)&&+end>now&&+end<=now+lifetime&&
    (id==='00'?env:scoped(env,await directory(env,'check',id)));
  if(!scope||!await mac(key,scope,id,'session:'+end,sig))
    return !post&&(path==='/'||request.headers.get('sec-fetch-mode')==='navigate')?redirect('/beta/login'):deny();
  if(path===NEWS_TEST_PATH||path===NEWS_TEST_PATH+'api'){
    if(id!=='00')return deny(403);
    if(path===NEWS_TEST_PATH){
      if(post)return deny(405);
      return page('News notification test',newsTestBody,200,newsTestScript,true);
    }
    const result=await newsTestApi(request,env);
    return new Response(result.body,{status:result.status,headers:headers({'content-type':'application/json'})});
  }
  if(env.DIDM==='reviewed'&&path==='/beta/disruptions'){
    if(id!=='00')return deny(403);
    if(post){
      if(!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')||
        !/^\d{1,4}$/.test(request.headers.get('content-length')||'')||+request.headers.get('content-length')>2048)return deny(400);
      const result=await disruptions(env,'edit',await request.text());
      return result.ok?redirect('/beta/disruptions'):page('Review not saved','<a href="/beta/disruptions">Reload and check fields</a>',409);
    }
    const data=await (await disruptions(env,'admin')).json();
    return page('Industrial disruption',disruptionAdmin(data,escapeHtml));
  }
  if(env.DIDM==='reviewed'&&!post&&path==='/beta/disruption-summary'){
    const summary=await disruptions(env,'read');
    return new Response(request.method==='HEAD'?null:summary.body,{status:summary.status,headers:headers({'content-type':'application/json'})});
  }
  if(!post&&path===androidPath){
    const file=await androidStorage(env).fetch('https://internal/android');
    if(!file.ok)return page('Download unavailable','<p>Please try again later.</p>'+back,503);
    return new Response(request.method==='HEAD'?null:file.body,{headers:headers({
      'content-type':'application/vnd.android.package-archive',
      'content-disposition':'attachment; filename="NordicWatch-5.5-Beta.apk"',
      'cross-origin-resource-policy':'same-origin'
    })});
  }
  if(!post&&path==='/beta/session'){
    const session=deny(204);
    if(id==='00')session.headers.set('X-NW-Manage-Testers','1');
    return session;
  }
  if(post&&path==='/beta/review'&&id==='00')return review(request,env,key);
  if(post&&id!=='00'&&['/beta/feedback','/beta/leave'].includes(path))return testerAction(request,env,path,id,scope);
  if(!post&&path==='/beta/account'){
    const manage=id==='00'?'<p><a href="'+NEWS_TEST_PATH+'">News notification test · owner pilot</a></p>'+(env.DIDM==='reviewed'?'<p><a href="/beta/disruptions">Review industrial disruptions</a></p>':'')+await management(env):testerPanel;
    return page(id==='00'?'Beta owner':'Tester '+id,'<a href="/">Return to map</a>'+androidPanel+manage+'<p>Sign out before leaving this device. Saved local data stays in this browser.</p><form method="post" action="/beta/logout"><button>Sign out</button></form><a href="/">Return to map</a>');
  }
  if(post&&['/beta/invite','/beta/manage'].includes(path)&&id==='00')return manage(request,env,key,path);
  if(post)return deny(403);
  const res=await env.ASSETS.fetch(request);
  const h=new Headers(res.headers);
  h.set('cache-control','private, no-store');
  return new Response(res.body,{status:res.status,headers:h});
}
export default {async scheduled(event,env){
  if(env.DIDM==='reviewed'&&!(await disruptions(env,'run')).ok)throw Error('DIDM refresh unavailable');
},async fetch(request,env,ctx){
  try{return await handle(request,env,ctx);}catch{return deny(503);}
}};
