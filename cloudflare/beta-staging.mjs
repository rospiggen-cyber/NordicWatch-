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
  const payload=encoder.encode(['nw-staging',purpose,id,version(env,id)].join(':'));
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
</style><main><small>NORDICWATCH · v4.4 STAGING</small><h1>${label}</h1>${body}</main>${script?'<script nonce="'+nonce+'">'+script+'</script>':''}</html>`,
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
    if(!owner&&!(match&&slots.includes(id)&&valid(env,id)&&await mac(key,env,id,'invite',match[2])))return signin('Code not recognized. Check with the beta owner.');
    const end=now+lifetime;
    return redirect('/',id+'.'+end+'.'+await mac(key,env,id,'session:'+end));
  }
  const token=(request.headers.get('cookie')||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(cookie+'='))?.slice(cookie.length+1);
  const [,id,end,sig]=/^(\d{2})\.(\d{10})\.([a-f0-9]{64})$/.exec(token||'')||[];
  if(!valid(env,id)||+end<=now||+end>now+lifetime||!await mac(key,env,id,'session:'+end,sig))
    return !post&&(path==='/'||request.headers.get('sec-fetch-mode')==='navigate')?redirect('/beta/login'):deny();
  if(!post&&path==='/beta/session')return deny(204);
  if(!post&&path==='/beta/account'){
    const manage=id==='00'?'<form method="post" action="/beta/invite"><label>Tester slot<select name="slot">'+slots.filter(s=>valid(env,s)).map(s=>'<option>'+s+'</option>').join('')+'</select></label><button>Show individual code</button></form>':'';
    return page(id==='00'?'Beta owner':'Tester '+id,manage+'<p>Sign out before leaving this device. Saved local data stays in this browser.</p><form method="post" action="/beta/logout"><button>Sign out</button></form><a href="/">Return to map</a>');
  }
  if(post&&path==='/beta/invite'&&id==='00'){
    if(!/^\d{1,3}$/.test(request.headers.get('content-length')||''))return deny(400);
    const slot=new URLSearchParams(await request.text()).get('slot');
    if(!slots.includes(slot)||!valid(env,slot))return deny(400);
    return page('Tester '+slot,'<p>Share privately with one tester. Reopening this slot shows the same code.</p><code>'+slot+'-'+await mac(key,env,slot,'invite')+'</code><p><a href="/beta/account">Back to account</a></p>');
  }
  if(post)return deny(403);
  const res=await env.ASSETS.fetch(request);
  const h=new Headers(res.headers);
  h.set('cache-control','private, no-store');
  return new Response(res.body,{status:res.status,headers:h});
}
export default {async fetch(request,env){
  try{return await handle(request,env);}catch{return deny(503);}
}};
