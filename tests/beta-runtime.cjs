// Isolated workerd check using disposable credentials. Never output code or session values.
const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const {Miniflare,convertV4MiniflareOptions}=require('miniflare');
const origin='https://nordicwatch-staging-51.rospiggen.workers.dev';
const owner=randomBytes(32).toString('hex');
const mf=new Miniflare(convertV4MiniflareOptions({workers:[{
  name:'beta',modules:['cloudflare/beta-staging.mjs',...['service','europe','europe-initial','initial','cache','report','review','sources'].map(n=>'didm/'+n+'.mjs')].map(path=>({type:'ESModule',path})),compatibilityDate:'2026-09-02',
  durableObjects:{TESTERS:{className:"TesterDirectory",useSQLite:true}},
  bindings:{BETA_OWNER:owner,DIDM:'reviewed'},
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
   const links=await request('/.well-known/assetlinks.json');
   assert.equal(links.status,200);
   assert.equal(links.headers.get('content-type'),'application/json');
   assert.equal(links.headers.get('set-cookie'),null);
   const statements=await links.json();
   assert.equal(statements.length,1);
   assert.deepEqual(statements[0].relation,['delegate_permission/common.handle_all_urls']);
   assert.equal(statements[0].target.package_name,'eu.nordicwatch.beta');
   assert.match(statements[0].target.sha256_cert_fingerprints[0],/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
   assert.equal((await request('/.well-known/other.json')).status,401);
   assert.equal((await request('/sw.js')).status,200);
   const login=await request('/beta/login','code='+owner);
   assert.equal(login.status,303);
   const cookie=login.headers.get('set-cookie').split(';')[0];
   assert.equal((await request('/beta/apply','email=runtime%40example.invalid')).status,200);
   const queue=await (await request('/beta/account',undefined,cookie)).text();
   assert.ok(queue.includes('runtime@example.invalid'));
   const ref=queue.match(/name="ref" value="([a-f0-9]+)"/)[1];
   const draft=async body=>{
     const response=await request('/beta/review',body,cookie);
     return (await response.text()).match(/link#([a-f0-9]{96})/)[1];
   };
   const verify=await draft('op=send&ref='+ref);
   assert.equal((await request('/beta/consume','token='+verify)).status,200);
   const oneTime=await draft('op=approve&ref='+ref+'&choice=04%3A0');
   const attempts=await Promise.all([1,2].map(()=>request('/beta/consume','token='+oneTime)));
   assert.deepEqual(attempts.map(r=>r.status).sort(),[303,409]);
   const apk='/beta/android/NordicWatch-5.5-Beta.apk';
   assert.equal((await request(apk)).status,401);
   assert.ok(queue.includes('href="'+apk+'" download>Download Android Beta'));
   assert.equal((await request('/beta/login')).status,200);
   assert.equal((await request(apk,'force=1',cookie)).status,403);
   const home=await request('/',undefined,cookie);
   assert.equal(home.status,200);
   const html=await home.text();
   assert.match(html,/v5\.[47] STAGING/);
   if(html.includes('v5.7 STAGING')){
    assert.match(html,/didmOpen/);
    assert.doesNotMatch(html,/Example wire|SYNTHETIC DEMO/);
   }
   assert.equal((await request('/beta/disruption-summary')).status,401);
   assert.equal((await request('/beta/disruptions',undefined,cookie)).status,200);
   assert.ok(home.headers.get('content-security-policy'));
   const invite=await request('/beta/invite','slot=10',cookie);
   assert.equal(invite.status,200);
   const code=(await invite.text()).match(/<code>([^<]+)<\/code>/)[1];
   const tester=await request('/beta/login','code='+code);
   assert.equal(tester.status,303);
   const session=tester.headers.get('set-cookie').split(';')[0];
   assert.equal((await request('/beta/disruptions',undefined,session)).status,403);
   assert.equal((await request('/beta/disruptions','op=merge',session)).status,403);
   const report=await (await request('/beta/disruption-summary',undefined,session)).json();
   assert.equal(report.health.length,13);
   assert(!report.rows&&!report.log);
   const account=await (await request('/beta/account',undefined,session)).text();
   assert.ok(account.includes('href="'+apk+'" download>Download Android Beta'));
   assert.ok(!account.includes('Tester management'));
   assert.equal((await request(apk,undefined,session)).status,503); // empty test storage
   assert.equal((await request('/version.json',undefined,session)).status,200);
   assert.equal((await request('/beta/invite','slot=01',session)).status,403);
   assert.equal((await request('/beta/logout','logout=1',session)).status,303);
   const assigned=await request('/beta/manage','slot=10&revision=0&action=assign&email=demo%40example.invalid',cookie);
   assert.equal(assigned.status,200);
   assert.equal((await request('/beta/session',undefined,session)).status,401);
   assert.equal((await request(apk,undefined,session)).status,401);
   assert.ok((await (await request('/beta/account',undefined,cookie)).text()).includes('demo@example.invalid'));
   console.log('Isolated beta runtime, owner, tester and protected assets passed');
 }finally{await mf.dispose();}
})();
