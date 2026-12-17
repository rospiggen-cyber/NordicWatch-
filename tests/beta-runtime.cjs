// Isolated workerd check using disposable credentials. Never output code or session values.
const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const {Miniflare,convertV4MiniflareOptions}=require('miniflare');
const origin='https://nordicwatch-staging-51.rospiggen.workers.dev';
const owner=randomBytes(32).toString('hex');
const mf=new Miniflare(convertV4MiniflareOptions({workers:[{
  name:'beta',modules:true,scriptPath:'cloudflare/beta-staging.mjs',compatibilityDate:'2026-09-02',
  durableObjects:{TESTERS:{className:"TesterDirectory",useSQLite:true}},
  bindings:{BETA_OWNER:owner},
  ratelimits:{LOGIN_LIMIT:{namespace_id:'4251001',simple:{limit:20,period:60}}},
  assets:{directory:process.argv[2],binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true}},
  outboundService:()=>{throw Error('Unexpected outbound request');}
}]}));
const request=(path,body,cookie='')=>mf.dispatchFetch(origin+path,{
  redirect:'manual',method:body?'POST':'GET',body,
  headers:{origin,cookie,'content-type':'application/x-www-form-urlencoded'}
});
(async()=>{
 try{
   assert.equal((await request('/index.html')).status,401);
   assert.equal((await request('/sw.js')).status,200);
   const login=await request('/beta/login','code='+owner);
   assert.equal(login.status,303);
   const cookie=login.headers.get('set-cookie').split(';')[0];
   const home=await request('/',undefined,cookie);
   assert.equal(home.status,200);
   assert.ok((await home.text()).includes('v4.6 STAGING'));
   assert.ok(home.headers.get('content-security-policy'));
   const invite=await request('/beta/invite','slot=10',cookie);
   assert.equal(invite.status,200);
   const code=(await invite.text()).match(/<code>([^<]+)<\/code>/)[1];
   const tester=await request('/beta/login','code='+code);
   assert.equal(tester.status,303);
   const session=tester.headers.get('set-cookie').split(';')[0];
   assert.equal((await request('/version.json',undefined,session)).status,200);
   assert.equal((await request('/beta/invite','slot=01',session)).status,403);
   assert.equal((await request('/beta/logout','logout=1',session)).status,303);
   const assigned=await request('/beta/manage','slot=10&revision=0&action=assign&email=demo%40example.invalid',cookie);
   assert.equal(assigned.status,200);
   assert.equal((await request('/beta/session',undefined,session)).status,401);
   assert.ok((await (await request('/beta/account',undefined,cookie)).text()).includes('demo@example.invalid'));
   console.log('Isolated beta runtime, owner, tester and protected assets passed');
 }finally{await mf.dispose();}
})();
