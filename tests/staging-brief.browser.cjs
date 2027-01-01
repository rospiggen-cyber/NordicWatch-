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
   let reads=0;
   await page.route('**/*',route=>{
     const u=new URL(route.request().url());
     if(u.pathname==='/beta/disruption-summary')return route.fulfill({json:{
       statusData:'OK',good:Date.now()-1000,europe:[{status:'OK'},{status:'RATE_LIMITED'}],
       views:{Europe30:{total:null}}
     }});
     if(u.pathname==='/publications'){
       reads++;
       const success=Date.now()-60000;
       const item=(n,tags,at=success)=>({url:'https://www.svt.se/nyheter/'+n,tags,mentions:[],at});
       const rows=[item(1,['Defence']),item('microsoft-vulnerability',['Cyber security'],success-60000),item(1,['Defence']),
         item(3,[]),item(4,['Defence'],success-86400000)];
       const regional={SWE:{success,status:'OK',count:rows.length,rows},
         FIN:{success,status:'OK',count:0,rows:[]},NOR:{success:success-7200000,status:'OK',count:0,rows:[]}};
       return route.fulfill({json:{stage:'evidence-staging',sources:{},regional},headers:{'access-control-allow-origin':origin}});
     }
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
   await menu('#reportArchive');
   assert.match(await page.innerText('#briefContent'),/No briefs saved/);
   await click('#briefClose');
   await menu('#morningBrief');
   await page.locator('.mb-press-grid').first().waitFor();
   if(await page.locator('#didmContext').count()){
     await page.getByText('No publishable reviewed total.',{exact:false}).first().waitFor();
     assert.match(await page.innerText('#briefContent'),/European feeds current: 1\/2/);
   }
   assert.equal(reads,1);
   assert.equal(await page.locator('.mb-press [data-country]').count(),8);
   assert.match(await page.innerText('.mb-press [data-country=SWE]'),/Sweden · 2.*Defence/s);
   assert.match(await page.innerText('.mb-press [data-country=FIN]'),/Finland · 0.*No topic match/s);
   assert.match(await page.innerText('.mb-press [data-country=NOR]'),/Feed unavailable/);
   assert.equal(await page.locator('.mb-press a:visible').count(),1);
   await click('.mb-press button');
   assert.equal(await page.locator('.mb-press a:visible').count(),2);
   assert.match(await page.innerText('.mb-extra'),/Microsoft, Vulnerabilities/);
   await click('.mb-press button');
   await page.emulateMedia({media:'print'});
   assert.equal(await page.locator('.mb-press a:visible').count(),2);
   await page.emulateMedia({media:'screen'});
   assert.match(await page.innerText('#briefContent'),/first snapshot/);
   assert.match(await page.innerText('#briefContent'),/no current verified snapshot/);
   for(const label of ['Executive Summary','Key Developments','Air & Maritime Activity','Regional Overview','News & Official Reports','Data Quality'])
     assert.ok((await page.innerText('#briefContent')).includes(label));
   assert.equal(await page.locator('#briefContent .mb-panel svg').count(),1);
   assert.match(await page.innerText('#briefContent'),/AIS trend unavailable/);
   assert(await page.locator('#briefDrawer .sheet').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
   if(!mobile&&process.env.NW_BRIEF_OUT)await page.pdf({preferCSSPageSize:true,path:process.env.NW_BRIEF_OUT+'-morning.pdf'});
   await click('.mb-lang');
   assert.match(await page.innerText('#briefContent'),/Regionala nyheter · 2 strategiska/);
   assert.match(await page.innerText('#briefContent'),/Sammanfattning/);
   assert.match(await page.innerText('#briefContent'),/Mottagningen påverkar/);
   await click('.mb-lang');
   assert.match(await page.innerText('#briefContent'),/Executive Summary/);
   const original=(await read())[0];
   assert.equal(original.kind,'morning');
   if(process.env.NW_BRIEF_OUT)await page.screenshot({path:process.env.NW_BRIEF_OUT+mobile+'.png'});
   await click('#briefClose');
   await menu('#eveningBrief');
   assert.match(await page.innerText('#briefContent'),/no longer listed/);
   await click('#briefClose');await page.reload();
   await menu('#reportArchive');
   assert.equal(await page.locator('.br-entry').count(),2);
   await page.locator('.br-entry').last().click();
   assert.match(await page.innerText('#briefTitle'),/Morning/);
   assert.match(await page.innerText('#briefContent'),/Historical snapshot/);
   assert.equal(await page.locator('.mb-press').count(),0);
   assert.deepEqual((await read())[1],original);
   assert.equal((await read()).length,2);
   assert(await page.locator('#briefDrawer .sheet').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
   await page.evaluate(()=>{window.print=()=>window.printCalled=true;});
   await click('.br-actions button:last-child');assert(await page.evaluate(()=>window.printCalled));
   await click('#briefClose');
   await page.evaluate(()=>{
     const t=Date.now();
     const articles=Array.from({length:8},(_,i)=>({
       id:'fixture-'+i,title:'Regional bulletin '+(i+1),mock:i===7,url:'https://example.org/item?token=private',
       articlePublishedAt:new Date(t-2000).toISOString(),timestampSource:'publishedAt',risk:{why:['temporal relevance (80)']}
     }));
     NWBrief.present({snapshot:{kind:'evening',t},news:{articles}},{build:document.querySelector('#brandVersion').textContent});
   });
   assert.equal(await page.locator('.br-group article').count(),8);
   assert.doesNotMatch(await page.innerText('#briefContent'),/token=private/);
   if(!mobile){
     const pdf=await page.pdf({preferCSSPageSize:true,...(process.env.NW_BRIEF_OUT?{path:process.env.NW_BRIEF_OUT+'.pdf'}:{})});
     assert.equal(pdf.subarray(0,4).toString(),'%PDF');
   }
   await click('#briefClose');
   await page.evaluate(()=>{
     const t=Date.now();
     const developments=['ABC · Q15','DEF · Q16','GHI · @@@@@@@@'].map((title,i)=>({signal:{
       id:'local-'+i,title,domain:'AVIATION',source:'Public ADS-B',timestamp:t-85000000}}));
     NWBrief.present({snapshot:{kind:'morning',t},developments},{});
   });
   assert.equal(await page.locator('.mb-unknown tbody tr').count(),3);
   assert.match(await page.innerText('#briefContent'),/Unknown callsign/);
   assert.equal(await page.locator('.mb-unknown th').last().innerText(),'Report change');
   assert(await page.locator('#briefDrawer .sheet').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
   await click('#briefClose');
   await page.evaluate(()=>{
     for(let i=0;i<31;i++)NWBrief.present({snapshot:{kind:'morning',t:1700000000000+i}},{});
   });
   const capped=await read();
   assert.equal(capped.length,30);
   assert.equal(capped[29].at,1700000000001);
   await click('#briefClose');
   await page.evaluate(()=>{Storage.prototype.setItem=()=>{throw new Error('test quota');};});
   await menu('#morningBrief');
   assert.match(await page.innerText('#briefContent'),/tab only/);
   await page.keyboard.press('Escape');
   assert.equal(await page.isVisible('#briefDrawer'),false);
   assert.deepEqual(errors,[]);
   console.log(mobile?'Pixel 7 reports passed':'Desktop reports and print passed');
   await page.close();
  }
 }finally{await browser.close();}
})();
