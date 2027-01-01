import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {randomBytes} from 'node:crypto';
import beta,{TesterDirectory} from '../cloudflare/beta-staging.mjs';
import {NEWS_TEST_PATH,NEWS_TEST_SW,normalizePreferences,previewFixture,newsTestStorage,pushEndpoint,testVapid,deliverTest} from '../cloudflare/news-test-push.mjs';

const now=Date.parse('2026-12-26T09:00:00Z');
const prefs={optedIn:true,regions:['FIN'],categories:['MISSILE_INCIDENT'],minimumPriority:'HIGH'};
const endpoint='https://fcm.googleapis.com/fcm/send/Abcdefghijklmnop1234:abc';
function memory(){
  const rows=new Map();
  let queue=Promise.resolve();
  const storage={get:k=>rows.get(k),put:(k,v)=>rows.set(k,structuredClone(v)),
    transaction(fn){const next=queue.then(()=>fn(storage));queue=next.catch(()=>{});return next;}};
  return {storage,rows};
}
const internal=(storage,action,extra={},at=now)=>newsTestStorage(storage,
  new Request('https://internal/news-test',{method:'POST',body:JSON.stringify({action,...extra})}),at);
async function keys(){
  const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
  const jwk=await crypto.subtle.exportKey('jwk',pair.privateKey);
  return {pair,jwk,env:{NEWS_TEST_PUSH_ENABLED:'1',NEWS_TEST_PUSH_KILL_SWITCH:'0',NEWS_TEST_VAPID_JWK:JSON.stringify(jwk)}};
}
function setup(){
  const objects=new Map();
  const env={BETA_OWNER:randomBytes(32).toString('hex'),LOGIN_LIMIT:{limit:async()=>({success:true})},
    TESTERS:{idFromName:s=>s,get(id){
      if(!objects.has(id))objects.set(id,new TesterDirectory({storage:memory().storage}));
      return {fetch:(url,opts)=>objects.get(id).fetch(new Request(url,opts))};
    }},ASSETS:{fetch:async()=>new Response('asset')}};
  const origin='https://nordicwatch-staging-51.rospiggen.workers.dev';
  const call=(path,{cookie='',body,source=origin,form=false}={})=>{
    const data=body===undefined?undefined:form?new URLSearchParams(body).toString():JSON.stringify(body);
    return beta.fetch(new Request(origin+path,{method:data===undefined?'GET':'POST',body:data,headers:{cookie,origin:source,
      'content-type':form?'application/x-www-form-urlencoded':'application/json','content-length':String(data?.length||0)}}),env);
  };
  const login=async(code)=>{
    const res=await call('/beta/login',{body:{code},form:true});
    assert.equal(res.status,303);
    return res.headers.get('set-cookie').split(';')[0];
  };
  return {env,call,login,objects};
}

test('preferences validate closed set, and ignore untrusted fields',()=>{
  assert.deepEqual(normalizePreferences({...prefs,key:'production',endpoint}),prefs);
  for(const bad of [{...prefs,optedIn:'true'},{...prefs,regions:['UNKNOWN']},{...prefs,regions:['FIN','FIN']},
    {...prefs,categories:['OTHER']},{...prefs,minimumPriority:'LOW'},null])assert.equal(normalizePreferences(bad),null);
});
test('synthetic preview respects opt-in, region, category and priority; cannot dispatch',()=>{
  const d=previewFixture(prefs,now);
  assert.equal(d.eligible,true);assert.equal(d.testOnly,true);assert.equal(d.delivery,'NONE');
  assert.match(d.preview.title,/^TEST/);
  for(const [p,reason] of [[{...prefs,optedIn:false},'NO_STAGING_OPT_IN'],[{...prefs,regions:['SWE']},'PREFERENCES'],
    [{...prefs,categories:[]},'PREFERENCES'],[{...prefs,minimumPriority:'CRITICAL'},'PRIORITY_BELOW_MINIMUM']])
    assert.equal(previewFixture(p,now).reason,reason);
});
test('persistent preferences are off by default; synthetic preview never reserves transport',async()=>{
  const {storage,rows}=memory();
  assert.equal((await (await internal(storage,'status')).json()).prefs.optedIn,false);
  assert.equal((await internal(storage,'reserve-transport')).status,403);
  assert.equal((await internal(storage,'save',{prefs})).status,200);
  assert.equal((await (await internal(storage,'preview')).json()).decision.delivery,'NONE');
  assert.equal(rows.size,1);
  assert.equal((await internal(storage,'reserve-transport')).status,200);
  assert.equal((await internal(storage,'save',{prefs:{...prefs,optedIn:false}})).status,200);
  assert.equal((await internal(storage,'reserve-transport',{},now+60000)).status,403);
  assert.doesNotMatch(JSON.stringify([...rows]),/https:|endpoint|privateKey/);
});
test('atomic transport reservation limits concurrency, per-minute and daily attempts',async()=>{
  const {storage}=memory();
  await internal(storage,'save',{prefs});
  const statuses=(await Promise.all(Array.from({length:8},()=>internal(storage,'reserve-transport')))).map(r=>r.status);
  assert.equal(statuses.filter(x=>x===200).length,1);
  for(let i=1;i<5;i++)assert.equal((await internal(storage,'reserve-transport',{},now+60000*i)).status,200);
  assert.equal((await internal(storage,'reserve-transport',{},now+60000*5)).status,429);
  assert.equal((await internal(storage,'reserve-transport',{},now+86400000)).status,200);
});
test('quota diagnostics are read-only and use the exact same cooldown and UTC rollover as reservation',async()=>{
  const {storage,rows}=memory();
  await internal(storage,'save',{prefs});
  const status=async at=>(await (await internal(storage,'status',{},at)).json()).rate;
  const initial=await status(now);
  assert.deepEqual(initial,{remaining:5,limit:5,blocked:false,reason:null,availableAt:null,resetAt:'2026-12-27T00:00:00.000Z'});
  assert.equal(rows.size,1);
  const first=(await (await internal(storage,'reserve-transport')).json()).rate;
  assert.equal(first.remaining,4);assert.equal(first.reason,'MINUTE_COOLDOWN');
  assert.equal(first.availableAt,'2026-12-26T09:01:00.000Z');
  assert.deepEqual((await (await internal(storage,'reserve-transport',{},now+59000)).json()).rate,await status(now+59000));
  assert.equal((await status(now+60000)).blocked,false);
  for(let i=1;i<5;i++)await internal(storage,'reserve-transport',{},now+60000*i);
  const capped=await status(now+60000*5);
  assert.equal(capped.remaining,0);assert.equal(capped.reason,'DAILY_LIMIT');
  assert.equal(capped.availableAt,'2026-12-27T00:00:00.000Z');
  assert.equal((await status(Date.parse(capped.availableAt))).remaining,5);
  const at=Date.parse('2026-12-27T23:59:50Z');
  await internal(storage,'reserve-transport',{},at);
  const midnight=await status(at+10000);
  assert.equal(midnight.remaining,5);assert.equal(midnight.reason,'MINUTE_COOLDOWN');
  assert.equal(midnight.availableAt,'2026-12-28T00:00:50.000Z');
  assert.equal((await status(at+60000)).blocked,false);
});
test('only explicit HTTPS push service endpoints are allowed',()=>{
  for(const allowed of [endpoint,'https://updates.push.services.mozilla.com/wpush/v2/abcdefghijklmnop',
    'https://web.push.apple.com/abcdefghijklmnop'])assert.ok(pushEndpoint(allowed));
  for(const bad of ['http://fcm.googleapis.com/fcm/send/abcdefghijklmnop',endpoint+'?x=1',endpoint+'#x',
    'https://fcm.googleapis.com.evil.example/fcm/send/abcdefghijklmnop','https://fcm.googleapis.com:444/fcm/send/abcdefghijklmnop',
    'https://evil@fcm.googleapis.com/fcm/send/abcdefghijklmnop','https://fcm.googleapis.com/other/abcdefghijklmnop',
    'https://127.0.0.1/fcm/send/abcdefghijklmnop','https://fcm.googleapis.com/fcm/send/../abcdefghijklmnop',
    'https://fcm.googleapis.com/fcm/send/%2fabcdefghijklmnop',null])assert.equal(pushEndpoint(bad),null,bad);
});
test('VAPID fails closed unless enabled, kill switch off and valid separate key',async()=>{
  const {env,jwk}=await keys();
  assert.equal(await testVapid({}),null);
  assert.equal(await testVapid({...env,NEWS_TEST_PUSH_KILL_SWITCH:'1'}),null);
  assert.equal(await testVapid({...env,NEWS_TEST_VAPID_JWK:'invalid'}),null);
  const other=await keys();
  assert.equal(await testVapid({...env,NEWS_TEST_VAPID_JWK:JSON.stringify({...jwk,d:other.jwk.d})}),null);
  const valid=await testVapid(env);
  assert.equal(Buffer.from(valid.publicKey,'base64url').length,65);
});
test('transport sends empty payload with valid RFC 8292 JWT and never claims receipt',async()=>{
  const {env,pair}=await keys(),vapid=await testVapid(env);
  let calls=0;
  const result=await deliverTest(endpoint,vapid,async(url,options)=>{
    calls++;assert.equal(url,endpoint);assert.equal(options.method,'POST');assert.equal(options.redirect,'error');
    assert.equal(options.headers.TTL,'60');assert.equal(options.body,undefined);
    const [,jwt,pub]=options.headers.Authorization.match(/^vapid t=([^,]+), k=(.+)$/);
    assert.equal(pub,vapid.publicKey);
    const [head,payload,sig]=jwt.split('.');
    assert.equal(JSON.parse(Buffer.from(head,'base64url')).alg,'ES256');
    assert.deepEqual(JSON.parse(Buffer.from(payload,'base64url')),{aud:'https://fcm.googleapis.com',exp:now/1000+300,sub:'mailto:beta@nordicwatch.eu'});
    assert.equal(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},pair.publicKey,
      Buffer.from(sig,'base64url'),new TextEncoder().encode(head+'.'+payload)),true);
    return new Response(null,{status:201});
  },now);
  assert.deepEqual(result,{status:'PROVIDER_ACCEPTED',httpStatus:201});assert.equal(calls,1);
});
test('transport handles expiry, throttling, rejection and ambiguity without retries',async()=>{
  const {env}=await keys(),vapid=await testVapid(env);
  for(const [http,status] of [[410,'SUBSCRIPTION_EXPIRED'],[404,'SUBSCRIPTION_EXPIRED'],[429,'PROVIDER_RATE_LIMITED'],[500,'PROVIDER_REJECTED'],[302,'PROVIDER_REJECTED']]){
    let seen=0;
    assert.deepEqual(await deliverTest(endpoint,vapid,async()=>{seen++;return new Response(null,{status:http});},now),{status,httpStatus:http});
    assert.equal(seen,1);
  }
  let seen=0;
  assert.deepEqual(await deliverTest(endpoint,vapid,async()=>{seen++;throw Error('timeout');},now),{status:'TRANSPORT_UNKNOWN'});
  assert.equal(seen,1);
  assert.deepEqual(await deliverTest('https://evil.example/',vapid,()=>{assert.fail('egress');},now),{status:'NOT_SENT'});
});
test('service worker shows fixed TEST text even for an arbitrary payload',async()=>{
  const handlers={},notices=[];
  runInNewContext(NEWS_TEST_SW,{self:{addEventListener:(name,fn)=>handlers[name]=fn,
    registration:{showNotification:async(...a)=>notices.push(a)}}});
  let done;
  handlers.push({data:{text:()=>{assert.fail('payload read');}},waitUntil:p=>{done=p;}});
  await done;
  assert.equal(notices.length,1);
  assert.equal(notices[0][0],'TEST · NordicWatch');
  assert.match(notices[0][1].body,/No security incident/);
});
test('owner-only authenticated beta routes, scoped worker, disabled by default and CSRF blocked',async()=>{
  const {env,call,login,objects}=setup();
  const path=NEWS_TEST_PATH+'api';
  assert.equal((await call(path)).status,401);
  assert.equal((await call(NEWS_TEST_PATH)).status,401);
  const sw=await call(NEWS_TEST_PATH+'sw.js');
  assert.equal(sw.status,200);assert.match(await sw.text(),/TEST · NordicWatch/);
  assert.equal(sw.headers.get('service-worker-allowed'),null);
  const owner=await login(env.BETA_OWNER);
  const account=await call('/beta/account',{cookie:owner});
  assert.match(await account.text(),/News notification test · owner pilot/);
  const page=await call(NEWS_TEST_PATH,{cookie:owner});
  assert.match(page.headers.get('content-security-policy'),/worker-src 'self'/);
  assert.match(await page.text(),/Preview synthetic event/);
  const settings=await call(path,{cookie:owner});
  assert.match(settings.headers.get('cache-control'),/no-store/);
  const data=await settings.json();assert.equal(data.transportEnabled,false);assert.equal(data.publicKey,null);
  assert.equal((await call(path,{cookie:owner,body:{action:'save',prefs},source:'https://evil.example'})).status,403);
  assert.equal((await call(path,{cookie:owner,body:{action:'save',prefs}})).status,200);
  assert.equal((await (await call(path,{cookie:owner,body:{action:'preview',event:{origin:'PUBLIC_CANONICAL'}}})).json()).decision.testOnly,true);
  assert.equal((await call(path,{cookie:owner,body:{action:'send-test',endpoint}})).status,503);
  assert.equal((await call(path,{cookie:owner,body:{action:'save',prefs:{...prefs,regions:['x'.repeat(5000)]}}})).status,400);
  assert.equal(objects.has('news-push-owner-pilot-v1'),true);
  const invite=await call('/beta/invite',{cookie:owner,body:{slot:'01'},form:true});
  const code=(await invite.text()).match(/<code>([^<]+)<\/code>/)[1];
  const tester=await login(code);
  assert.equal((await call(path,{cookie:tester})).status,403);
  assert.equal((await call(path,{cookie:tester,body:{action:'send-test',endpoint}})).status,403);
});
test('authorized send path signs only a fixed-payload request and records an attempt before egress',async t=>{
  const {env,call,login}=setup(),key=await keys();
  Object.assign(env,key.env);
  const cookie=await login(env.BETA_OWNER),path=NEWS_TEST_PATH+'api';
  let sends=0;
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    sends++;assert.equal(url,endpoint);assert.equal(init.body,undefined);
    return new Response(null,{status:201});
  });
  assert.equal((await call(path,{cookie,body:{action:'send-test',endpoint}})).status,403);
  assert.equal((await call(path,{cookie,body:{action:'save',prefs}})).status,200);
  assert.equal((await call(path,{cookie,body:{action:'send-test',endpoint:'https://evil.example/'}})).status,400);
  const first=await call(path,{cookie,body:{action:'send-test',endpoint,payload:'real alert'}});
  const sent=await first.json();
  assert.equal(sent.status,'PROVIDER_ACCEPTED');assert.equal(sent.httpStatus,201);
  assert.equal(sent.rate.remaining,4);assert.equal(sent.rate.reason,'MINUTE_COOLDOWN');
  const limited=await call(path,{cookie,body:{action:'send-test',endpoint}});
  assert.equal(limited.status,429);assert.equal((await limited.json()).rate.remaining,4);
  assert.equal(sends,1);
  env.NEWS_TEST_PUSH_KILL_SWITCH='1';
  assert.equal((await call(path,{cookie,body:{action:'send-test',endpoint}})).status,503);
  assert.equal(sends,1);
});
