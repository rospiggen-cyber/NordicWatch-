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
   const menu=async selector=>{
     if(mobile)await click('#showReports');
     await click(selector);
   };
   const key='nw.staging.briefs.v1';
   const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
   await menu('#showInsights');
   const geo=()=>page.getByRole('button',{name:'Geographic Insights'}).click();
   await geo();
   await page.getByText('Insufficient data for comparison').waitFor();
   await page.getByRole('button',{name:'Saved briefs'}).click();
   assert.match(await page.innerText('#briefContent'),/Insufficient data/);
   assert.equal(await read(),null);
   await click('#briefClose');
   await page.evaluate(()=>{
     const now=Date.now();
     for(let i=3;i>=0;i--){
       const t=now-i*86400000;
       const articles=['Sweden and Finland sign education agreement','Norway and Iceland launch cultural exchange',
         'Estonia hosts public exhibition','Sweden adds rail services','Denmark hosts design festival',
         'Sweden publishes census update','Latvia hosts book fair'].slice(0,i?3:7).map((title,n)=>({
         id:String(n),title,url:'https://example.org/item?token=hidden',
         timestampSource:'publishedAt',articlePublishedAt:new Date(t-60000).toISOString(),risk:{why:['temporal relevance (80)']}}));
       NWBrief.present({snapshot:{t,kind:'morning'},newsCoverage:{status:'SUFFICIENT'},news:{articles}},{build:'Fixture'});
     }
   });
   const saved=await read();
   await geo();
   await page.getByRole('button',{name:'Saved briefs'}).click();
   await click('.geo-map [data-id=SWE] text');
   const body=()=>page.innerText('.geo-detail');
   assert.match(await body(),/\+2/);
   assert.doesNotMatch(await body(),/hidden/);
   if(process.env.NW_GEO_OUT)await page.screenshot({path:process.env.NW_GEO_OUT+mobile+'.png'});
   await click('.geo-grid .geo-mode button:nth-child(2)');
   assert.equal(await page.textContent('.geo-map [data-id=SWE] text'),'SWE +2');
   assert.equal(await page.textContent('.geo-map [data-id=DNK] text'),'DNK —');
   await click('.geo-keys [data-id=LTU]');
   assert.match(await body(),/No eligible mention/);
   await click('.geo-controls button:first-child');
   await click('.geo-keys [data-id=SWE]');
   assert.doesNotMatch(await body(),/census/);
   await page.locator('.geo-controls input').press('Home');
   assert.match(await body(),/No earlier matching brief/);
   await page.locator('.geo-controls input').press('End');
   assert.match(await body(),/census/);
   for(const width of mobile?[320,390,740]:[741,850,1440]){
     await page.setViewportSize({width,height:800});
     assert(await page.locator('#briefDrawer .sheet').evaluate(el=>el.scrollWidth<=el.clientWidth+1),String(width));
   }
   await click('.geo-detail details[open] button');
   assert.match(await page.innerText('#briefContent'),/Historical snapshot/);
   assert.deepEqual(await read(),saved);
   assert.deepEqual(errors,[]);
   console.log(mobile?'Pixel 7 Geographic passed':'Desktop Geographic passed');
   await page.route('**/publications',route=>{
     const success=Date.now()-10000;
     const sources={};
     for(const [key,id] of Object.entries({se:'HE111',prop:'HE031',eu:'ip_26_1',no:'123',council:'2025/01/01/example'})){
       sources[key]={success,status:'OK',count:1,stale:false,rows:[{id,title:'Finland and Suomi',date:key==='eu'?'2025-01-01T00:00:00.000Z':'2025-01-01'}]};
     }
     const regional={SWE:{success,status:'OK',count:2,rows:[
       {url:'https://www.svt.se/nyheter/example',at:success,tags:['Cyber security'],mentions:['FIN']},
       {url:'https://www.svt.se/nyheter/other',at:success,tags:[],mentions:[]}
     ]}};
     return route.fulfill({json:{stage:'evidence-staging',sources,regional},headers:{'access-control-allow-origin':origin}});
   });
   await page.reload();await menu('#showInsights');await geo();
   await page.getByText('SWE 1',{exact:true}).waitFor();
   assert.match(await body(),/Cyber security/);
   await click('[data-scope=coverage]');
   assert.equal(await page.textContent('.geo-map [data-id=SWE] text'),'SWE 2');
   await click('[data-scope=mentions]');
   assert.equal(await page.textContent('.geo-map [data-id=FIN] text'),'FIN ≥1');
   await click('[data-scope=official]');
   await page.getByText('FIN 5',{exact:true}).waitFor();
   assert.equal(await page.locator('.geo-detail a').count(),5);
   assert.equal(await page.textContent('.geo-map [data-id=SWE] text'),'SWE 0');
   await page.getByRole('button',{name:'90 days',exact:true}).click();
   assert.match(await body(),/90 UTC days/);
   assert.deepEqual(errors,[]);
   await page.close();
  }
 }finally{await browser.close();}
})();
