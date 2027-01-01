// Pass the freshly generated staging directory. All network traffic is intercepted.
const {chromium,devices}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const dir=path.resolve(process.argv[2]);
const origin='https://staging.invalid';
const csp=fs.readFileSync(path.join(dir,'_headers'),'utf8').match(/Content-Security-Policy: (.+)/)[1];
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 try{
  for(const mobile of [false,true]){
   const page=await browser.newPage({...(mobile?devices['Pixel 7']:{viewport:{width:1440,height:1000}}),serviceWorkers:'block'});
   page.setDefaultTimeout(6000);
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',route=>{
     const u=new URL(route.request().url());
     if(u.origin==='https://nordicwatch-adsb-cache-staging.rospiggen.workers.dev'&&u.pathname==='/mil'){
       reads++;
       return route.fulfill({status:503,headers:{'access-control-allow-origin':'*'},json:{
         status:'NO_VERIFIED_SNAPSHOT',code:'UPSTREAM_RATE_LIMITED',upstreamStatus:429,
         secret:'not-for-display',quota:{requests:3,rateLimited:1,provider:{window:'DAY',limit:500,remaining:100}},cooldownUntil:new Date(Date.now()+3600000).toISOString()
       }});
     }
     if(u.origin!==origin)return route.abort();
     const file=path.join(dir,u.pathname==='/'?'index.html':u.pathname);
     if(!file.startsWith(dir+path.sep)||!fs.existsSync(file))return route.abort();
     return route.fulfill({path:file,headers:{'content-security-policy':csp}});
   });
   let reads=0;
   await page.goto(origin+'/');
   await page.waitForFunction(()=>document.querySelector('#nwCountdown')?.textContent);
   const click=selector=>mobile?page.tap(selector):page.click(selector);
   const open=async()=>{
     if(mobile)await click('#showReports');
     await click('#showDashboard');
   };
   const body=()=>page.innerText('.dash');
   const saved=()=>page.evaluate(()=>localStorage.getItem('nw.staging.briefs.v1'));
   await open();
   assert.match(await body(),/429 · Cooldown/);
   assert.match(await body(),/80% · Warning/);
   assert.match(await body(),/No readable briefs/);
   assert.equal(await saved(),null);
   assert.equal(await page.innerText('#briefTitle'),'Situation Dashboard');
   assert.equal(await page.locator('.sit-grid button').count(),4);
   await page.waitForFunction(()=>document.querySelector('.sit-grid').textContent.includes('11 documents'));
   assert.match(await body(),/No previous Dashboard visit/);
   assert.deepEqual(await page.evaluate(()=>Object.keys(JSON.parse(localStorage.getItem('nw.staging.situation.v1')))),['at','air','sea','news','gaps']);
   assert.doesNotMatch(await page.evaluate(()=>JSON.stringify(NWHealth.snapshot())),/not-for-display/);
   if(process.env.NW_DASH)await page.screenshot({path:process.env.NW_DASH+'empty'+mobile+'.png'});
   await click('#briefClose');
   await page.evaluate(()=>{
     const now=Date.now();
     for(let i=7;i>=0;i--){
       const t=now-i*86400000;
       const articles=Array.from({length:i?2:6},(_,n)=>({id:String(n),title:'Bulletin '+n,url:'https://example.org/item?token=hidden',
         timestampSource:'publishedAt',articlePublishedAt:new Date(t-60000).toISOString(),risk:{why:['temporal relevance (80)']}}));
       NWBrief.present({snapshot:{t,kind:'morning'},newsCoverage:{status:'SUFFICIENT'},news:{articles}},{build:'Fixture'});
     }
   });
   await click('#briefClose');
   const before=await saved();
   await open();
   assert.equal(await page.locator('.dash .br-entry').count(),3);
   assert.match(await body(),/Since previous Dashboard visit/);
   assert.match(await body(),/2 \/ \+4/);
   assert.doesNotMatch(await body(),/hidden|not-for-display/);
   if(process.env.NW_DASH)await page.screenshot({path:process.env.NW_DASH+mobile+'.png'});
   await page.evaluate(()=>{const t=Date.now();Date.now=()=>t+3605000;document.dispatchEvent(new Event('visibilitychange'));});
   assert.match(await body(),/Last result 429/);
   assert.doesNotMatch(await body(),/Retry no earlier/);
   assert.equal(reads,1);
   for(const width of mobile?[320,390,740]:[741,850,1440]){
     await page.setViewportSize({width,height:800});
     assert(await page.locator('#briefDrawer .sheet').evaluate(el=>el.scrollWidth<=el.clientWidth+1),String(width));
   }
   await click('.dash .br-entry');
   assert.match(await page.innerText('#briefContent'),/Historical snapshot/);
   await page.keyboard.press('Escape');
   assert.equal(await saved(),before);
   await page.route('**/mil',route=>route.fulfill({status:503,headers:{'access-control-allow-origin':'*'},json:{code:'KV_READ_FAILED'}}));
   await page.reload();
   await page.waitForFunction(()=>document.querySelector('#nwState')?.textContent==='Internal storage error');
   await open();
   assert.match(await body(),/Internal storage error/);
   assert.match(await body(),/Remaining\s+Unknown/);
   assert.equal(await page.locator('.dash meter').count(),0);
   await click('.sit-start input');
   await page.reload();
   await page.waitForSelector('.sit-grid');
   await click('.sit-start input');
   await click('.sit-grid button:nth-child(3)');
   await page.waitForSelector('#bulletinDialog[open]');
   await click('#bulletinClose');
   assert.deepEqual(errors,[]);
   console.log(mobile?'Pixel 7 Dashboard passed':'Desktop Dashboard passed');
   await page.close();
  }
 }finally{await browser.close();}
})();
