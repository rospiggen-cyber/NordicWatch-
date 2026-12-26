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
    await p.waitForFunction(async()=>!(await caches.keys()).length&&!(await navigator.serviceWorker.getRegistrations()).length);
    assert.equal(await p.evaluate(()=>localStorage.getItem('nw.staging.briefs.v1')),'[]');
    await p.context().setOffline(true);
    assert.equal(await p.evaluate(()=>fetch('/').then(()=>true,()=>false)),false);
    console.log('Staging shell retired, offline navigation denied and local settings retained');
  }finally{await browser?.close();server.close();}
});
