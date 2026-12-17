const BUILD_REVISION="local";
// Only the static staging UI. No production bindings, provider credentials or data calls.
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
function page(label,body,status=200,script=''){
  const nonce=hex(crypto.getRandomValues(new Uint8Array(16)));
  const csp="default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'; script-src 'nonce-"+nonce+"'";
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
button.secondary{color:#afe4ff;background:#18364e}
button.danger{color:#ffb5a2;background:#301c22;border-color:#76424a}
details{margin-top:8px;border-top:1px solid #29455b}
textarea{width:100%;padding:12px;min-height:235px;background:#07121f;border:1px solid #42627d;border-radius:8px;color:#e4effb;font:15px/1.5 system-ui}
:focus-visible{outline:3px solid #ffcc69;outline-offset:3px}
</style><main><small>NORDICWATCH · v4.6 STAGING</small><h1>${label}</h1>${body}</main>${script?'<script nonce="'+nonce+'">'+script+'</script>':''}</html>`,
    {status,headers:headers({'content-type':'text/html;charset=utf-8','content-security-policy':csp})});
}
const redirect=(path,value)=>new Response(null,{status:303,headers:headers({location:path,...(value?{'set-cookie':cookie+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+lifetime}:{})})});
const deny=(status=401)=>new Response(null,{status,headers:headers()});
const signin=(error='')=>page('Closed beta',`<p>Access is limited to invited testers. Use your individual code on a personal device.</p>
<form action="/beta/login" method="post"><label>Access code<input type="password" name="code" maxlength="67" required autocomplete="current-password"></label>
<strong role="alert">${error}</strong><button>Sign in</button></form><p>Sessions last up to 8 hours. Do not share your code. Local reports and settings can remain on this device.</p>`,error?401:200);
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
export class TesterDirectory {
  constructor(ctx){this.store=ctx.storage;}
  async fetch(req){
    const {action,id,revision,email,name,generation}=await req.json();
    return this.store.transaction(async tx=>{
      const rows=await tx.get('slots')??slots.map(blank);
      const row=rows.find(x=>x.id===id);
      const fail=status=>new Response(null,{status});
      if(action==='list')return Response.json(rows);
      if(!row)return fail(400);
      if(action==='check')return Response.json({id,enabled:row.enabled,generation:row.generation});
      if(action==='login'){
        if(!row.enabled||generation!==row.generation)return fail(409);
        row.lastLogin=Date.now();
      }else{
        if(revision!==row.revision)return fail(409);
        if(action==='draft')return row.enabled&&row.email?Response.json(row):fail(409);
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
    <div class="flex">${allowed&&enabled&&email?action('draft','Email invitation',''):''}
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
  const rows=await directory(env,'list');
  const options=rows.filter(r=>r.enabled&&valid(env,r.id)&&!r.email);
  return `<h2 id="testers">Tester management</h2><p>${rows.filter(r=>r.email).length} of 10 contacts · Last login recorded from v4.6 onward.</p>
  <p class="notice">An unassigned slot may already have a working code. Confirm the slot before assigning it. You review and send each invitation in your mail app.</p>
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
async function handle(request,env){
  const url=new URL(request.url),path=url.pathname;
  if(url.origin!==origin)return deny(403);
  const post=request.method==='POST';
  if(!post&&!['GET','HEAD'].includes(request.method))return deny(405);
  if(post&&request.headers.get('origin')!==origin)return deny(403);
  if(!post&&path==='/sw.js')return env.ASSETS.fetch(new Request(origin+'/sw.js'));
  if(post&&path==='/beta/logout')return new Response(null,{status:303,headers:headers({
    location:'/beta/login','clear-site-data':'"cache"','set-cookie':cookie+'=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0'})});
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
  if(!post&&path==='/beta/session'){
    const session=deny(204);
    if(id==='00')session.headers.set('X-NW-Manage-Testers','1');
    return session;
  }
  if(!post&&path==='/beta/account'){
    const manage=id==='00'?await management(env):'';
    return page(id==='00'?'Beta owner':'Tester '+id,manage+'<p>Sign out before leaving this device. Saved local data stays in this browser.</p><form method="post" action="/beta/logout"><button>Sign out</button></form><a href="/">Return to map</a>');
  }
  if(post&&['/beta/invite','/beta/manage'].includes(path)&&id==='00')return manage(request,env,key,path);
  if(post)return deny(403);
  const res=await env.ASSETS.fetch(request);
  const h=new Headers(res.headers);
  h.set('cache-control','private, no-store');
  return new Response(res.body,{status:res.status,headers:h});
}
export default {async fetch(request,env){
  try{return await handle(request,env);}catch{return deny(503);}
}};
