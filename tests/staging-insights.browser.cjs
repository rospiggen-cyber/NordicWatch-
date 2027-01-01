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
   const body=()=>page.innerText('#briefContent');
   assert.match(await body(),/Insufficient data/);
   assert.equal(await read(),null);
   await click('#briefClose');
   await page.evaluate(()=>{
     const now=Date.now();
     for(let i=7;i>=0;i--){
       const t=now-i*86400000;
       const articles=Array.from({length:i?2:6},(_,n)=>({id:String(n),title:'Bulletin '+n,url:'https://example.org/item',
         timestampSource:'publishedAt',articlePublishedAt:new Date(t-60000).toISOString(),risk:{why:['temporal relevance (80)']}}));
       NWBrief.present({snapshot:{t,kind:'morning'},newsCoverage:{status:'SUFFICIENT'},news:{articles}},{build:'Fixture'});
     }
   });
   const saved=await read();
   await click('.br-actions button:nth-child(2)');
   assert.match(await body(),/Unusual record count/);
   assert.match(await body(),/Absolute change 4 ≥ threshold 2/);
   assert.equal(await page.locator('.ins-chart span').count(),8);
   if(process.env.NW_INS_OUT)await page.screenshot({path:process.env.NW_INS_OUT+mobile+'.png'});
   await click('.ins-windows button:last-child');
   assert.match(await body(),/Insufficient data/);
   assert.equal(await page.locator('.ins-chart .gap').count(),23);
   assert(await page.locator('#briefDrawer .sheet').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
   await click('.ins-windows button:first-child');
   assert.match(await body(),/No deviation test/);
   await click('.ins-details summary');await click('.ins-details button');
   assert.match(await body(),/Historical snapshot/);
   await click('.br-actions button:nth-child(2)');
   assert.match(await body(),/6 \/ 7 comparable days/);
   await page.keyboard.press('Escape');
   assert.deepEqual(await read(),saved);
   assert.deepEqual(errors,[]);
   console.log(mobile?'Pixel 7 Insights passed':'Desktop Insights passed');
   await page.close();
  }
 }finally{await browser.close();}
})();
