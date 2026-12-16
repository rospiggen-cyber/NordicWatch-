const {chromium,devices}=require('playwright');
const {randomBytes}=require('crypto');
const origin='https://staging.invalid',target='https://nordicwatch-staging-51.rospiggen.workers.dev';
(async()=>{
 const beta=(await import('../cloudflare/beta-staging.mjs')).default;
 const env={BETA_OWNER:randomBytes(32).toString('hex'),LOGIN_LIMIT:{limit:async()=>({success:true})},ASSETS:{fetch:async()=>new Response('ok',{headers:{'content-type':'text/html'}})}};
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
 await p.click('button:has-text("Sign out")');
 await p.waitForURL(origin+'/beta/login');
 console.log('Isolated login, invitation and logout',mobile?'mobile':'desktop','passed');
 await p.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.log(e.name,e.stack.split('\n').at(-1).slice(-65));process.exitCode=1});
