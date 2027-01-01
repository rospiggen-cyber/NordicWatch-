import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createIdentity,MFA_CLAIM} from '../cloudflare/public-beta/identity.mjs';
import {createGateway} from '../cloudflare/public-beta/gateway.mjs';
import {TRIAL_MS} from '../cloudflare/public-beta/access.mjs';
const issuer='https://tenant.example.test/',origin='https://beta.example.test',client='synthetic-client';
const publicSQL=readFileSync(new URL('../cloudflare/public-beta/migrations/0001_access.sql',import.meta.url),'utf8');
const identitySQL=readFileSync(new URL('../cloudflare/public-beta/identity-migrations/0001_identity.sql',import.meta.url),'utf8');
function sqliteDB(sql){const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON;');sqlite.exec(sql);return {sqlite,db:{withSession(mode){assert.equal(mode,'first-primary');return {prepare(sql){return {bind(...values){return {async first(){return sqlite.prepare(sql).get(...values)??null},async run(){return {meta:{changes:Number(sqlite.prepare(sql).run(...values).changes)}}}}},async first(){return sqlite.prepare(sql).get()??null}}}}}}}}
const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const wrongKey=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk={...await crypto.subtle.exportKey('jwk',keys.publicKey),kid:'synthetic-key',alg:'RS256',use:'sig'};
const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
async function sign(claims,badSignature=false){const text=encode({alg:'RS256',kid:jwk.kid,typ:'JWT'})+'.'+encode(claims);const signed=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',badSignature?wrongKey.privateKey:keys.privateKey,Buffer.from(text));return text+'.'+Buffer.from(signed).toString('base64url')}
const cookies=r=>r.headers.getSetCookie().map(x=>x.split(';')[0]).filter(x=>!x.endsWith('='));
function fixture(){
  const id=sqliteDB(identitySQL),beta=sqliteDB(publicSQL),start=Date.now();let now=start,authParams,claimsOverrides={},badSignature=false,tokenCalls=0,appCalls=0,sequence=0;
  beta.sqlite.prepare(`INSERT INTO accounts(id,issuer,subject,email,role,verified_at,created_at) VALUES('owner',?,'owner','owner@example.test','OWNER_ADMIN',?,?)`).run(issuer,start,start);
  beta.sqlite.prepare("UPDATE beta_settings SET signup_open=1,version=1,actor_id='owner',reason='synthetic open',updated_at=? WHERE singleton=1").run(start);
  const envId={IDENTITY_ADAPTER_ENABLED:'1',PUBLIC_ORIGIN:origin,BETA_PRIVATE_ORIGIN_KEY:'A'.repeat(43),OIDC_ISSUER:issuer,OIDC_CLIENT_ID:client,OIDC_CLIENT_SECRET:'fixture-secret-not-a-real-credential',IDENTITY_DB:id.db};
  const adapter=createIdentity({clock:()=>now,http:async (url,options)=>{
    const parsed=new URL(url);assert.equal(parsed.origin,new URL(issuer).origin);
    if(parsed.pathname==='/.well-known/jwks.json')return Response.json({keys:[jwk]});
    assert.equal(parsed.pathname,'/oauth/token');tokenCalls++;
    const body=new URLSearchParams(options.body),digest=await crypto.subtle.digest('SHA-256',Buffer.from(body.get('code_verifier')));
    assert.equal(Buffer.from(digest).toString('base64url'),authParams.get('code_challenge'));assert.equal(body.get('redirect_uri'),origin+'/auth/callback');assert.equal(body.get('client_secret'),envId.OIDC_CLIENT_SECRET);assert.equal(body.get('code'),'synthetic-code');
    const t=Math.floor(Date.now()/1000),claims={iss:issuer,sub:'alice',aud:client,iat:t,exp:t+1800,auth_time:t,nonce:authParams.get('nonce'),email:'alice@example.test',email_verified:true,[MFA_CLAIM]:false,...claimsOverrides};
    return Response.json({access_token:'synthetic-token',token_type:'Bearer',expires_in:1800,id_token:await sign(claims,badSignature)});
  }});
  const env={PUBLIC_ORIGIN:origin,BETA_PRIVATE_ORIGIN_KEY:'A'.repeat(43),BETA_GATEWAY_ENABLED:'1',IDENTITY_ROUTES_ENABLED:'1',IDENTITY_ISSUER:issuer,BETA_DB:beta.db,IDENTITY:{fetch:r=>adapter.fetch(r,envId)},APP_SHELL_ENABLED:'1',APPROVED_APP_ASSETS:'/app/assets/app-main.js',PRIVATE_APP:{async fetch(req){appCalls++;assert.equal(req.headers.get('cookie'),null);const path=new URL(req.url).pathname;return new Response(path==='/app/'?'<html>synthetic gated app</html>':'export const fixture=true',{headers:{'content-type':path==='/app/'?'text/html':'application/javascript','cache-control':'public'}})}}};
  const gateway=createGateway({clock:()=>now,newID:()=>`acct-${++sequence}`});
  const request=(path,cookie,method='GET',originValue=origin)=>gateway.fetch(new Request(origin+path,{method,headers:{...(cookie?{cookie}:{}),...(method==='POST'?{origin:originValue}:{})}}),env);
  async function begin(path='/auth/register',previousFlow){const r=await request(path,previousFlow);assert.equal(r.status,303);authParams=new URL(r.headers.get('location')).searchParams;assert.equal(authParams.get('code_challenge_method'),'S256');assert.equal(authParams.get('redirect_uri'),origin+'/auth/callback');assert.equal(authParams.get('scope'),'openid email profile');const flow=cookies(r)[0];assert.match(r.headers.get('set-cookie'),/Secure; HttpOnly; SameSite=Lax/);assert.match(flow,/^__Host-nw_flow=/);return {flow,state:authParams.get('state')}}
  async function callback(flow,state){return request('/auth/callback?'+new URLSearchParams({code:'synthetic-code',state}),flow)}
  async function login(overrides={}){claimsOverrides=overrides;const {flow,state}=await begin('/auth/login');const r=await callback(flow,state);assert.equal(r.status,303);assert.equal(r.headers.get('location'),origin+'/beta/welcome');const session=cookies(r).find(x=>x.startsWith('__Host-nw_session='));assert.ok(session);return {session,flow,state}}
  return {id,beta,env,envId,request,begin,callback,login,setNow:x=>now=x,start,setClaims:x=>claimsOverrides=x,setBadSignature:()=>badSignature=true,get tokenCalls(){return tokenCalls},get appCalls(){return appCalls}};
}
test('real OIDC library verifies signed code exchange and gateway activates exact 14-day trial on callback',async()=>{const f=fixture();const {session}=await f.login();const account=await f.request('/beta/welcome',session);assert.equal(account.status,200);assert.match(await account.text(),/Trial active/);const status=await (await f.request('/beta/account',session)).json();assert.equal(status.trialEnd-status.trialStart,TRIAL_MS);assert.equal(f.beta.sqlite.prepare('select count(*) n from entitlements').get().n,1);const dbrow=f.id.sqlite.prepare('select session_hash from identity_sessions').get();assert.match(dbrow.session_hash,/^[0-9a-f]{64}$/);assert.notEqual(dbrow.session_hash,session.split('=')[1]);assert.equal(f.id.sqlite.prepare('select count(*) n from auth_flows').get().n,0)});
test('callback state mismatch and replay fail, one authorization code exchange only',async()=>{const f=fixture();const {flow,state}=await f.begin();let r=await f.callback(flow,'x'.repeat(43));assert.equal(r.headers.get('location'),origin+'/auth/status');assert.equal(f.tokenCalls,0);r=await f.callback(flow,state);assert.equal(r.headers.get('location'),origin+'/beta/welcome');r=await f.callback(flow,state);assert.equal(r.headers.get('location'),origin+'/auth/status');assert.equal(f.tokenCalls,1)});
test('browser-bound callback and flow expiry reject token exchange',async()=>{const f=fixture();const {flow,state}=await f.begin();assert.equal((await f.callback(null,state)).headers.get('location'),origin+'/auth/status');f.setNow(f.start+600000);assert.equal((await f.callback(flow,state)).headers.get('location'),origin+'/auth/status');assert.equal(f.tokenCalls,0)});
for(const [name,claims,badSignature] of [['incorrect nonce',{nonce:'wrong'}],['incorrect audience',{aud:'other'}],['incorrect issuer',{iss:'https://other.example.test/'}],['unverified email',{email_verified:false}],['invalid signature',{},true],['expired token',{exp:Math.floor(Date.now()/1000)-1000}]])test(`OIDC rejects ${name} without creating account or session`,async()=>{const f=fixture();f.setClaims(claims);if(badSignature)f.setBadSignature();const {flow,state}=await f.begin();const r=await f.callback(flow,state);assert.equal(r.headers.get('location'),origin+'/auth/status');assert.equal(f.id.sqlite.prepare('select count(*) n from identity_sessions').get().n,0);assert.equal(f.beta.sqlite.prepare('select count(*) n from entitlements').get().n,0)});
test('signed MFA claim does not grant beta owner role; actual owner needs signed MFA',async()=>{const f=fixture();let {session}=await f.login({[MFA_CLAIM]:true});assert.equal((await f.request('/beta/admin/settings',session)).status,403);({session}=await f.login({sub:'owner',email:'owner@example.test',[MFA_CLAIM]:false}));assert.equal((await f.request('/beta/admin/settings',session)).status,403);({session}=await f.login({sub:'owner',email:'owner@example.test',[MFA_CLAIM]:true}));assert.equal((await f.request('/beta/admin/settings',session)).status,200)});
test('logout revokes server-side session and expired session denied',async()=>{const f=fixture();let {session}=await f.login();let r=await f.request('/auth/logout',session,'POST','https://evil.example.test');assert.equal(r.status,403);assert.equal((await f.request('/beta/account',session)).status,200);const pending=await f.begin('/auth/login');r=await f.request('/auth/logout',session+'; '+pending.flow,'POST');assert.equal(r.status,200);assert.equal(r.headers.get('location'),null);assert.match(r.headers.get('content-type'),/text\/html/);assert.match(r.headers.get('content-security-policy'),/form-action 'self'/);assert.match(r.headers.get('cache-control'),/no-store/);assert.equal(r.headers.get('referrer-policy'),'no-referrer');const body=await r.text();assert.match(body,/Complete sign out/);const target=new URL(body.match(/href="([^"]+\/v2\/logout\?[^"]+)"/)[1].replaceAll('&amp;','&'));assert.equal(target.origin,new URL(issuer).origin);assert.equal(target.pathname,'/v2/logout');assert.equal(target.searchParams.get('returnTo'),origin+'/');assert.equal(target.searchParams.get('client_id'),client);assert.equal(r.headers.getSetCookie().length,2);for(const name of ['__Host-nw_session','__Host-nw_flow'])assert.ok(r.headers.getSetCookie().some(c=>c.startsWith(name+'=;')&&c.includes('Max-Age=0')));assert.equal(f.id.sqlite.prepare('select count(*) n from auth_flows').get().n,0);assert.equal(f.id.sqlite.prepare('select count(*) n from identity_sessions').get().n,0);assert.equal((await f.request('/beta/account',session)).status,401);({session}=await f.login());f.setNow(f.start+1800001);assert.equal((await f.request('/beta/account',session)).status,401)});
test('registration closed during callback grants no trial; login available and welcome describes unavailable',async()=>{const f=fixture();const {flow,state}=await f.begin();f.beta.sqlite.prepare("UPDATE beta_settings SET signup_open=0,version=2,actor_id='owner',reason='pause',updated_at=? WHERE singleton=1").run(f.start);assert.equal((await f.request('/auth/register')).status,403);const r=await f.callback(flow,state);assert.equal(r.headers.get('location'),origin+'/beta/welcome');const session=cookies(r).find(x=>x.startsWith('__Host-nw_session='));assert.match(await (await f.request('/beta/welcome',session)).text(),/Registration unavailable/);assert.equal(f.beta.sqlite.prepare('select count(*) n from entitlements').get().n,0)});
test('landing and gated app shell: no-data public UI, exact asset routes, no-store, expiration denied',async()=>{const f=fixture();let r=await f.request('/');assert.match(await r.text(),/Start free trial/);assert.equal((await f.request('/app/')).status,401);const {session}=await f.login();r=await f.request('/app/',session);assert.equal(r.status,200);assert.match(r.headers.get('content-security-policy'),/worker-src 'none'/);assert.match(r.headers.get('cache-control'),/no-store/);assert.equal((await f.request('/app/assets/app-main.js',session)).status,200);assert.equal((await f.request('/app/assets/secret.js',session)).status,404);assert.equal((await f.request('/app/assets/data.json',session)).status,404);assert.equal((await f.request('/app/?x=1',session)).status,403);f.env.APP_SHELL_ENABLED='0';assert.equal((await f.request('/app/',session)).status,403);assert.equal(f.appCalls,2)});
test('new login rotates previous application session when browser presents old session and new flow cookies',async()=>{const f=fixture();const {session:old}=await f.login();const {flow,state}=await f.begin('/auth/login');const r=await f.callback(flow+'; '+old,state);assert.equal(r.headers.get('location'),origin+'/beta/welcome');const fresh=cookies(r).find(x=>x.startsWith('__Host-nw_session='));assert.notEqual(fresh,old);assert.equal((await f.request('/beta/account',old)).status,401);assert.equal((await f.request('/beta/account',fresh)).status,200);assert.equal(f.beta.sqlite.prepare('select count(*) n from entitlements').get().n,1)});
test('Auth0 example actions only challenge configured owner and only emit recent provider MFA evidence',async()=>{const {default:challenge}=await import('../cloudflare/public-beta/auth0-owner-challenge.example.cjs');const {default:claim}=await import('../cloudflare/public-beta/auth0-mfa-action.example.cjs');let count=0,denied=0,value;const api={authentication:{challengeWith(x){assert.equal(x.type,'otp');count++}},access:{deny(){denied++}},idToken:{setCustomClaim(name,v){assert.equal(name,MFA_CLAIM);value=v}}};const event={secrets:{NW_OWNER_SUBJECT:'fixture-owner',NW_CLIENT_ID:'fixture-client'},client:{client_id:'fixture-client'},user:{user_id:'fixture-user'}};await challenge.onExecutePostLogin(event,api);assert.equal(count,0);event.user.user_id='fixture-owner';await challenge.onExecutePostLogin(event,api);assert.equal(count,1);await challenge.onExecutePostLogin({...event,secrets:{}},api);assert.equal(denied,1);await claim.onExecutePostLogin({authentication:{methods:[{name:'mfa',timestamp:new Date(Date.now()-900000).toISOString()}]}},api);assert.equal(value,false);await claim.onExecutePostLogin({authentication:{methods:[{name:'mfa',timestamp:new Date().toISOString()}]}},api);assert.equal(value,true)});


test('logout rejects unexpected provider destination or return URL without rendering a link',async()=>{const f=fixture();for(const location of ['https://evil.example.test/v2/logout?client_id=x&returnTo='+encodeURIComponent(origin+'/'),issuer+'authorize?client_id=x&returnTo='+encodeURIComponent(origin+'/'),issuer+'v2/logout?client_id=x&returnTo='+encodeURIComponent('https://evil.example.test/'),issuer+'v2/logout?client_id=x&returnTo='+encodeURIComponent(origin+'/')+'&returnTo='+encodeURIComponent(origin+'/')]){f.env.IDENTITY={fetch:async()=>new Response(null,{status:303,headers:{location}})};const r=await f.request('/auth/logout',null,'POST');assert.equal(r.status,503);assert.equal(r.headers.get('location'),null);assert.equal((await r.json()).error,'identity_unavailable')}});

test('RQ-04C exact Owner subject requires signed literal boolean MFA; metadata and enrollment cannot authorize',async()=>{
  const f=fixture();try{
    f.env.BETA_ADMIN_ENABLED='1';
    const paths=['/beta/account','/admin','/beta/admin/settings','/app/','/app/assets/app-main.js','/api/events'];
    for(const value of [undefined,false,null,'true',1,{}]){
      const {session}=await f.login({sub:'owner',email:'owner@example.test',[MFA_CLAIM]:value,amr:['mfa'],app_metadata:{role:'owner',mfa:true},user_metadata:{mfa:true},enrolledFactors:[{type:'otp'}]});
      for(const path of paths){
        const r=await f.request(path,session);assert.equal(r.status,403,path);assert.deepEqual(await r.json(),{error:'mfa_required'},path);
        assert.match(r.headers.get('cache-control'),/no-store/);
      }
    }
    assert.equal(f.appCalls,0);
    const {session}=await f.login({sub:'alice',email:'alice@example.test',[MFA_CLAIM]:true,role:'OWNER_ADMIN'});
    assert.equal((await (await f.request('/beta/account',session)).json()).role,'BETA_USER');
    for(const path of ['/admin','/beta/admin/settings']){const r=await f.request(path,session);assert.equal(r.status,403);assert.deepEqual(await r.json(),{error:'forbidden'})}
  }finally{f.id.sqlite.close();f.beta.sqlite.close()}
});

test('RQ-04D provider denial or forged signed Owner assertion cannot establish an application session',async()=>{
  const f=fixture();try{
    let {flow,state}=await f.begin('/auth/login');
    let r=await f.request('/auth/callback?'+new URLSearchParams({error:'access_denied',state}),flow);
    assert.equal(r.headers.get('location'),origin+'/auth/status');assert.equal(f.tokenCalls,0);
    assert.equal(f.id.sqlite.prepare('select count(*) n from identity_sessions').get().n,0);
    f.setClaims({sub:'owner',email:'owner@example.test',[MFA_CLAIM]:true});
    f.setBadSignature();
    ({flow,state}=await f.begin('/auth/login'));r=await f.callback(flow,state);
    assert.equal(r.headers.get('location'),origin+'/auth/status');assert.equal(f.tokenCalls,1);
    assert.equal(f.id.sqlite.prepare('select count(*) n from identity_sessions').get().n,0);
    assert.equal((await f.request('/beta/admin/settings',null)).status,401);
  }finally{f.id.sqlite.close();f.beta.sqlite.close()}
});

test('RQ-04E authentic signed MFA Owner session grants scoped admin, respects flags and expires/logs out',async()=>{
  const f=fixture();try{
    f.env.BETA_ADMIN_ENABLED='1';
    const {session}=await f.login({sub:'owner',email:'owner@example.test',[MFA_CLAIM]:true});
    const account=await f.request('/beta/account',session);
    assert.equal(account.status,200);const status=await account.json();assert.equal(status.role,'OWNER_ADMIN');assert.equal(status.access,'owner');
    assert.equal((await f.request('/admin',session)).status,200);
    assert.equal((await f.request('/beta/admin/settings',session)).status,200);
    f.env.BETA_ADMIN_ENABLED='0';const disabled=await f.request('/admin',session);assert.equal(disabled.status,403);assert.deepEqual(await disabled.json(),{error:'feature_unavailable'});
    // The settings endpoint is independently role/MFA guarded, not controlled by the dashboard flag.
    assert.equal((await f.request('/beta/admin/settings',session)).status,200);
    assert.equal((await f.request('/auth/logout',session,'POST')).status,200);
    assert.equal((await f.request('/beta/admin/settings',session)).status,401);
    const fresh=await f.login({sub:'owner',email:'owner@example.test',[MFA_CLAIM]:true});
    const expiry=f.id.sqlite.prepare('select expires_at from identity_sessions').get().expires_at;
    f.setNow(expiry-1);assert.equal((await f.request('/beta/admin/settings',fresh.session)).status,200);
    f.setNow(expiry);assert.equal((await f.request('/beta/admin/settings',fresh.session)).status,401);
    assert.equal(f.beta.sqlite.prepare('select count(*) n from entitlements').get().n,0);
  }finally{f.id.sqlite.close();f.beta.sqlite.close()}
});

const rq05Protected=['/beta/account','/admin','/beta/admin/settings','/app/','/app/assets/app-main.js','/api/events','/api/air','/api/tiles/3/2/3.png'];
async function rq05Denied(f,cookie){
  const calls=f.appCalls;
  for(const path of rq05Protected){const r=await f.request(path,cookie);assert.equal(r.status,401,path);assert.deepEqual(await r.json(),{error:'sign_in_required'},path);assert.match(r.headers.get('cache-control'),/no-store/)}
  assert.equal(f.appCalls,calls);
}

test('RQ-05A session cookie constraints, hashed storage and token-bounded exact expiration',async()=>{
  const f=fixture();try{
    const exp=Math.floor(Date.now()/1000)+60;
    f.setClaims({exp});const {flow,state}=await f.begin('/auth/login');
    const r=await f.callback(flow,state);assert.equal(r.headers.get('location'),origin+'/beta/welcome');
    const raw=r.headers.getSetCookie().find(c=>c.startsWith('__Host-nw_session='));assert.ok(raw);
    for(const attr of ['Path=/','Secure','HttpOnly','SameSite=Lax'])assert.ok(raw.split('; ').includes(attr),attr);
    assert.doesNotMatch(raw,/;\s*Domain=/i);
    const session=raw.split(';')[0],token=session.split('=')[1];
    const hash=Buffer.from(await crypto.subtle.digest('SHA-256',Buffer.from(token))).toString('hex');
    const row=f.id.sqlite.prepare('select * from identity_sessions').get();assert.equal(row.session_hash,hash);assert.notEqual(row.session_hash,token);
    assert.equal(row.expires_at,exp*1000);assert.ok(row.expires_at<=f.start+1800000);
    assert.ok(!JSON.stringify(row).includes('synthetic-token'));
    for(const bad of ['__Host-nw_session=short',session+'; '+session,'__Host-nw_session='+'x'.repeat(43)])await rq05Denied(f,bad);
    f.setNow(row.expires_at-1);assert.equal((await f.request('/beta/account',session)).status,200);
    f.setNow(row.expires_at);await rq05Denied(f,session);
  }finally{f.id.sqlite.close();f.beta.sqlite.close()}
});

test('RQ-05B account switch rotates prior Owner cookie and prevents privilege carryover',async()=>{
  const f=fixture();try{
    f.env.BETA_ADMIN_ENABLED='1';
    const {session:owner}=await f.login({sub:'owner',email:'owner@example.test',[MFA_CLAIM]:true});
    assert.equal((await f.request('/beta/admin/settings',owner)).status,200);
    f.setClaims({sub:'alice',email:'alice@example.test',[MFA_CLAIM]:false});
    const {flow,state}=await f.begin('/auth/login');const r=await f.callback(flow+'; '+owner,state);
    assert.equal(r.headers.get('location'),origin+'/beta/welcome');const beta=cookies(r).find(x=>x.startsWith('__Host-nw_session='));assert.ok(beta);assert.notEqual(beta,owner);
    await rq05Denied(f,owner);
    const account=await (await f.request('/beta/account',beta)).json();assert.equal(account.role,'BETA_USER');assert.equal(account.access,'active');
    for(const path of ['/admin','/beta/admin/settings']){const denied=await f.request(path,beta);assert.equal(denied.status,403);assert.deepEqual(await denied.json(),{error:'forbidden'})}
    const rows=f.id.sqlite.prepare('select subject,mfa from identity_sessions').all();assert.equal(rows.length,1);assert.equal(rows[0].subject,'alice');assert.equal(rows[0].mfa,0);
  }finally{f.id.sqlite.close();f.beta.sqlite.close()}
});

test('RQ-05C logout rejects GET/foreign origin, revokes local session and pending flow before provider navigation',async()=>{
  const f=fixture();try{
    const {session}=await f.login({sub:'owner',email:'owner@example.test',[MFA_CLAIM]:true});
    const {flow,state}=await f.begin('/auth/login');const both=session+'; '+flow;
    assert.equal((await f.request('/auth/logout',both)).status,405);
    assert.equal((await f.request('/auth/logout',both,'POST','https://foreign.example.test')).status,403);
    assert.equal((await f.request('/beta/admin/settings',session)).status,200);
    assert.equal(f.id.sqlite.prepare('select count(*) n from auth_flows').get().n,1);
    const r=await f.request('/auth/logout',both,'POST');assert.equal(r.status,200);assert.equal(r.headers.get('location'),null);assert.match(await r.text(),/Complete sign out/);
    assert.equal(f.id.sqlite.prepare('select count(*) n from identity_sessions').get().n,0);assert.equal(f.id.sqlite.prepare('select count(*) n from auth_flows').get().n,0);
    for(const name of ['__Host-nw_session','__Host-nw_flow']){
      const clear=r.headers.getSetCookie().find(c=>c.startsWith(name+'=;'));assert.ok(clear);for(const attr of ['Path=/','Max-Age=0','Secure','HttpOnly','SameSite=Lax'])assert.ok(clear.split('; ').includes(attr));
    }
    await rq05Denied(f,session);const calls=f.tokenCalls;
    const replay=await f.callback(flow,state);assert.equal(replay.headers.get('location'),origin+'/auth/status');assert.equal(f.tokenCalls,calls);
    assert.equal((await f.request('/auth/logout',both,'POST')).status,200);await rq05Denied(f,session);
  }finally{f.id.sqlite.close();f.beta.sqlite.close()}
});

test('RQ-05D superseded, foreign-browser and replayed login flow cannot establish a second session',async()=>{
  const f=fixture();try{
    const old=await f.begin('/auth/login');
    const {flow:freshFlow,state:freshState}=await f.begin('/auth/login',old.flow);assert.notEqual(freshFlow,old.flow);
    for(const [flow,state] of [[old.flow,old.state],[old.flow,freshState],[freshFlow,old.state],[null,freshState]]){
      const r=await f.callback(flow,state);assert.equal(r.headers.get('location'),origin+'/auth/status');assert.equal(f.tokenCalls,0);
    }
    assert.equal(f.id.sqlite.prepare('select count(*) n from auth_flows').get().n,1);
    const r=await f.callback(freshFlow,freshState);assert.equal(r.headers.get('location'),origin+'/beta/welcome');assert.equal(f.tokenCalls,1);
    const replay=await f.callback(freshFlow,freshState);assert.equal(replay.headers.get('location'),origin+'/auth/status');assert.equal(f.tokenCalls,1);
    assert.equal(f.id.sqlite.prepare('select count(*) n from identity_sessions').get().n,1);assert.equal(f.id.sqlite.prepare('select count(*) n from auth_flows').get().n,0);
  }finally{f.id.sqlite.close();f.beta.sqlite.close()}
});

test('RQ-05E logout scope is current local session; separate session is not silently claimed revoked',async()=>{
  const f=fixture();try{
    const {session:a}=await f.login({sub:'owner',email:'owner@example.test',[MFA_CLAIM]:true});
    const {session:b}=await f.login({sub:'owner',email:'owner@example.test',[MFA_CLAIM]:true});assert.notEqual(a,b);
    const pending=await f.begin('/auth/login');const deny=await f.request('/auth/callback?'+new URLSearchParams({error:'access_denied',state:pending.state}),pending.flow+'; '+a);
    assert.equal(deny.headers.get('location'),origin+'/auth/status');assert.equal(f.id.sqlite.prepare('select count(*) n from identity_sessions').get().n,2);
    // Current implementation preserves already-valid sessions on failed new authentication; no new session issued.
    assert.equal((await f.request('/beta/admin/settings',a)).status,200);
    assert.equal((await f.request('/auth/logout',a,'POST')).status,200);await rq05Denied(f,a);
    assert.equal((await f.request('/beta/admin/settings',b)).status,200);
    assert.equal(f.id.sqlite.prepare('select count(*) n from identity_sessions').get().n,1);
    assert.equal((await f.request('/auth/logout',b,'POST')).status,200);await rq05Denied(f,b);
  }finally{f.id.sqlite.close();f.beta.sqlite.close()}
});
