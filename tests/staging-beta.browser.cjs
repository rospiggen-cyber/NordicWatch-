// Isolated beta checks. Never contact providers or production.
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
   page.setDefaultTimeout(10000);
   const errors=[],other=[];
   const now=Date.now();
   const history=[321,325,330,450].map((eligible,i)=>({
     eligible,count:300,capped:true,scope:'baltic-v1',regionalV1:[0,0,0,eligible,0,0,0],at:now-(3-i)*600000
   }));
   const rows=Array.from({length:300},(_,i)=>({type:'Cargo',at:now-60000,lat:60,lon:24+i%10/100}));
   const data={stage:'ais-staging',status:'AVAILABLE',source:'Fintraffic / Digitraffic',license:'CC BY 4.0',
     checked:now,http:200,day:Math.floor(now/86400000),attempts:2,limited:0,
     sample:{...history.at(-1),rows,received:500},history};
   let reads=0,evidenceReads=0;
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',route=>{
     const u=new URL(route.request().url());
     if(u.href==='https://nordicwatch-ais-staging.rospiggen.workers.dev/ais'){
       reads++;return route.fulfill({headers:{'access-control-allow-origin':origin},json:data});
     }
     if(u.href==='https://nordicwatch-evidence-staging.rospiggen.workers.dev/publications'){
       evidenceReads++;
       return route.fulfill({headers:{'access-control-allow-origin':origin},json:{stage:'evidence-staging',sources:{
         se:{status:'OK',http:200,success:now,count:1,stale:false,rows:[{id:'HE111',date:'2025-01-01',title:'GNSS example'}]},
         eu:{status:'RATE_LIMITED',http:429,next:now+3600000,rows:[],count:0,stale:true}
       }}});
     }
     if(u.origin!==origin){
       if(!['tile.openstreetmap.org','nordicwatch-adsb-cache-staging.rospiggen.workers.dev'].includes(u.hostname))other.push(u.hostname);
       return route.abort();
     }
     const file=path.join(dir,u.pathname==='/'?'index.html':u.pathname);
     if(!file.startsWith(dir+path.sep)||!fs.existsSync(file))return route.abort();
     return route.fulfill({path:file,headers:{'content-security-policy':csp}});
   });
   await page.goto(origin+'/');
   if(mobile)await page.tap('#mobileIntel');
   await page.waitForFunction(()=>document.querySelector('#civilState').textContent!=='Waiting');
   await page.waitForSelector('.civil-ais-group',{state:'attached'});
   assert.match(await page.innerText('#ccSample'),/450 eligible.*300 selected/);
   assert.match(await page.innerText('#ccGrid'),/450 eligible vs median 325/);
   await page.evaluate(()=>map.setZoom(8,{animate:false}));
   await page.waitForFunction(()=>document.querySelectorAll('.civil-ais-point').length===300);
   assert.equal(reads,1);
   await page.click('#reviewOpen');
   await page.click('#rvAll');
   assert.match(await page.textContent('#rvCount'),/9 active/);
   await page.waitForFunction(()=>document.querySelector('#rvFeeds').textContent.includes('HTTP 429'));
   await page.selectOption('#rvTopic','6');
   await page.click('#rvMatches button');
   await page.click('#rvResults button');
   assert.equal(await page.inputValue('#rvSource [name=link]'),'https://data.riksdagen.se/dokument/HE111.html');
   assert.equal(await page.inputValue('#rvSource [name=kind]'),'Publication only');
   assert.match(await page.textContent('#rvEvidence'),/Unknown/);
   assert.equal(evidenceReads,1);
   await page.locator('#rvList button').first().click();
   await page.fill('#rvSource [name=origin]','Example');
   await page.fill('#rvSource [name=date]','2025-01-01');
   await page.fill('#rvSource [name=link]','https://example.org/review');
   await page.fill('#rvSource [name=note]','<b>Fixture</b>');
   await page.click('#rvSource button');
   assert.match(await page.textContent('#rvEvidence'),/<b>Fixture/);
   await page.click('#rvGnss summary');
   for(const [name,value] of Object.entries({Referencedate:'2025-01-01',Referencehours:24,Referencetotal:10000,Referencehit:510,Comparisondate:'2025-01-02',Comparisonhours:6,Comparisontotal:40,Comparisonhit:12})){
     await page.fill('#rvCalc [name='+name+']',String(value));
   }
   await page.check('#rvSame');
   await page.click('#rvCalc button');
   assert.match(await page.textContent('#rvResult'),/Trend withheld/);
   assert(await page.evaluate(()=>document.querySelector('#review44').scrollWidth<=document.querySelector('#review44').clientWidth));
   await page.selectOption('#rvTopic','8');
   for(const [step,kind] of [['delivery','Planned'],['payment','Official confirmation']]){
     await page.selectOption('#rvSource [name=step]',step);
     await page.selectOption('#rvSource [name=kind]',kind);
     if(kind==='Planned')await page.fill('#rvSource [name=year]','2031');
     await page.fill('#rvSource [name=origin]','Example');
     await page.fill('#rvSource [name=date]','2025-01-01');
     await page.fill('#rvSource [name=link]','https://example.org/note');
     await page.fill('#rvSource [name=note]','Test only');
     await page.click('#rvSource button');
   }
   assert.match(await page.textContent('#rvStages'),/Planned · 2031/);
   assert.match(await page.textContent('#rvStages'),/Reported completion/);
   assert.match(await page.textContent('#rvEvidence'),/initial operational capability · Unknown/);
   assert.equal(await page.locator('#rvEvidence article').count(),2);
   await page.click('#rvClose');
   await page.click('#betaGuide summary');
   await page.fill('#betaText','Local feedback fixture');
   const [file]=await Promise.all([page.waitForEvent('download'),page.click('#betaSave')]);
   assert.match(fs.readFileSync(await file.path(),'utf8'),reviewed?/v5\.7[^]*Local feedback fixture/:/v5\.4[^]*Local feedback fixture/);
   await page.click('#personalWatchOpen');
   await page.fill('#personalWatchName','Fixture');
   await page.fill('#personalWatchLat','60');
   await page.fill('#personalWatchLon','24');
   await page.fill('#personalWatchKm','80');
   await page.click('#personalWatchSave');
   await page.evaluate(()=>{
     const original=Storage.prototype.setItem;
     Storage.prototype.setItem=function(key,value){
       if(key==='nw.staging.watch.v1')throw new DOMException('Denied','QuotaExceededError');
       return original.call(this,key,value);
     };
   });
   page.once('dialog',d=>d.accept());
   await page.click('#personalWatchList .remove');
   assert.match(await page.innerText('#personalWatchMessage'),/Removal failed/);
   assert.equal(await page.locator('#personalWatchList article').count(),1);
   await page.reload();
   if(mobile)await page.tap('#mobileIntel');
   await page.click('#personalWatchOpen');
   page.once('dialog',d=>d.accept());
   await page.click('#personalWatchList .remove');
   assert.equal(await page.evaluate(()=>localStorage.getItem('nw.staging.watch.v1')),'[]');
   await page.goto(origin+'/strategic-review.html');
   await page.waitForSelector('#archiveRows a');
   assert.match(await page.innerText('#archiveCount'),/11 of 11/);
   await page.fill('#archiveQuery','missing-document-fixture');
   assert.match(await page.innerText('#archiveCount'),/0 of 11/);
   await page.route('**/staging-bulletins.json',r=>r.abort());
   await page.reload();
   await page.waitForFunction(()=>document.getElementById('archiveState').textContent.includes('unavailable'));
   assert.doesNotMatch(await page.innerText('body'),/0 stored signals|0 hypotheses|0\/0/);
   assert.deepEqual(errors,[]);assert.deepEqual(other,[]);
   console.log(mobile?'Mobile beta passed':'Desktop beta passed');
   await page.close();
  }
 }finally{await browser.close();}
})();
