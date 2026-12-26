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
     if(u.origin!==origin){
       if(!['nordicwatch-adsb-cache-staging.rospiggen.workers.dev','nordicwatch-ais-staging.rospiggen.workers.dev','tile.openstreetmap.org'].includes(u.hostname))errors.push(u.hostname);
       return route.abort();
     }
     const file=path.join(dir,u.pathname==='/'?'index.html':u.pathname);
     if(!file.startsWith(dir+path.sep)||!fs.existsSync(file))return route.abort();
     return route.fulfill({path:file,headers:{'content-security-policy':csp}});
   });
   await page.goto(origin+'/');
   const click=selector=>mobile?page.tap(selector):page.click(selector);
   await page.waitForFunction(()=>document.querySelector('#bulletinCount').textContent.includes('11 documents'));
   await page.waitForFunction(()=>document.querySelector('#newsStatus').textContent.includes('paused'));
   assert.doesNotMatch(await page.textContent('#newsSourceDiagnostics'),/FAILED/);
   if(mobile)await click('#mobileIntel');
   assert.equal(await page.locator('#scanCards .scan-card').count(),10);
   const archive=await page.evaluate(()=>localStorage.getItem('NORDICWATCH_SIGNAL_ARCHIVE'));
   await click('#bulletinCards [data-topic="energy"]');
   assert.equal(await page.locator('#bulletinList article').count(),3);
   await click('#bulletinList article:first-child summary');
   assert.match(await page.innerText('#bulletinList'),/Title matched/);
   await click('#bulletinReset');
   await page.selectOption('#bulletinSource','eu');
   assert.equal(await page.locator('#bulletinList article').count(),3);
   await page.fill('#bulletinSearch','Baltic');
   assert.equal(await page.locator('#bulletinList article').count(),1);
   await page.fill('#bulletinSearch','unmatched-fixture');
   assert.match(await page.innerText('#bulletinList'),/No matches/);
   await click('#bulletinReset');
   assert.equal(await page.locator('#bulletinList article').count(),11);
   assert.ok(await page.locator('#bulletinDialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
   if(process.env.NEWS_SCREEN)await page.screenshot({path:process.env.NEWS_SCREEN+mobile+'.png'});
   await page.keyboard.press('Escape');
   assert.equal(await page.isVisible('#bulletinDialog'),false);
   assert.equal(await page.locator('#scanCards .scan-input').count(),10);
   let total=0;
   for(const mode of ['gaps','records','zero','all']){
     const selector='#specialistFilter [data-mode="'+mode+'"]';
     await click(selector);
     const n=Number((await page.textContent(selector)).match(/\d+/)[0]);
     assert.equal(await page.locator('#scanCards .scan-card:visible').count(),n);
     if(mode==='all'){assert.equal(n,10);assert.equal(total,10);}else total+=n;
   }
   await click('#scanPublications');
   await click('#bulletinClose');
   await click('#bulletinLegacy');
   await click('#bulletinClose');
   assert.equal(await page.evaluate(()=>localStorage.getItem('NORDICWATCH_SIGNAL_ARCHIVE')),archive);
   await click('#bulletinCards [data-topic="energy"]');
   await click('#watchTopic');
   await click('#bulletinList .readToggle');
   await click('#bulletinClose');
   await page.reload();
   await page.waitForFunction(()=>document.querySelector('#watchOpen').textContent.includes('2 unread'));
   if(mobile&&!await page.isVisible('#watchOpen'))await click('#mobileIntel');
   await click('#readingBrief summary');
   assert.match(await page.innerText('#readingStatus'),/1 of 3 read/);
   assert.equal(await page.locator('#readingMeter').evaluate(m=>m.value),1);
   const [file]=await Promise.all([page.waitForEvent('download'),click('#readingExport')]);
   const report=fs.readFileSync(await file.path(),'utf8');
   assert.match(report,/Energy · 2 unread of 3/);
   assert.equal(report.split('https://data.riksdagen.se/dokument/').length-1,3);
   await click('#readingSources [data-publisher="eu"]');
   assert.equal(await page.locator('#bulletinList article').count(),3);
   await click('#bulletinClose');
   await click('#readingGroups button');
   assert.equal(await page.locator('#bulletinList article').count(),2);
   await click('#bulletinClose');
   await click('#watchOpen');
   assert.equal(await page.locator('#bulletinList article').count(),2);
   await page.selectOption('#watchView','read');
   assert.equal(await page.locator('#bulletinList article').count(),1);
   await click('#bulletinList .readToggle');
   assert.equal(await page.locator('#bulletinList article').count(),0);
   await click('#bulletinClose');
   await page.evaluate(()=>{Storage.prototype.setItem=()=>{throw Error('Storage disabled')};});
   await click('#bulletinCards [data-topic="energy"]');
   await click('#watchTopic');
   assert.match(await page.textContent('#watchNote'),/Session only/);
   await click('#bulletinClose');
   await page.route('**/data/staging-bulletins.json',route=>route.abort());
   await page.reload();
   await page.waitForFunction(()=>document.querySelector('#bulletinCount').textContent==='Unavailable');
   assert.equal(await page.textContent('#bulletinCards strong'),'—');
   assert.equal(await page.isDisabled('#readingExport'),true);
   assert.equal(await page.locator('#readingSources button:disabled').count(),2);
   assert.deepEqual(errors,[]);
   console.log(mobile?'Pixel 7 News passed':'Desktop News passed');
   await page.close();
  }
 }finally{await browser.close();}
})();
