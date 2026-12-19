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
     if(u.origin!==origin)return route.abort();
     const file=path.join(dir,u.pathname==='/'?'index.html':u.pathname);
     if(!file.startsWith(dir+path.sep)||!fs.existsSync(file))return route.abort();
     return route.fulfill({path:file,headers:{'content-security-policy':csp}});
   });
   await page.goto(origin+'/');
   const click=selector=>mobile?page.tap(selector):page.click(selector);
   await page.waitForFunction(()=>window.NWTrace&&document.querySelector('#adsbStagingCard .nw-trace'));
   if(mobile)await click('#mobileIntel');
   await click('#traceGuide summary');
   assert.match(await page.innerText('#traceGuide'),/insufficient/);
   await click('#adsbStagingCard .nw-trace summary');
   assert.match(await page.innerText('#adsbStagingCard .nw-trace'),/Unknown/);
   assert.equal(await page.locator('#adsbStagingCard .nw-trace dt').count(),5);
   await page.evaluate(()=>renderNews([{
     id:'example',title:'Example report',domain:'example.org',url:'https://example.org/report',
     articlePublishedAt:new Date(Date.now()-10000).toISOString(),timestampSource:'publishedAt',date:new Date(),
     risk:{score:1,sourceConfidence:'UNKNOWN',why:['temporal relevance (80)'],places:[],words:[]},temporal:{}
   }]));
   await click('#news .nw-trace summary');
   assert.match(await page.innerText('#news .nw-trace'),/Assessed[\s\S]*example.org[\s\S]*Publication/);
   if(mobile)await click('#mobileIntelClose');
   await page.evaluate(async()=>{
     await loadMaritimeMock();
     const example=G.vessels.getLayers().find(layer=>layer.getPopup()?.getContent().includes('TEST DATA'));
     if(!example)throw Error('Missing fixture');
     map.setView(example.getLatLng(),6,{animate:false});
     example.openPopup();
   });
   const trace=page.locator('.leaflet-popup .nw-trace');
   await trace.locator('summary').click();
   assert.match(await trace.innerText(),/Unknown[\s\S]*TEST DATA/);
   assert.equal(await trace.locator('dt').count(),5);
   assert(await trace.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
   await page.evaluate(()=>{map.closePopup();openScanCard({title:'Example',description:'Fixture',health:{},evidence:[
     {title:'Example',source:'Unknown',timestamp:Date.now(),domain:'AIS',id:'mock-record'}
   ]});});
   assert.match(await page.innerText('#explanationContent .nw-trace'),/TEST DATA/);
   assert.deepEqual(errors,[]);
   console.log(mobile?'Pixel 7 trace passed':'Desktop trace passed');
   await page.close();
  }
 }finally{await browser.close();}
})();
