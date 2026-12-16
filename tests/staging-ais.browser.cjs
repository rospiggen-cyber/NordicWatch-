// Fixed fixtures only, or an explicitly supplied local snapshot for manual validation.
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
   page.setDefaultTimeout(10000);
   const errors=[],other=[];
   const now=Date.now();
   const rows=['Cargo','Passenger','Tanker','Fishing'].map((type,i)=>({type,at:now-60000,lat:60,lon:22+i}));
   const sample=process.env.AIS_FILE?JSON.parse(fs.readFileSync(process.env.AIS_FILE)): {scope:'baltic-v1',at:now,received:10,eligible:4,rows};
   const data={stage:'ais-staging',status:'AVAILABLE',source:'Fintraffic / Digitraffic',license:'CC BY 4.0',
     checked:now,http:200,day:Math.floor(now/86400000),attempts:2,limited:0,sample,history:[{scope:sample.scope,at:sample.at-600000,count:7,capped:false},
       {scope:sample.scope,at:sample.at,count:sample.rows.length,capped:sample.eligible>300}]};
   if(!process.env.AIS_FILE){
     sample.regionalV1=[0,0,0,3,0,1,0];
     Object.assign(data.history[0],{eligible:7,regionalV1:[0,0,0,5,0,2,0]});
     Object.assign(data.history[1],{eligible:4,regionalV1:sample.regionalV1});
     data.history.unshift(...[12,11,10].map((n,i)=>({scope:sample.scope,at:now-(4-i)*600000,
       count:n+2,eligible:n+2,capped:false,regionalV1:[0,0,0,n,0,2,0]})));
   }
   let reads=0;
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',route=>{
     const u=new URL(route.request().url());
     if(u.href==='https://nordicwatch-ais-staging.rospiggen.workers.dev/ais'){
       reads++;return route.fulfill({headers:{'access-control-allow-origin':origin},json:data});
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
   const total=Number(await page.textContent('#civilCount'));
   assert(total>0&&total<=300);
   assert.equal(await page.locator('.civil-ais-point').count(),total);
   assert.equal(await page.evaluate(()=>maritimeRecords.filter(isFintraffic).length),0);
   assert.match(await page.textContent('#nwSources'),/Cached · partial/);
   if(!process.env.AIS_FILE){
     await page.click('#rdOpen');
     assert.equal(await page.locator('#rdRegions button').count(),7);
     if(mobile)await page.selectOption('#rdPicker','3');
     else await page.locator('#rdRegions button').nth(3).click();
     assert.equal(await page.innerText('#rdNow'),'3');
     assert.equal(await page.innerText('#rdMedian'),'10.5');
     assert.equal(await page.innerText('#rdDelta'),'-7.5');
     assert.match(await page.innerText('#rdResult'),/Review selection/);
     assert.equal(await page.locator('#rdPlot circle').count(),5);
     assert(await page.locator('#rdDesk').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
     if(process.env.RD_SCREEN)await page.screenshot({path:process.env.RD_SCREEN+mobile+'.png'});
     await page.click('#rdEvidence');
     assert.equal(await page.innerText('#ccKind'),'Assessed');
     assert.match(await page.innerText('#ccExplanation'),/10.5/);
     await page.click('#ccProofClose');
     for(const days of ['7','30','90']){
       await page.selectOption('#rdPeriod',days);
       assert.equal(await page.innerText('#rdMedian'),'—');
       assert.equal(await page.locator('#rdTimes li').count(),Number(days)+1);
     }
     await page.click('#rdQuality');
     assert.equal(await page.locator('#aqRows button').count(),7);
     assert.equal(await page.innerText('#aqEligible'),'4');
     assert.equal(await page.innerText('#aqExcluded'),'0');
     assert.equal(await page.locator('#aqRows .aq-known').first().innerText(),'-2');
     assert(await page.locator('#aqDesk').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
     if(process.env.AQ_SCREEN)await page.screenshot({path:process.env.AQ_SCREEN+mobile+'.png'});
     await page.locator('#aqRows button').nth(3).click();
     assert.equal(await page.innerText('#ccKind'),'Assessed');
     assert.match(await page.innerText('#ccBasis'),/Previous .*5/);
     await page.click('#ccProofClose');
     await page.click('#aqBaseline');
     await page.selectOption('#baselineArea','3');
     assert.equal(await page.innerText('#baselineNow'),'3');
     await page.selectOption('#baselineArea','-1');
     await page.click('#baselineClose');
     await page.waitForFunction(()=>window.NWPublicationIndex?.().length===11);
     assert.equal(await page.locator('#watchOpen').count(),1);
     await page.click('#personalWatchOpen');
     await page.fill('#personalWatchName','Test coast');
     await page.fill('#personalWatchLat','60');
     await page.fill('#personalWatchLon','22');
     await page.fill('#personalWatchKm','80');
     await page.click('#personalWatchSave');
     assert.match(await page.innerText('#personalWatchList'),/2 selected positions/);
     assert(await page.locator('#personalWatchDesk').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
     if(process.env.WATCH_SCREEN)await page.screenshot({path:process.env.WATCH_SCREEN+mobile+'.png'});
     await page.click('#personalWatchList button:has-text("Evidence Panel")');
     assert.equal(await page.innerText('#ccKind'),'Observed');
     assert.equal(await page.innerText('#ccRatings b'),'Unknown');
     await page.click('#ccProofClose');
     await page.click('#personalWatchList button:has-text("View map")');
     assert(await page.evaluate(()=>Object.values(map._layers).some(l=>l instanceof L.Circle&&l.getRadius()===80000)));
     if(mobile)await page.tap('#mobileIntel');
     await page.click('#personalWatchOpen');
     await page.click('#personalWatchHide');
     const local=await page.evaluate(()=>JSON.parse(localStorage.getItem('nw.staging.watch.v1')));
     assert.deepEqual(local[0].history,[{at:now,n:2,capped:false}]);
     await page.click('#wiFromAreas');
     assert.equal(await page.locator('#wiGrid svg circle').count(),1);
     await page.evaluate(()=>{
       const key='nw.staging.watch.v1',a=JSON.parse(localStorage.getItem(key))[0];
       const at=a.history[0].at;
       a.history=[2,4,6,3,7,5,2].map((n,i)=>({n,at:at-(6-i)*600000,capped:false}));
       const second={...a,name:'Test bay',history:a.history.map((p,i)=>({...p,capped:i===5}))};
       localStorage.setItem(key,JSON.stringify([a,second]));
       window.dispatchEvent(new StorageEvent('storage',{key}));
     });
     await page.selectOption('#wiPeriod','3');
     assert.deepEqual(await page.locator('#wiStats b').allTextContents(),['2','1','1']);
     assert.equal(await page.locator('#wiGrid svg rect').count(),1);
     assert.equal(await page.locator('#wiGrid svg line').count(),10);
     assert.match(await page.innerText('#wiGrid'),/Median of 3 · 5/);
     assert(await page.locator('#wiDesk').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
     if(process.env.INSIGHT_SCREEN)await page.screenshot({path:process.env.INSIGHT_SCREEN+mobile+'.png'});
     await page.locator('#wiGrid button:has-text("Evidence Panel")').first().click();
     assert.equal(await page.innerText('#ccKind'),'Assessed');
     assert.match(await page.innerText('#ccBasis'),/median of the previous 3/);
     await page.click('#ccProofClose');
     await page.selectOption('#wiPeriod','6');
     assert.match(await page.innerText('#wiGrid'),/Median of 6 · 4.5/);
     await page.click('#wiManage');
     page.once('dialog',d=>d.accept());
     await page.locator('#personalWatchList .remove').last().click();
     page.once('dialog',d=>d.accept());
     await page.click('#personalWatchList .remove');
     assert.equal(await page.locator('#personalWatchList article').count(),0);
     await page.click('#personalWatchClose');
     assert.equal(reads,1);
     await page.click('#ccGrid [data-module=latest]');
     assert.equal(await page.innerText('#ccKind'),'Observed');
     assert.match(await page.innerText('#ccOrigin'),/Fintraffic/);
     assert(await page.locator('#ccProof').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
     assert.deepEqual(await page.locator('#ccRatings b').allTextContents(),['Limited','Unknown']);
     assert.equal(await page.locator('#ccRatings article div').count(),8);
     if(process.env.PROOF_SCREEN)await page.screenshot({path:process.env.PROOF_SCREEN+mobile+'.png'});
     await page.click('#ccProofClose');
     await page.click('#deltaOpen');
     assert.equal(await page.locator('#deltaCards article').count(),4);
     assert.match(await page.innerText('#deltaSummary'),/No saved review/);
     assert(await page.locator('#deltaDesk').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
     await page.click('#deltaSave');
     const key='nw.staging.review.v1';
     const checkpoint=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
     assert.equal(checkpoint.sea.total,4);
     assert.equal(checkpoint.air,null);
     assert.equal(checkpoint.docs.length,11);
     await page.click('#deltaClose');
     await page.click('#deltaOpen');
     assert.match(await page.innerText('#deltaCards'),/Same sample/);
     checkpoint.sea.total=3;
     checkpoint.sea.at-=600000;
     checkpoint.docs.pop();
     await page.evaluate(([k,r])=>localStorage.setItem(k,JSON.stringify(r)),[key,checkpoint]);
     await page.click('#deltaRefresh');
     assert.match(await page.innerText('#deltaCards'),/\+1 position$/m);
     assert.match(await page.innerText('#deltaCards'),/1 added/);
     for(const [i,kind] of ['Assessed','Unknown','Observed','Mixed test data'].entries()){
       await page.locator('#deltaCards button').nth(i).click();
       assert.equal(await page.innerText('#ccKind'),kind);
       assert.equal(await page.innerText('#ccRatings b'),i===0?'Limited':'Unknown');
       if(i===2)assert.equal(await page.locator('#ccBasis a').count(),1);
       await page.keyboard.press('Escape');
       await page.waitForSelector('#ccProof',{state:'hidden'});
       assert(await page.isVisible('#deltaDesk'));
     }
     if(process.env.DELTA_SCREEN)await page.screenshot({path:process.env.DELTA_SCREEN+mobile+'.png'});
     await page.selectOption('#deltaPeriod','7');
     assert.equal(await page.locator('#deltaCards article').count(),1);
     assert(await page.isDisabled('#deltaSave'));
     assert.match(await page.innerText('#deltaSummary'),/No matching/);
     assert.deepEqual(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key),checkpoint);
     await page.click('#deltaClose');
     await page.click('#baselineOpen');
     assert.equal(await page.textContent('#baselineNow'),'4');
     assert.equal(await page.textContent('#baselineMedian'),'—');
     await page.click('#baselineProof');
     assert.equal(await page.innerText('#ccKind'),'Unknown');
     assert.match(await page.innerText('#ccGaps'),/7 of 7/);
     assert.equal(await page.innerText('#ccRatings b'),'Unknown');
     await page.click('#ccProofClose');
     await page.selectOption('#baselineDays','90');
     assert.equal(await page.locator('#baselineGraph i').count(),90);
     await page.check('#baselineWeek');
     assert.equal(await page.locator('#baselineGraph i').count(),12);
     await page.selectOption('#baselineArea','0');
     assert.equal(await page.textContent('#baselineNow'),'—');
     assert.ok(await page.locator('#baselineDialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
     await page.click('#baselineClose');
     const hourly=await page.evaluate(()=>JSON.parse(localStorage.getItem('nw.staging.baseline.baltic.v1')));
     assert.deepEqual(Object.keys(hourly[0]),['at','total','bins']);
     assert.match(await page.textContent('#seaReason'),/Previous 7/);
     await page.click('#seaPrev');
     assert.match(await page.textContent('#seaValue'),/7 selected/);
     assert.match(await page.textContent('#seaWhen'),/Historical/);
     await page.selectOption('#seaArea','3');
     assert.equal(await page.textContent('#seaValue'),'Unknown');
     await page.click('#seaLatest');
     assert.match(await page.textContent('#seaValue'),/selected/);
     assert.equal(await page.locator('.civil-ais-point').count(),total);
     const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('nw.staging.civil.baltic.v1')));
     assert.equal(saved.length,1);
     assert.deepEqual(Object.keys(saved[0]),['at','n','capped','bins']);
   }
   await page.click('#civilAIS summary');
   if(process.env.AIS_SCREEN)await page.screenshot({path:process.env.AIS_SCREEN+mobile+'.png'});
   assert.match(await page.innerText('#civilMetrics'),/288 calls/);
   const cargo=Number(await page.textContent('#civilTypes button:first-child b'));
   await page.click('#civilTypes button:first-child');
   assert.equal(await page.locator('.civil-ais-point').count(),total-cargo);
   await page.click('#civilTypes button:first-child');
   await page.click('#civilZoom');
   await page.evaluate(()=>{renderMaritimeSignals();window.NWAIS.refresh();});
   assert.equal(await page.locator('.civil-ais-point').count(),total);
   if(mobile)await page.tap('#mobileIntel');
   await page.click('#coverAll');
   assert.equal(await page.locator('.civil-ais-point').count(),0);
   assert.ok(await page.locator('.ais-cell').count()>0);
   assert.match(await page.innerText('#coverStatus'),/selected/);
   if(process.env.AIS_SCREEN)await page.screenshot({path:process.env.AIS_SCREEN+'cover'+mobile+'.png'});
   await page.selectOption('#coverRegion','west');
   await page.selectOption('#coverRegion','all');
   assert.ok(await page.locator('.ais-cell').count()>0);
   await page.click('#coverClose');
   assert.equal(await page.locator('.civil-ais-point').count(),total);
   if(mobile)await page.tap('#mobileIntel');
   if(!process.env.AIS_FILE){
     await page.click('#coverRows button:first-child');
     assert.match(await page.innerText('#coverStatus'),/Unknown/);
     assert.equal(await page.locator('.ais-cell').count(),0);
     if(mobile)await page.tap('#mobileIntel');
   }
   await page.route('**/data/density-09.png',route=>route.abort());
   await page.click('#densityShow');
   await page.waitForFunction(()=>document.querySelector('#densityTitle').textContent.includes('Map unavailable'));
   assert.equal(await page.locator('.ais-density').count(),0);
   assert.equal(await page.locator('.civil-ais-point').count(),0);
   await page.click('#densityClose');
   assert.equal(await page.locator('.civil-ais-point').count(),total);
   await page.unroute('**/data/density-09.png');
   if(mobile)await page.tap('#mobileIntel');
   for(const [area,type] of [['west','09'],['sound','08'],['baltic','01'],['north','10']]){
     await page.selectOption('#densityRegion',area);
     await page.selectOption('#densityType',type);
     await page.click('#densityShow');
     await page.waitForFunction(()=>document.querySelector('.ais-density')?.naturalWidth===1600);
     assert.match(await page.innerText('#densityTitle'),/Historical · 2023/);
     assert.equal(await page.locator('.civil-ais-point').count(),0);
     assert.equal(await page.locator('.ais-density').count(),1);
     if(process.env.AIS_SCREEN&&area==='sound')await page.screenshot({path:process.env.AIS_SCREEN+'map'+mobile+'.png'});
     if(area==='sound'){
       await page.selectOption('#densityCompare','09');
       await page.waitForFunction(()=>document.querySelector('#densityTitle').textContent==='Historical · 2023 · Cargo');
       await page.locator('#densityOpacity').fill('45');
       assert.equal(await page.locator('.ais-density').evaluate(el=>el.style.opacity),'0.45');
     }
     await page.click('#densityClose');
     assert.equal(await page.locator('.civil-ais-point').count(),total);
     if(mobile)await page.tap('#mobileIntel');
   }
   await page.click('#coverAll');
   assert.equal(reads,1);
   await page.evaluate(()=>{const t=Date.now();Date.now=()=>t+2000000;document.dispatchEvent(new Event('visibilitychange'));});
   await page.waitForFunction(()=>document.querySelector('#civilState').textContent==='Stale cache');
   assert.equal(await page.locator('.civil-ais-point').count(),0);
   assert.equal(await page.textContent('#civilCount'),'—');
   assert.equal(await page.locator('.ais-cell').count(),0);
   assert.match(await page.innerText('#coverStatus'),/Unknown/);
   assert.deepEqual(errors,[]);assert.deepEqual(other,[]);
   console.log(mobile?'Pixel 7 AIS passed':'Desktop AIS passed',total);
   await page.close();
  }
 }finally{await browser.close();}
})();
