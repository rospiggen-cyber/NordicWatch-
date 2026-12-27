// Local browser smoke test. Does not use real signing credentials or contact a push provider.
// Run with Playwright available: node --test tests/news-test-push.browser.cjs
const test=require('node:test');
const assert=require('node:assert/strict');
const {existsSync}=require('node:fs');
const {createServer}=require('node:http');
const {randomBytes}=require('node:crypto');
const {chromium}=require('playwright');

test('mobile owner test UI saves preferences and previews without transport',async()=>{
  const {default:beta,TesterDirectory}=await import('../cloudflare/beta-staging.mjs');
  const fake=require('./helpers/beta-directory.cjs');
  const origin='https://nordicwatch-staging-51.rospiggen.workers.dev';
  const env={TESTERS:fake(TesterDirectory),BETA_OWNER:randomBytes(32).toString('hex'),
    LOGIN_LIMIT:{limit:async()=>({success:true})}};
  const body=new URLSearchParams({code:env.BETA_OWNER}).toString();
  const login=await beta.fetch(new Request(origin+'/beta/login',{method:'POST',body,headers:{
    origin,'content-type':'application/x-www-form-urlencoded','content-length':String(body.length)}}),env);
  assert.equal(login.status,303);
  const cookie=login.headers.get('set-cookie').split(';')[0];
  // The local harness supplies a valid owner session. Authentication is tested
  // independently by the server integration suite.
  const server=createServer(async(req,res)=>{
    try{
      const chunks=[];for await(const chunk of req)chunks.push(chunk);
      const payload=Buffer.concat(chunks);
      const r=await beta.fetch(new Request(origin+req.url,{method:req.method,
        headers:{cookie,origin,'content-type':req.headers['content-type']||''},
        ...(req.method==='POST'?{body:payload}:{})}),env);
      res.writeHead(r.status,Object.fromEntries(r.headers));
      res.end(Buffer.from(await r.arrayBuffer()));
    }catch{res.writeHead(500);res.end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try{
    const executablePath=process.env.NW_CHROMIUM_PATH||(!existsSync(chromium.executablePath())&&existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined);
    browser=await chromium.launch({executablePath,headless:true,args:['--no-sandbox']});
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,permissions:['notifications']});
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    const response=await page.goto('http://127.0.0.1:'+server.address().port+'/beta/news-alerts-test/');
    assert.equal(response.status(),200);
    await page.waitForFunction(()=>!document.querySelector('#save').disabled);
    assert.equal(await page.locator('#opt-in').isChecked(),false);
    assert.equal(await page.locator('#send').isDisabled(),true);
    assert.match(await page.locator('#transport').innerText(),/disabled/i);
    await page.locator('#opt-in').check();
    await page.locator('#save').click();
    await page.waitForFunction(()=>document.querySelector('#result').textContent.includes('preferences saved'));
    await page.waitForFunction(()=>!document.querySelector('#local').disabled);
    assert.match(await page.locator('#worker-status').innerText(),/active/);
    assert.match(await page.locator('#rate-status').innerText(),/5 \/ 5 remaining/);
    await page.locator('#local').click();
    await page.waitForFunction(()=>document.querySelector('#local-result').textContent.includes('Local notification API completed'));
    assert.match(await page.locator('#local-result').innerText(),/receipt is not verified/);
    assert.match(await page.locator('#rate-status').innerText(),/5 \/ 5 remaining/);
    assert.equal(await page.locator('#send').isDisabled(),true);
    await page.locator('#preview').click();
    await page.waitForFunction(()=>document.querySelector('#decision').textContent.includes('TEST · NordicWatch NEW'));
    assert.match(await page.locator('#decision').innerText(),/DRY RUN, no delivery/);
    await page.getByText('Regions',{exact:true}).click();
    await page.locator('input[name=regions][value=FIN]').uncheck();
    await page.locator('input[name=regions][value=SWE]').check();
    await page.locator('#save').click();
    await page.locator('#preview').click();
    await page.waitForFunction(()=>document.querySelector('#decision').textContent.includes('PREFERENCES'));
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await page.reload();
    await page.waitForFunction(()=>!document.querySelector('#save').disabled);
    assert.equal(await page.locator('input[name=regions][value=SWE]').isChecked(),true);
    await page.locator('#remove').click();
    await page.waitForFunction(()=>document.querySelector('#result').textContent.includes('opt-in disabled'));
    assert.equal(await page.locator('#opt-in').isChecked(),false);
    assert.equal(await page.locator('#send').isDisabled(),true);
    assert.deepEqual(errors,[]);
  }finally{
    if(browser)await browser.close();
    await new Promise(resolve=>server.close(resolve));
  }
});
