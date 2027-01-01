import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from '../cloudflare/public-beta/node_modules/playwright-core/index.mjs';
import {createGateway} from '../cloudflare/public-beta/gateway.mjs';
import {accountPage} from '../cloudflare/public-beta/pages.mjs';

test('Chromium completes logout with strict form-action via explicit navigation',async()=>{
  const origin='https://beta.example.test',issuer='https://tenant.example.test/';
  const target=new URL('v2/logout',issuer);
  target.search=new URLSearchParams({client_id:'synthetic-client',returnTo:origin+'/'}).toString();
  const env={PUBLIC_ORIGIN:origin,IDENTITY_ISSUER:issuer,BETA_GATEWAY_ENABLED:'1',IDENTITY_ROUTES_ENABLED:'1',
    IDENTITY:{fetch:async r=>{assert.equal(r.method,'POST');assert.equal(r.headers.get('origin'),origin);return new Response(null,{status:303,headers:{location:target.href}})}}};
  const gateway=createGateway();
  const browser=await chromium.launch({...(process.env.NW_CHROMIUM_PATH?{executablePath:process.env.NW_CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});
  try{
    const page=await browser.newPage();const violations=[];let providerVisits=0;
    page.on('console',m=>{if(/violates.*Content Security Policy|form-action.*blocked/i.test(m.text()))violations.push(m.text())});
    await page.route('**/*',async route=>{
      const req=route.request(),u=new URL(req.url());
      if(u.origin===origin&&u.pathname==='/beta/welcome'){
        return route.fulfill({status:200,contentType:'text/html',headers:{'content-security-policy':"default-src 'none'; style-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"},body:accountPage(null,null,false)});
      }
      if(u.origin===origin){
        const headers=await req.allHeaders();
        const response=await gateway.fetch(new Request(req.url(),{method:req.method(),headers}),env);
        return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
      }
      if(u.href===target.href){providerVisits++;return route.fulfill({status:200,contentType:'text/html',body:'<h1>Synthetic IdP logout reached</h1>'})}
      return route.abort();
    });
    await page.goto(origin+'/beta/welcome');await page.getByRole('button',{name:'Sign out'}).click();
    await page.getByRole('heading',{name:'Finish signing out.'}).waitFor();
    assert.equal(new URL(page.url()).origin,origin);assert.equal(providerVisits,0);
    await page.getByRole('link',{name:'Complete sign out'}).click();
    await page.getByRole('heading',{name:'Synthetic IdP logout reached'}).waitFor();
    assert.equal(page.url(),target.href);assert.equal(providerVisits,1);assert.deepEqual(violations,[]);
  }finally{await browser.close()}
});
