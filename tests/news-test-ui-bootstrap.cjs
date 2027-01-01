// Execute the served client in a separate realm with no Worker/bundler globals.
// --bundle repeats the test after the same esbuild keepNames transform that
// Wrangler uses, catching the production-only function.toString regression.
const assert=require('node:assert/strict');
const {runInNewContext}=require('node:vm');
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const source=resolve(__dirname,'../cloudflare/news-test-ui.mjs');
const prefs={optedIn:false,regions:['FIN'],categories:['MISSILE_INCIDENT'],minimumPriority:'HIGH'};
const rate={remaining:5,limit:5,blocked:false,reason:null,availableAt:null,resetAt:'2026-12-28T00:00:00.000Z'};
const ids=['result','save','preview','enable','send','remove','opt-in','priority','transport','news-settings',
  'permission-status','worker-status','subscription-status','rate-status','refresh','local','local-result','server-result'];
const waitForTasks=()=>new Promise(resolve=>setImmediate(resolve));

async function exercise(script,fail=false){
  const nodes=Object.fromEntries(ids.map(id=>[id,{disabled:true,textContent:''}]));
  nodes.transport.textContent='Loading test configuration…';
  const lists={regions:[{value:'FIN'},{value:'SWE'}],categories:[{value:'MISSILE_INCIDENT'}]};
  const calls=[];
  const context={document:{getElementById:id=>nodes[id],querySelectorAll:selector=>lists[selector.match(/name="([^"]+)"/)[1]]},
    navigator:{serviceWorker:{getRegistration:async()=>null}},window:{PushManager:{},Notification:{permission:'default'}},
    fetch:async(path,options)=>{
      calls.push({path,options});
      if(fail)throw Error('SYNTHETIC_OFFLINE');
      return {ok:true,json:async()=>({prefs,rate,transportEnabled:true,publicKey:'test-only'})};
    }};
  runInNewContext(script,context,{timeout:1000});
  await waitForTasks();
  assert.equal(calls.length,1);
  assert.equal(calls[0].path,'/beta/news-alerts-test/api');
  assert.equal(calls[0].options.cache,'no-store');
  assert.equal(nodes.send.disabled,true);
  assert.equal(nodes.enable.disabled,true);
  if(fail){
    assert.match(nodes.transport.textContent,/configuration unavailable/i);
    assert.match(nodes.result.textContent,/SYNTHETIC_OFFLINE/);
    assert.equal(nodes.save.disabled,true);
    assert.equal(nodes.preview.disabled,true);
  }else{
    assert.equal(nodes.transport.textContent,'Save opt-in to enable a device.');
    assert.equal(nodes.save.disabled,false);
    assert.equal(nodes.preview.disabled,false);
    assert.equal(nodes['opt-in'].checked,false);
    assert.equal(nodes.priority.value,'HIGH');
    assert.equal(lists.regions[0].checked,true);
    assert.equal(lists.regions[1].checked,false);
    assert.equal(lists.categories[0].checked,true);
  }
}

async function exerciseDiagnostics(script){
  const nodes=Object.fromEntries(ids.map(id=>[id,{disabled:true,textContent:''}]));
  const calls=[],notices=[];
  let allowed='granted',enabled=false;
  let quota={...rate,remaining:0,blocked:true,reason:'DAILY_LIMIT',availableAt:rate.resetAt};
  const sub={endpoint:'https://example.test/never-sent',options:{applicationServerKey:new Uint8Array([4]).buffer}};
  const reg={active:{},scope:'https://example.test/beta/news-alerts-test/',pushManager:{getSubscription:async()=>sub},
    showNotification:async(...args)=>notices.push(args)};
  const notification={get permission(){return allowed;},requestPermission:async()=>allowed};
  const context={document:{getElementById:id=>nodes[id],querySelectorAll:()=>[]},
    navigator:{serviceWorker:{getRegistration:async()=>reg}},window:{PushManager:{},Notification:notification},
    URL,atob,fetch:async(path,options)=>{
      calls.push({path,options});
      if(options.method==='POST'){
        assert.equal(JSON.parse(options.body).action,'send-test');
        return {ok:true,json:async()=>({status:'PROVIDER_REJECTED',httpStatus:403,rate:{...rate,remaining:4,blocked:true,reason:'MINUTE_COOLDOWN',availableAt:'2026-12-27T15:00:00.000Z'}})};
      }
      return {ok:true,json:async()=>({prefs:{...prefs,optedIn:true},rate:quota,transportEnabled:enabled,publicKey:enabled?'BA':null})};
    }};
  runInNewContext(script,context,{timeout:1000});await waitForTasks();
  assert.match(nodes['rate-status'].textContent,/0 \/ 5 remaining.*Daily limit reached/);
  assert.equal(nodes.local.disabled,false);assert.equal(nodes.send.disabled,true);
  await nodes.local.onclick();
  assert.equal(calls.length,1);assert.equal(notices.length,1);
  assert.match(notices[0][0],/TEST.*local/);assert.match(nodes['local-result'].textContent,/receipt is not verified/);
  allowed='denied';await nodes.local.onclick();
  assert.match(nodes['local-result'].textContent,/NOTIFICATION_PERMISSION_NOT_GRANTED/);assert.equal(notices.length,1);
  enabled=true;quota=rate;await nodes.refresh.onclick();
  assert.match(nodes['permission-status'].textContent,/denied/);assert.equal(nodes.send.disabled,true);
  allowed='granted';await nodes.refresh.onclick();assert.equal(nodes.send.disabled,false);
  await nodes.send.onclick();assert.match(nodes['server-result'].textContent,/Provider rejected.*HTTP 403/);
  assert.match(nodes['rate-status'].textContent,/4 \/ 5 remaining.*Minute cooldown/);assert.equal(nodes.send.disabled,true);
}

(async()=>{
  const direct=await import(pathToFileURL(source).href);
  await exercise(direct.newsTestScript);
  await exercise(direct.newsTestScript,true);
  await exerciseDiagnostics(direct.newsTestScript);
  if(process.argv.includes('--bundle')){
    const {build}=require('esbuild');
    const result=await build({entryPoints:[source],bundle:true,format:'esm',platform:'neutral',keepNames:true,write:false});
    const bundled=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64'));
    await exercise(bundled.newsTestScript);
    await exercise(bundled.newsTestScript,true);
    await exerciseDiagnostics(bundled.newsTestScript);
  }
  console.log('News test bootstrap passed'+(process.argv.includes('--bundle')?' (source and keepNames bundle)':' (source)'));
})().catch(err=>{console.error(err);process.exitCode=1;});
