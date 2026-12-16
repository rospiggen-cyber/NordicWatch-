// Pass the freshly generated staging directory. All network traffic is intercepted.
const {chromium,devices}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const dir=path.resolve(process.argv[2]);
const origin='https://staging.invalid',cache='https://nordicwatch-adsb-cache-staging.rospiggen.workers.dev';
const csp=fs.readFileSync(path.join(dir,'_headers'),'utf8').match(/Content-Security-Policy: (.+)/)[1];
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 try{
  for(const mobile of [false,true]){
   const page=await browser.newPage({...(mobile?devices['Pixel 7']:{viewport:{width:1440,height:1000}}),serviceWorkers:'block'});
   page.setDefaultTimeout(6000);
   let checks=0,reads=0;
   const errors=[],unexpected=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',route=>{
    const u=new URL(route.request().url());
    if(u.origin===origin){
      const file=path.join(dir,u.pathname==='/'?'index.html':u.pathname);
      if(!file.startsWith(dir+path.sep)||!fs.existsSync(file))return route.abort();
      return route.fulfill({path:file,headers:{'content-security-policy':csp}});
    }
    const headers={'access-control-allow-origin':'*'};
    if(u.origin===cache&&u.pathname==='/mil'){
      reads++;
      return route.fulfill({headers,status:503,json:{status:'NO_VERIFIED_SNAPSHOT',code:'UPSTREAM_RATE_LIMITED',
        stability:{windowHours:72,attempts:2,successes:1,failures:1,recent:[{state:'RATE_LIMITED',http:429}]},
        upstreamStatus:429,cooldownUntil:new Date(Date.now()+3600000).toISOString(),
        quota:{requests:3,rateLimited:1,retrySource:'RETRY_AFTER',provider:{window:'DAY',limit:500,remaining:100}}}});
    }
    if(u.origin===cache&&u.pathname==='/health'){
      checks++;
      return route.fulfill({headers,status:503,json:{code:'INTERNAL_STORAGE',message:'private-fixture'}});
    }
    if(u.href==='https://nordicwatch-ais-staging.rospiggen.workers.dev/ais')return route.abort();
    if(u.hostname!=='tile.openstreetmap.org')unexpected.push(u.hostname);
    return route.abort();
   });
   await page.goto(origin+'/');
   if(mobile)await page.click('#mobileIntel');
   await page.waitForFunction(()=>document.querySelector('#nwState')?.textContent.includes('429'));
   assert.match(await page.textContent('#nwAirGap'),/Air activity unknown/);
   assert.match(await page.textContent('#nwStability'),/Rate limited · HTTP 429/);
   await page.click('#ccStatus');
   await page.click('#licenseOpen');
   assert.match(await page.innerText('#licenseLive'),/429 · Cooldown/);
   assert.match(await page.innerText('#licenseLive'),/500/);
   assert.match(await page.innerText('#licenseEstimate'),/288 calls/);
   if(process.env.LIC_SHOT)await page.screenshot({path:process.env.LIC_SHOT+mobile+'.png'});
   await page.selectOption('#licenseMinutes','15');
   assert.match(await page.innerText('#licenseEstimate'),/96 calls/);
   await page.click('#licenseFilters [data-filter="Paused"]');
   assert.equal(await page.textContent('#licenseName'),'OpenSky Network');
   assert.equal(await page.isVisible('#licenseLink'),false);
   assert.equal(await page.isVisible('#licenseToggle'),false);
   assert.equal(await page.isVisible('#licensePlan'),false);
   await page.click('#licenseFilters [data-filter="Open"]');
   assert.match(await page.innerText('#licenseName'),/Fintraffic/);
   if(mobile)await page.selectOption('#licenseSelect','density');
   else await page.click('#licenseList [data-source="density"]');
   assert.match(await page.innerText('#licenseUse'),/2023/);
   assert.ok(await page.locator('#licenseDetail').evaluate(el=>el.scrollWidth<=el.clientWidth));
   const [download]=await Promise.all([page.waitForEvent('download'),page.click('#licenseExport')]);
   const report=fs.readFileSync(await download.path(),'utf8');
   assert.equal(JSON.parse(report).entries.length,11);
   assert.doesNotMatch(report,/fixture-private|x-api-key|workers.dev|aircraftId|ADSB_API_KEY/i);
   await page.keyboard.press('Escape');
   assert.equal(await page.isVisible('#licenseDialog'),false);
   assert.equal(await page.evaluate(()=>document.activeElement.id),'licenseOpen');
   assert.equal(await page.isVisible('#nwCache'),true);
   await page.waitForFunction(()=>document.querySelector('#nwSources').textContent.includes('Blocked by staging'));
   assert.equal(checks,0);
   assert.equal(reads,1);
   assert.match(await page.innerText('#nwQuota'),/80% · Warning/);
   assert.match(await page.innerText('#nwCache'),/HTTP 503[\s\S]*HTTP 429/);
   assert.equal(await page.locator('#nwHealth').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
   if(process.env.NW_SHOT)await page.locator('#nwHealth').screenshot({path:process.env.NW_SHOT+mobile+'.png'});
   await page.click('#nwCheck');
   await page.waitForFunction(()=>document.querySelector('#nwState').textContent==='Internal storage error');
   assert.equal(await page.isDisabled('#nwCheck'),true);
   assert.equal(checks,1);
   assert.doesNotMatch(await page.innerText('#nwHealth'),/private-fixture/);
   assert.match(await page.innerText('#nwLog'),/429/);
   await page.click('#licenseOpen');
   await page.click('#licenseFilters [data-filter="Review"]');
   await Promise.all([page.waitForEvent('load'),page.click('#licenseToggle')]);
   assert.equal(await page.evaluate(()=>NWLicense.permits('adsb','cache')),false);
   assert.equal(reads,1);
   await page.waitForSelector('#ccSystem[open]');
   await page.click('#licenseOpen');
   assert.match(await page.textContent('#licenseToggle'),/Resume/);
   await Promise.all([page.waitForEvent('load'),page.click('#licenseToggle')]);
   await page.waitForFunction(()=>document.querySelector('#nwState')?.textContent.includes('429'));
   assert.equal(reads,2);
   assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
   console.log(mobile?'Pixel 7 passed':'Desktop passed');
   await page.close();
  }
 }finally{await browser.close();}
})();
