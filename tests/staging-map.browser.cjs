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
   const stamp=Date.now();
   let step=0;
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',route=>{
     const u=new URL(route.request().url());
     if(u.pathname==='/mil'){
       const age=step===0?300:0;
       return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{
         source:'adsb.lol',live:false,observation:'DELAYED_CACHED_PUBLIC_ADSB',synthetic:step===2,
         snapshotAt:new Date(stamp-age*1000).toISOString(),snapshotAgeSeconds:age,
         ac:[{hex:'abc123',lat:59,lon:18+step,seen_pos:age,dbFlags:1,flight:'TEST01',t:'P8'}]
       }});
     }
     if(u.origin!==origin)return route.abort();
     const file=path.join(dir,u.pathname==='/'?'index.html':u.pathname);
     if(!file.startsWith(dir+path.sep)||!fs.existsSync(file))return route.abort();
     return route.fulfill({path:file,headers:{'content-security-policy':csp}});
   });
   await page.goto(origin+'/');
   const click=selector=>mobile?page.tap(selector):page.click(selector);
   const fit=async()=>{
     await page.waitForFunction(()=>map.getSize().y===document.querySelector('#map').clientHeight);
     assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&
       document.querySelector('.leaflet-control-zoom-out').getBoundingClientRect().bottom<=innerHeight));
   };
   await fit();
   const start=await page.evaluate(()=>[map.getCenter(),map.getZoom()]);
   const seal=page.locator('.royal-seal');
   await page.evaluate(()=>map.setView([59.758,18.705],9,{animate:false}));
   assert.equal(await seal.count(),0);
   await page.evaluate(()=>map.setZoom(10,{animate:false}));
   assert.equal(await seal.count(),1);
   assert.equal(await page.getAttribute('#royal-portrait img','src'),null);
   await click('.royal-seal');
   await page.waitForFunction(()=>document.querySelector('#royal-portrait[open] img')?.naturalWidth>0);
   await click('#royal-portrait button');
   assert.equal(await page.isVisible('#royal-portrait'),false);
   await page.evaluate(()=>map.setView([57,13],10,{animate:false}));
   assert.equal(await seal.count(),0);
   await page.evaluate(([pos,z])=>map.setView(pos,z,{animate:false}),start);
   await page.waitForFunction(()=>airFeedStatus==='AVAILABLE');
   if(!await page.isVisible('#patternLabels'))await click('#layersToggle');
   const trail='[data-l="trails"]';
   await click(trail);
   assert.equal(await page.inputValue('#trailWindow'),'10');
   await page.evaluate(()=>loadMilitary());
   assert.equal(await page.evaluate(()=>G.trails.getLayers().length),0);
   step=1;
   await page.evaluate(()=>loadMilitary());
   assert.match(await page.textContent('#trailNote'),/1 trail/);
   await click('#patternLabels');
   assert.match(await page.textContent('.trail-label'),/Position changed.*2 fixes/);
   await click(trail);
   assert.equal(await page.isChecked('#patternLabels'),false);
   assert.equal(await page.inputValue('#trailWindow'),'0');
   await click('#patternLabels');
   assert.equal(await page.isChecked(trail),true);
   step=2;
   await page.evaluate(()=>loadMilitary());
   assert.match(await page.textContent('#trailNote'),/Waiting for fresh/);
   await page.selectOption('#trailWindow','0');
   await click('#layersClose');
   await page.locator('#tileStatus').waitFor({state:'visible'});
   await click('#mapLegend');
   assert.match(await page.innerText('#legendPane'),/synthetic/);
   await click('#closeView');
   await click('#mapExpand');
   await page.waitForFunction(()=>map.getSize().y===innerHeight);
   await page.keyboard.press('Escape');
   await fit();
   await page.evaluate(()=>map.setView([58,16],6,{animate:false}));
   await click('#mapViews');
   await page.fill('#viewName','Example <b>view</b>');
   await click('#saveView');
   assert.equal(await page.locator('#savedViews b').count(),0);
   await page.selectOption('#opacityLayer','infra');
   await page.locator('#mapAlpha').fill('40');
   assert.equal(await page.evaluate(()=>G.infra.getLayers()[0].getElement().style.opacity),'0.4');
   await click('#mapHome');
   assert.equal(await page.evaluate(()=>map.getZoom()),4);
   await page.reload();
   await click('#mapViews');
   await click('#savedViews button:first-child');
   assert.equal(await page.evaluate(()=>map.getZoom()),6);
   await click('#mapViews');
   await click('#savedViews button:last-child');
   assert.equal(await page.locator('#savedViews button').count(),0);
   await click('#closeView');
   if(mobile){
     await click('#showReports');await click('#morningBrief');
     await page.locator('#briefDrawer').waitFor({state:'visible'});await click('#briefClose');
     await click('#mobileIntel');await click('#ccStatus');await click('#ccReturn');await click('#mobileIntelClose');
     await click('#mobileIntel');
     const handle=await page.locator('.mobile-sheet-head').boundingBox();
     const cdp=await page.context().newCDPSession(page);
     for(const [type,dy] of [['touchStart',0],['touchMove',80],['touchEnd',80]]){
       await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:handle.x+45,y:handle.y+20+dy}]});
     }
     await page.locator('#mobileIntelPanel').waitFor({state:'hidden'});
     await cdp.detach();
     for(const [width,height] of [[320,568],[844,390],[932,430],[390,844]]){
       await page.setViewportSize({width,height});
       await page.waitForFunction(w=>innerWidth===w&&(document.querySelector('#mapDock').parentNode===document.body)===(w<=850),width);
       await fit();
       console.log('Viewport',width,height);
       await click('#layersToggle');await click('#layersClose');
       await click('#mapExpand');await click('#mapExpand');
       if(width<=850){
         await click('#showReports');await click('#showReports');
         assert.equal(await page.isVisible('.brief-actions'),false);
       }
     }
   }
   await page.evaluate(()=>{Storage.prototype.setItem=()=>{throw new Error('test quota');};});
   await click('#mapViews');await page.fill('#viewName','Local only');await click('#saveView');
   assert.match(await page.innerText('#viewMessage'),/this tab only/);
   await click('#closeView');
   assert.deepEqual(errors,[]);
   console.log(mobile?'Mobile + rotation passed':'Desktop passed');
   await page.close();
  }
 }finally{await browser.close();}
})();
