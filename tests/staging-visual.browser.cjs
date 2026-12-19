// Pass the freshly generated staging directory. All network traffic is intercepted.
const {chromium,devices}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const dir=path.resolve(process.argv[2]);
const origin='https://staging.invalid';
const reviewed=fs.readFileSync(path.join(dir,'index.html'),'utf8').includes('SOURCE MONITOR');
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
         cooldownUntil:new Date(Date.now()+3600000).toISOString()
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
   const clock=await page.textContent('#nwCountdown');
   await page.waitForFunction(before=>document.querySelector('#nwCountdown').textContent!==before,clock);
   assert.equal(reads,1);
   assert.match(await page.title(),reviewed?/v5\.6 STAGING/:/v5\.4 STAGING/);
   assert.match(await page.innerText('#brandVersion'),reviewed?/v5\.6 STAGING · [a-f0-9]{7}/:/v5\.4 STAGING · [a-f0-9]{7}/);
   if(mobile)await click('#mobileIntel');
   await page.waitForSelector('#commandCenter');
   assert.equal(await page.locator('#ccGrid button').count(),5);
   assert.doesNotMatch(await page.innerText('#ccGrid'),/429|quota/i);
   assert.match(await page.innerText('#ccAvailability'),/Air data missing/);
   await click('#ccGrid [data-module=changes]');
   assert.match(await page.innerText('#ccBasis'),/uncapped/);
   await click('#ccProofClose');
   if(process.env.CC_SCREEN)await page.screenshot({path:process.env.CC_SCREEN+mobile+'.png'});
   await click('#ccCustomize');
   await click('#ccOptions [data-id=patterns] [data-dir=up]');
   await click('#ccOptions [data-id=latest] input');
   await click('#ccCustomize');
   assert.equal(await page.locator('#ccGrid button').count(),4);
   await click('#ccStatus');
   assert.equal(await page.evaluate(()=>document.querySelector('#nwHealth').open),true);
   assert.match(await page.innerText('#ccTechnical'),/daily limit · Unknown/);
   assert.match(await page.innerText('#nwHealth'),/429/);
   assert(await page.isVisible('#nwWait'));
   await click('#ccReturn');
   await click(mobile?'#ccMobileHome':'#ccHome');
   assert.equal(await page.evaluate(()=>document.querySelector('#mobileIntelPanel').scrollTop),0);
   await click('#ccMap');
   const originalZoom=await page.evaluate(()=>map.getZoom());
   await click('#ccRegions button:nth-child(5)');
   assert.equal(await page.evaluate(()=>map.getZoom()),8);
   await click('#mapViews');await click('#ccBack');
   assert.equal(await page.evaluate(()=>map.getZoom()),originalZoom);
   if(mobile)await click('#mobileIntel');
   assert(await page.isVisible('#adsbStagingCard .nw-trace'));
   await click('#snapshotNotes summary');
   assert(await page.isVisible('[data-adsb-stage-time]'));
   if(mobile)await click('#mobileIntelClose');
   const theme=()=>page.evaluate(()=>[
     getComputedStyle(document.querySelector('.leaflet-tile-pane')).filter,
     getComputedStyle(document.querySelector('.leaflet-overlay-pane')).filter
   ]);
   assert.match((await theme())[0],/invert/);
   assert.equal((await theme())[1],'none');
   await click('#mapTheme');assert.deepEqual(await theme(),['none','none']);
   await page.reload();
   await page.waitForFunction(()=>document.querySelector('#mapTheme'));
   if(mobile)await click('#mobileIntel');
   assert.equal(await page.locator('#ccGrid button').count(),4);
   assert.equal(await page.getAttribute('#ccGrid button:first-child','data-module'),'patterns');
   await click('#ccCustomize');await click('#ccReset');await click('#ccCustomize');
   assert.equal(await page.locator('#ccGrid button').count(),5);
   if(mobile)await click('#mobileIntelClose');
   assert.deepEqual(await theme(),['none','none']);
   await click('#mapTheme');
   for(const width of mobile?[320,390,412,768,850]:[851,1024,1180,1280,1440,1920]){
     await page.setViewportSize({width,height:800});
     if(mobile)await click('#showReports');
     const bad=await page.evaluate(()=>[...document.querySelectorAll('#reportActions>*,#activityDetails,#mapTheme,#brandVersion')].filter(el=>{
       const rect=el.getBoundingClientRect();
       return !rect.width||rect.left<0||rect.right>innerWidth+0.5||el.scrollWidth>el.clientWidth+1;
     }).map(el=>el.id||el.textContent));
     assert.deepEqual(bad,[],String(width)+' px: '+bad.join(', '));
     if(mobile)await click('#showReports');
   }
   await page.evaluate(()=>{const original=Date.now();Date.now=()=>original+3605000;document.dispatchEvent(new Event('visibilitychange'));});
   assert.equal(await page.isVisible('#nwWait'),false);
   assert.equal(await page.textContent('#nwState'),'Last result 429');
   assert.deepEqual(errors,[]);
   console.log(mobile?'Mobile layout passed':'Desktop layout passed');
   await page.close();
  }
 }finally{await browser.close();}
})();
