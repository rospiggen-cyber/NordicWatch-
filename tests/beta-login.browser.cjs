const {chromium,devices}=require('playwright');
const {randomBytes}=require('crypto');
const origin='https://staging.invalid',target='https://nordicwatch-staging-51.rospiggen.workers.dev';
(async()=>{
 const {default:beta,TesterDirectory}=(await import('../cloudflare/beta-staging.mjs'));
 const env={TESTERS:require('./helpers/beta-directory.cjs')(TesterDirectory),BETA_OWNER:randomBytes(32).toString('hex'),LOGIN_LIMIT:{limit:async()=>({success:true})},ASSETS:{fetch:async()=>new Response('ok',{headers:{'content-type':'text/html'}})}};
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 try{
 for(const mobile of [false,true]){
 const p=await browser.newPage(mobile?devices['Pixel 7']:{});
 p.setDefaultTimeout(5000);
 await p.route('**/*',async r=>{
   const req=r.request(),url=req.url();
   if(!url.startsWith(origin+'/'))return r.abort();
   const headers=await req.allHeaders();
   const body=req.postData();
   if(headers.origin===origin)headers.origin=target; if(body)headers['content-length']=String(body.length);
   const res=await beta.fetch(new Request(url.replace(origin,target),{method:req.method(),headers,body}),env);
   await r.fulfill({status:res.status,body:await res.text(),headers:Object.fromEntries(res.headers)});
 });
 await p.goto(origin+'/beta/login');
 await p.fill('input',env.BETA_OWNER);
 await p.click('button');
 await p.waitForURL(origin+'/');
 await p.goto(origin+'/beta/account');
 await p.click('button:has-text("Show individual")');
 await p.waitForSelector('code');
 await p.click('a');
 const slot=mobile?'02':'01';
 const card=p.locator('#slot-'+slot);
 await card.locator('summary').first().click();
 await card.locator('[name=email]').fill('test'+slot+'@example.invalid');
 await card.locator('[value=assign]').click();
 await p.waitForSelector('a[href^="mailto:"]');
 if(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Invitation overflow');
 await p.click('a[href="/beta/account"]');
 await card.locator('[value=disable]').click();
 await card.getByText('Disabled',{exact:true}).waitFor();
 if(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Directory overflow');
 await p.click('button:has-text("Sign out")');
 await p.waitForURL(origin+'/beta/login');
 console.log('Isolated login, invitation and logout',mobile?'mobile':'desktop','passed');
 await p.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.log(e.name,e.stack.split('\n').at(-1).slice(-65));process.exitCode=1});
