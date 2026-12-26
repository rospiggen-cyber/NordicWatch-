// Execute the served client in a separate realm with no Worker/bundler globals.
// --bundle repeats the test after the same esbuild keepNames transform that
// Wrangler uses, catching the production-only function.toString regression.
const assert=require('node:assert/strict');
const {runInNewContext}=require('node:vm');
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const source=resolve(__dirname,'../cloudflare/news-test-ui.mjs');
const prefs={optedIn:false,regions:['FIN'],categories:['MISSILE_INCIDENT'],minimumPriority:'HIGH'};
const waitForTasks=()=>new Promise(resolve=>setImmediate(resolve));

async function exercise(script,fail=false){
  const ids=['result','save','preview','enable','send','remove','opt-in','priority','transport','news-settings'];
  const nodes=Object.fromEntries(ids.map(id=>[id,{disabled:true,textContent:''}]));
  nodes.transport.textContent='Loading test configuration…';
  const lists={regions:[{value:'FIN'},{value:'SWE'}],categories:[{value:'MISSILE_INCIDENT'}]};
  const calls=[];
  const context={document:{getElementById:id=>nodes[id],querySelectorAll:selector=>lists[selector.match(/name="([^"]+)"/)[1]]},
    navigator:{serviceWorker:{getRegistration:async()=>null}},window:{PushManager:{},Notification:{}},
    fetch:async(path,options)=>{
      calls.push({path,options});
      if(fail)throw Error('SYNTHETIC_OFFLINE');
      return {ok:true,json:async()=>({prefs,transportEnabled:true,publicKey:'test-only'})};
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

(async()=>{
  const direct=await import(pathToFileURL(source).href);
  await exercise(direct.newsTestScript);
  await exercise(direct.newsTestScript,true);
  if(process.argv.includes('--bundle')){
    const {build}=require('esbuild');
    const result=await build({entryPoints:[source],bundle:true,format:'esm',platform:'neutral',keepNames:true,write:false});
    const bundled=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64'));
    await exercise(bundled.newsTestScript);
    await exercise(bundled.newsTestScript,true);
  }
  console.log('News test bootstrap passed'+(process.argv.includes('--bundle')?' (source and keepNames bundle)':' (source)'));
})().catch(err=>{console.error(err);process.exitCode=1;});
