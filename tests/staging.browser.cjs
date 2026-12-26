/* Run with a locally installed Chromium: CHROMIUM_PATH=/usr/bin/chromium node tests/mobile-intel.browser.cjs */
const {chromium,devices}=require('playwright'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{const file=path.resolve(root,'.'+new URL(req.url,'http://local').pathname);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return}try{res.setHeader('Content-Type',file.endsWith('.html')?'text/html':file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.png')?'image/png':'application/json');res.end(fs.readFileSync(file))}catch{res.writeHead(404).end()}});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 try{
  for(const mobile of [false,true]){
   const page=await browser.newPage({...(mobile?devices['Pixel 7']:{viewport:{width:1440,height:1000}}),serviceWorkers:'block'});
   page.setDefaultTimeout(5000);
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   let requests=0;
   // Synthetic fixtures only. No external traffic or persistent browser profile.
   await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin===origin)return route.continue();
    if(url.pathname==='/mil'){
     requests++;
     if(requests===2)return route.fulfill({status:503,json:{code:'KV_READ_FAILED'}});
     if(requests===4)return route.fulfill({status:429,json:{retryAfterSeconds:90,quota:{observedSince:new Date().toISOString(),requests:1,rateLimited:1}}});
     return route.fulfill({json:{source:'adsb.lol',live:false,observation:'DELAYED_CACHED_PUBLIC_ADSB',
      snapshotAt:new Date().toISOString(),snapshotAgeSeconds:0,ac:[]}});
    }
    return route.abort();
   });
   await page.goto(origin+'/index.html?adsbStaging=1');
   assert.deepEqual(await page.evaluate(()=>{
    NordicWatchStorage.setItem(HISTORY_KEY,'[{"fixture":true}]');
    return readArray(HISTORY_KEY);
   }),[]);
   if(mobile)await page.click('#mobileIntel');
   await page.waitForFunction(()=>airFeedStatus==='AVAILABLE');
   for(const selector of ['#adsbStagingCard','#adsbGeoCard'])assert(await page.isVisible(selector));
   assert.equal(await page.isChecked('[data-l="gps"]'),false);
   assert(await page.isDisabled('[data-l="trails"]'));
   const cards=page.locator('.scan-semantic'),air=page.locator('[data-collector="air-activity"]');
   assert.equal(await cards.count(),10);
   for(const text of await cards.allInnerTexts()){
    assert.match(text,/Threat: Not assessed/i);
    assert.doesNotMatch(text,/\/100/);
   }
   assert.match(await air.innerText(),/\b0 /);
   await air.click();
   assert.match(await page.innerText('#explanationContent'),/Threat level: Not assessed/);
   await page.click('#explanationClose');
   await page.evaluate(()=>loadMilitary());
   assert.match(await page.innerText('#adsbStagingCard'),/Internal storage error/);
   assert.match(await air.innerText(),/No verified current count/);
   await page.evaluate(()=>loadMilitary());
   assert.match(await air.innerText(),/\b0 /);
   await page.evaluate(async()=>{await loadMilitary();await loadMilitary()});
   assert.match(await page.innerText('#adsbStagingCard'),/Cooldown/);
   assert.match(await page.innerText('[data-adsb-stage-quota]'),/daily limit unknown.*1 rate limited/);
   assert.equal(requests,4);
   assert.deepEqual(errors,[]);
   console.log(mobile?'Pixel 7':'desktop','synthetic staging checks passed');
   await page.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close());
