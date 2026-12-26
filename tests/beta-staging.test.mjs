import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import fake from './helpers/beta-directory.cjs';
import beta,{TesterDirectory} from '../cloudflare/beta-staging.mjs';

const origin='https://nordicwatch-staging-51.rospiggen.workers.dev';
const secret=()=>randomBytes(32).toString('hex');
function setup(){
  const env={TESTERS:fake(TesterDirectory),BETA_OWNER:secret(),LOGIN_LIMIT:{limit:async()=>({success:true})},
    ASSETS:{fetch:async r=>new Response(new URL(r.url).pathname)}};
  const get=(path,cookie='')=>beta.fetch(new Request(origin+path,{headers:{cookie}}),env);
  const post=(path,params,cookie='',source=origin)=>{
    const body=new URLSearchParams(params).toString();
    return beta.fetch(new Request(origin+path,{method:'POST',body,headers:{cookie,origin:source,
      'content-type':'application/x-www-form-urlencoded','content-length':String(body.length)}}),env);
  };
  const login=async code=>{
    const r=await post('/beta/login',{code});
    assert.equal(r.status,303);
    const header=r.headers.get('set-cookie');
    assert.match(header,/Secure; HttpOnly; SameSite=Strict; Max-Age=28800/);
    return header.split(';')[0];
  };
  return {env,get,post,login};
}

test('closed beta gates static routes before assets even with no owner configured',async()=>{
  const {env,get}=setup();
  for(const key of [env.BETA_OWNER,undefined,'bad']){
    env.BETA_OWNER=key;
    for(const path of ['/index.html','/version.json','/strategic-review','/staging-command.js','/data/staging-bulletins.json','/beta/account']){
      const r=await get(path);
      assert.equal(r.status,401);
      assert.equal(await r.text(),'');
    }
    assert.equal(await (await get('/sw.js')).text(),'/sw.js');
    assert.equal((await get('/')).status,key?.length===64?303:503);
  }
  assert.equal((await get('/beta/setup')).status,200);
  assert.equal((await beta.fetch(new Request('https://example.invalid/'),env)).status,403);
});
test('owner can retrieve ten separate codes, revoked slots lose access and rotation ends all sessions',async()=>{
  const {env,get,post,login}=setup();
  assert.equal((await get('/beta/login')).headers.get('referrer-policy'),'same-origin');
  const owner=await login(env.BETA_OWNER);
  assert.equal((await get('/beta/session',owner)).headers.get('X-NW-Manage-Testers'),'1');
  assert.match(await (await get('/beta/account',owner)).text(),/id="testers">Tester management/);
  assert.equal((await post('/beta/invite',{slot:'11'},owner)).status,400);
  const codes=new Set(),sessions=[];
  for(let i=1;i<=10;i++){
    const slot=String(i).padStart(2,'0');
    const page=await post('/beta/invite',{slot},owner);
    const code=(await page.text()).match(/<code>([^<]+)<\/code>/)[1];
    codes.add(code);
    const cookie=await login(code);
    sessions.push(cookie);
    assert.equal((await get('/beta/session',cookie)).headers.has('X-NW-Manage-Testers'),false);
    assert.doesNotMatch(await (await get('/beta/account',cookie)).text(),/id="testers"/);
    const asset=await get('/index.html',cookie);
    assert.equal(await asset.text(),'/index.html');
    assert.match(asset.headers.get('cache-control'),/no-store/);
    assert.equal((await post('/beta/invite',{slot},cookie)).status,403);
  }
  assert.equal(codes.size,10);
  env.BETA_SLOT_01='off';
  assert.equal((await get('/beta/session',sessions[0])).status,401);
  assert.equal((await get('/beta/session',sessions[1])).status,204);
  env.BETA_SLOT_01='replacement';
  assert.equal((await post('/beta/login',{code:[...codes][0]})).status,401);
  env.BETA_OWNER=secret();
  assert.equal((await get('/beta/account',owner)).status,401);
  assert.equal((await get('/beta/session',sessions[1])).status,401);
});
test('closed beta rejects invalid, expired and cross-origin requests and limits submissions',async t=>{
  const {env,get,post,login}=setup();
  assert.equal((await post('/beta/login',{code:secret()})).status,401);
  assert.equal((await post('/beta/login',{code:env.BETA_OWNER},'','https://example.invalid')).status,403);
  const cookie=await login(env.BETA_OWNER);
  assert.equal((await get('/beta/session',cookie+'a')).status,401);
  assert.match((await post('/beta/logout',{},cookie)).headers.get('set-cookie'),/Max-Age=0/);
  const later=Date.now()+28801000;
  t.mock.method(Date,'now',()=>later);
  assert.equal((await get('/beta/session',cookie)).status,401);
  env.LOGIN_LIMIT.limit=async()=>({success:false});
  assert.equal((await post('/beta/login',{code:env.BETA_OWNER})).status,429);
});
test('staging deploy routes all static files through the beta Worker',()=>{
 const workflow=readFileSync('.github/workflows/staging-ui.yml','utf8');
 const cfg=JSON.parse(workflow.split("<<'CONFIG'")[1].split('CONFIG')[0]);
 assert.equal(cfg.vars.NEWS_TEST_PUSH_ENABLED,'0');
 assert.equal(cfg.vars.NEWS_TEST_PUSH_KILL_SWITCH,'1');
 assert.match(workflow,/pull_request:\s*\n\s*branches: \[feature\/adsb-staging-map-panel-20261211\]/);
 for(const name of ['Publish isolated static assets','Verify published revision']){
   assert.ok(workflow.includes('name: '+name+"\n        if: github.event_name == 'push' && github.ref == 'refs/heads/feature/adsb-staging-map-panel-20261211'"));
 }
 assert.match(workflow,/startsWith\('BETA_'\).*secret_text/);
 assert.match(workflow,/wrangler deploy .*--keep-vars >\/dev\/null 2>&1/);
 assert.match(workflow,/LOGIN_READY/);
 assert.equal(cfg.assets.run_worker_first,true);
 assert.equal(cfg.assets.binding,'ASSETS');
 assert.equal(cfg.preview_urls,false);
 assert.equal(cfg.name,'nordicwatch-staging-51');
 assert.equal(cfg.main,'beta-staging.mjs');
});

test('owner manages private invitations with immediate revocation, stale form and duplicate protection',async()=>{
  const {env,get,post,login}=setup(),owner=await login(env.BETA_OWNER);
  const manage=(action,revision,fields={},cookie=owner)=>post('/beta/manage',{action,slot:'01',revision,...fields},cookie);
  const code=async r=>(await r.text()).match(/<code>([^<]+)<\/code>/)[1];
  const old=await login(await code(await post('/beta/invite',{slot:'01'},owner)));
  const email='demo+test@example.invalid';
  assert.equal((await manage('assign',0,{email},old)).status,403);
  assert.equal((await manage('assign',0,{email:email+'\r\ncc:a@example.invalid'})).status,400);
  const draft=await manage('assign',0,{email,name:'<img>'});
  assert.equal(draft.status,200);
  const html=await draft.clone().text();
  assert.ok(html.includes('mailto:'+email)&&!html.includes('<img>')&&!html.includes(env.BETA_OWNER));
  assert.equal((await get('/beta/session',old)).status,401);
  assert.equal((await manage('disable',0)).status,409);
  assert.equal((await manage('assign',0,{email,slot:'02'})).status,422);
  const first=await code(draft);
  assert.ok(first===await code(await manage('draft',1)));
  const session=await login(first);
  assert.ok(!(await (await get('/beta/account',session)).text()).includes(email));
  const ownerPage=await (await get('/beta/account',owner)).text();
  assert.ok(ownerPage.includes(email)&&ownerPage.includes(' UTC')&&!ownerPage.includes(first));
  assert.equal((await manage('disable',1)).status,303);
  assert.equal((await get('/index.html',session)).status,401);
  assert.equal((await manage('draft',2)).status,409);
  const second=await code(await manage('enable',2));
  assert.equal((await post('/beta/login',{code:first})).status,401);
  const active=await login(second);
  const third=await code(await manage('rotate',3));
  assert.equal((await get('/beta/session',active)).status,401);
  const replacement=await login(third);
  assert.equal((await manage('remove',4)).status,303);
  assert.ok(!(await (await get('/beta/account',owner)).text()).includes(email));
  assert.equal((await get('/beta/session',replacement)).status,401);
  assert.equal((await manage('assign',5,{email})).status,200);
  assert.equal((await post('/beta/login',{code:third})).status,401);
  delete env.TESTERS;
  assert.equal((await get('/beta/session',replacement)).status,503);
  assert.equal((await get('/beta/session',owner)).status,204);
});

async function privateToken(response){
  const html=await response.text();
  const match=html.match(/\/beta\/link#([a-f0-9]{96})/);
  assert.ok(match,'Private draft is missing');
  return match[1];
}
test('self-service requires a verified address and a manual slot decision before access',async()=>{
  const {env,get,post,login}=setup(),owner=await login(env.BETA_OWNER);
  const review=params=>post('/beta/review',params,owner);
  const account=async()=>await (await get('/beta/account',owner)).text();
  const person={email:'closed@example.invalid',name:'<test>'};
  assert.equal((await post('/beta/apply',person,'','https://other.invalid')).status,403);
  assert.equal((await post('/beta/apply',{email:'bad'})).status,400);
  const first=await (await post('/beta/apply',person)).text();
  assert.ok(!first.includes(person.email)&&!first.includes('/beta/link#'));
  assert.equal(await (await post('/beta/apply',person)).text(),first);
  let html=await account();
  assert.ok(html.includes('&lt;test&gt;')&&!html.includes('<test>'));
  const ref=html.match(/name="ref" value="([a-f0-9]+)"/)[1];
  const approve={op:'approve',ref,choice:'01:0'};
  assert.equal((await review(approve)).status,409);
  assert.equal((await post('/beta/review',approve)).status,401);
  const verification=await privateToken(await review({op:'send',ref}));
  const consume=token=>post('/beta/consume',{token});
  assert.equal((await consume('x'+verification.slice(1))).status,409);
  const verified=await consume(verification);
  assert.equal(verified.status,200);
  assert.ok(!verified.headers.has('set-cookie'));
  assert.equal((await consume(verification)).status,409);
  assert.equal((await review({...approve,choice:'01:8'})).status,409);
  const token=await privateToken(await review(approve));
  assert.equal((await review(approve)).status,409);
  const signed=await consume(token);
  assert.equal(signed.status,303);
  const cookie=signed.headers.get('set-cookie').split(';')[0];
  assert.equal((await consume(token)).status,409);
  assert.equal((await get('/beta/session',cookie)).status,204);
  assert.equal((await post('/beta/review',approve,cookie)).status,403);
  assert.equal((await post('/beta/feedback',{message:'<script>test',category:'Bug'},cookie)).status,200);
  assert.ok((await account()).includes('&lt;script&gt;test'));
  await post('/beta/request',person);
  const second=await privateToken(await review({op:'send',choice:'01:1'}));
  assert.equal((await post('/beta/leave',{confirm:'leave'},cookie)).status,303);
  assert.equal((await consume(second)).status,409);
  assert.equal((await get('/beta/session',cookie)).status,401);
  html=await account();
  assert.ok(!html.includes(person.email)&&!html.includes('&lt;script&gt;test'));
});
test('delivery adapter, rejected and expired applications, and fallback on provider failure',async t=>{
  const {env,get,post,login}=setup(),owner=await login(env.BETA_OWNER);
  const messages=[];
  env.BETA_RESEND_KEY='synthetic';
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    assert.equal(url,'https://api.resend.com/emails');
    messages.push(JSON.parse(init.body));
    return new Response(null,{status:messages.length===1?200:503});
  });
  const person={email:'sample@example.invalid'};
  const ref=async()=> (await (await get('/beta/account',owner)).text()).match(/name="ref" value="([a-f0-9]+)"/)[1];
  await post('/beta/apply',person);
  await post('/beta/apply',person);
  assert.equal(messages.length,1);
  assert.deepEqual(messages[0].to,[person.email]);
  const token=messages[0].text.split('#')[1].slice(0,96);
  assert.equal((await post('/beta/consume',{token})).status,200);
  assert.equal((await post('/beta/review',{op:'reject',ref:await ref()},owner)).status,303);
  await post('/beta/apply',person);
  const expired=await privateToken(await post('/beta/review',{op:'send',ref:await ref()},owner));
  const later=Date.now()+25*3600000;
  t.mock.method(Date,'now',()=>later);
  assert.equal((await post('/beta/consume',{token:expired})).status,409);
});

test('Android download requires an active session and returns a private attachment',async()=>{
  const {env,get,login}=setup();
  const path='/beta/android/NordicWatch-5.5-Beta.apk';
  const owner=await login(env.BETA_OWNER);
  assert.equal((await get(path)).status,401);
  assert.equal((await get(path,owner)).status,503);
  const bytes=new Uint8Array([80,75,3,4]);
  const storage=env.TESTERS.get;
  env.TESTERS.get=id=>id==='android-staging-v1'?{fetch:async url=>{
    assert.equal(url,'https://internal/android');
    return new Response(bytes);
  }}:storage(id);
  const res=await get(path,owner);
  assert.equal(res.status,200);
  assert.equal(res.headers.get('content-type'),'application/vnd.android.package-archive');
  assert.equal(res.headers.get('content-disposition'),'attachment; filename="NordicWatch-5.5-Beta.apk"');
  assert.equal(res.headers.get('cache-control'),'private, no-store');
  assert.deepEqual(new Uint8Array(await res.arrayBuffer()),bytes);
});
