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
