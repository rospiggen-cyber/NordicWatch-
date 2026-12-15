// Local static build only. Exercise a real service worker with a previous cache.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const dir=path.resolve(process.argv[2]);
const csp=fs.readFileSync(path.join(dir,'_headers'),'utf8').match(/Content-Security-Policy: (.+)/)[1];
const types={'.html':'text/html','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.json':'application/json'};
const server=require('node:http').createServer((req,res)=>{
  const name=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';
  const file=path.resolve(dir,name);
  if(name==='probe'){res.setHeader('content-type','text/html');return res.end('probe');}
  if(!file.startsWith(dir+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.statusCode=404;return res.end();}
  res.setHeader('cache-control','no-store');
  res.setHeader('content-security-policy',csp);
  res.setHeader('content-type',types[path.extname(name)]||'application/octet-stream');
  res.end(fs.readFileSync(file));
});
server.listen(0,'127.0.0.1',async()=>{
  let browser;
  try{
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
    const p=await browser.newPage();
    const origin='http://127.0.0.1:'+server.address().port;
    await p.context().route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    p.setDefaultTimeout(10000);
    await p.goto(origin+'/probe');
    await p.evaluate(async()=>{
      localStorage.setItem('nw.staging.briefs.v1','[]');
      const old=await caches.open('nordicwatch-staging-dashboard1-old');
      await old.put('/',new Response('Previous release'));
      await navigator.serviceWorker.register('/sw.js');
    });
    await p.waitForFunction(()=>navigator.serviceWorker.controller);
    const keys=await p.evaluate(()=>caches.keys());
    assert.equal(keys.length,1);
    assert(keys[0].includes(JSON.parse(fs.readFileSync(path.join(dir,'version.json'))).commit));
    await p.evaluate(async()=>{
      await fetch('/staging-dashboard.js?sample=unused');
      await fetch('/missing.js');
    });
    await p.context().setOffline(true);
    const result=await p.evaluate(async()=>{
      const keys=await (await caches.open((await caches.keys())[0])).keys();
      return {unexpected:keys.some(k=>k.url.includes('?sample=')||k.url.endsWith('missing.js')),
        missing:await fetch('/missing.js').then(()=>false,()=>true),
        script:(await (await fetch('/staging-dashboard.js')).text()).includes('NWDashboard')};
    });
    assert.deepEqual(result,{unexpected:false,missing:true,script:true});
    await p.goto(origin+'/');
    await p.waitForFunction(()=>window.NWBrief&&window.NWDashboard);
    await p.click('#showDashboard');
    assert.match(await p.innerText('#briefTitle'),/Executive Dashboard/);
    assert.equal(await p.evaluate(()=>localStorage.getItem('nw.staging.briefs.v1')),'[]');
    console.log('Offline upgrade, CSP, dashboard, cache scope and archive retention passed');
  }finally{await browser?.close();server.close();}
});
