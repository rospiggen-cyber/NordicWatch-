import {REGIONS,CATEGORIES} from './news-alert-core.mjs';
const choices=(name,list)=>list.map(value=>'<label style="display:block;margin:8px 0"><input type="checkbox" name="'+name+'" value="'+value+'" style="display:inline;width:auto;margin:0 10px 0 0">'+value.replaceAll('_',' ')+'</label>').join('');

export const newsTestBody=`<p><strong>Owner pilot · STAGING only</strong></p>
<p>Preview a fictional Finnish missile-related report using the news decision engine, or test whether this device can receive a generic notification. Neither action reports a real incident.</p>
<form id="news-settings">
  <label><input id="opt-in" type="checkbox" style="display:inline;width:auto;margin-right:8px">Opt in to staging notification tests</label>
  <details><summary>Regions</summary>${choices('regions',REGIONS)}</details>
  <details><summary>Categories</summary>${choices('categories',CATEGORIES)}</details>
  <label>Minimum priority<select id="priority"><option>MEDIUM</option><option>HIGH</option><option>CRITICAL</option></select></label>
  <button type="submit" id="save" disabled>Save test preferences</button>
</form>
<button id="preview" class="secondary" disabled>Preview synthetic event (no delivery)</button>
<p id="decision" class="notice" role="status">No preview generated.</p>
<h3>Device transport test</h3>
<p id="transport" role="status">Loading test configuration…</p>
<button id="enable" disabled>Enable this device</button>
<button id="send" disabled>Send one TEST notification</button>
<button id="remove" class="secondary" disabled>Disable this device and test opt-in</button>
<p id="result" class="notice" role="status">No notification requested.</p>
<p>Provider acceptance is not proof of receipt. Check the physical device. On iPhone, use the installed home-screen web app if Web Push is supported. No subscription endpoint is saved on the server. You can turn off the test opt-in or revoke browser notification permission.</p>
<p><a href="/beta/account">Back to account</a></p>`;

// Served verbatim to the browser. Do not serialize a bundled function with
// toString(): Wrangler/esbuild may introduce helper references (e.g. __name)
// that exist in the Worker bundle but not in the browser's execution context.
export const newsTestScript=String.raw`(function(){
  const $=id=>document.getElementById(id);
  const api='/beta/news-alerts-test/api';
  const config={prefs:null,publicKey:null,transportEnabled:false};
  let registration=null,subscription=null,busy=false,dirty=false;
  const supported='serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
  const saved=()=>config.prefs?.optedIn===true&&!dirty;
  const note=text=>{$('result').textContent=text;};
  const keyBytes=key=>Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
  const matchesKey=sub=>{
    if(!sub||!config.publicKey||!sub.options.applicationServerKey)return false;
    const got=new Uint8Array(sub.options.applicationServerKey),expected=keyBytes(config.publicKey);
    return got.length===expected.length&&got.every((v,i)=>v===expected[i]);
  };
  function buttons(){
    $('save').disabled=busy||!config.prefs;
    $('preview').disabled=busy||!config.prefs||dirty;
    $('enable').disabled=busy||!saved()||!config.transportEnabled||!registration?.active||!!subscription;
    $('send').disabled=busy||!saved()||!config.transportEnabled||!matchesKey(subscription);
    $('remove').disabled=busy||!config.prefs;
  }
  async function request(action,fields={}){
    const res=await fetch(api,action?{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({action,...fields}),cache:'no-store'}:{cache:'no-store'});
    const data=await res.json().catch(()=>({error:'SESSION_OR_SERVER_UNAVAILABLE'}));
    if(!res.ok)throw Error(data.error||'REQUEST_FAILED');
    return data;
  }
  const selected=name=>Array.from(document.querySelectorAll('input[name="'+name+'"]:checked'),el=>el.value);
  function populate(prefs){
    config.prefs=prefs;
    $('opt-in').checked=prefs.optedIn;
    $('priority').value=prefs.minimumPriority;
    for(const name of ['regions','categories'])
      for(const node of document.querySelectorAll('input[name="'+name+'"]'))node.checked=prefs[name].includes(node.value);
    dirty=false;
  }
  async function refreshDevice(){
    if(!supported){$('transport').textContent='Web Push is unsupported in this browser or app mode.';return;}
    registration=await navigator.serviceWorker.getRegistration('/beta/news-alerts-test/');
    // getRegistration may find a parent worker; never reuse it.
    if(registration&&new URL(registration.scope).pathname!=='/beta/news-alerts-test/')registration=null;
    if(config.transportEnabled&&saved()&&!registration)
      registration=await navigator.serviceWorker.register('/beta/news-alerts-test/sw.js',{scope:'/beta/news-alerts-test/',updateViaCache:'none'});
    if(registration){
      for(const worker of [registration.installing,registration.waiting])
        if(worker)worker.addEventListener('statechange',()=>buttons());
      subscription=await registration.pushManager.getSubscription();
    }else subscription=null;
    $('transport').textContent=!config.transportEnabled?'Server transport disabled. Preview is still available.':
      !saved()?'Save opt-in to enable a device.':
      subscription&&!matchesKey(subscription)?'Key changed. Disable this device, save opt-in again, then re-enable.':
      subscription?'Device subscription exists. Use Send to request a test.':'No test subscription yet.';
  }
  async function run(fn){
    if(busy)return;
    busy=true;buttons();
    try{await fn();}catch(e){
      note('Not completed: '+(e.message||'UNKNOWN_ERROR'));
      if(!config.prefs)$('transport').textContent='Test configuration unavailable. Reload or check your session.';
    }
    finally{busy=false;buttons();}
  }
  $('news-settings').onchange=()=>{dirty=true;buttons();};
  $('news-settings').onsubmit=e=>{
    e.preventDefault();
    run(async()=>{
      const prefs={optedIn:$('opt-in').checked,regions:selected('regions'),categories:selected('categories'),minimumPriority:$('priority').value};
      populate((await request('save',{prefs})).prefs);
      if(!prefs.optedIn&&subscription){
        if(!await subscription.unsubscribe())throw Error('BROWSER_UNSUBSCRIBE_NOT_CONFIRMED');
        subscription=null;
      }
      await refreshDevice();note('Test preferences saved.');
    });
  };
  $('preview').onclick=()=>run(async()=>{
    const {decision}=await request('preview');
    $('decision').textContent=decision.eligible?decision.preview.title+' — '+decision.preview.body+' · DRY RUN, no delivery.':
      'No test alert: '+decision.reason+' · DRY RUN, no delivery.';
  });
  $('enable').onclick=()=>run(async()=>{
    if(!saved()||!config.transportEnabled||!registration?.active)return;
    if(await Notification.requestPermission()!=='granted')throw Error('NOTIFICATION_PERMISSION_NOT_GRANTED');
    subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:keyBytes(config.publicKey)});
    await refreshDevice();note('Test subscription created on this device. No notification sent.');
  });
  $('send').onclick=()=>run(async()=>{
    if(!saved()||!matchesKey(subscription)||Notification.permission!=='granted')return;
    const data=await request('send-test',{endpoint:subscription.endpoint});
    const messages={PROVIDER_ACCEPTED:'Provider accepted the request. Actual device receipt is not verified.',
      SUBSCRIPTION_EXPIRED:'Provider reports expired subscription. Disable and re-enable the device.',
      PROVIDER_RATE_LIMITED:'Provider rate limited. Wait before trying again.',
      PROVIDER_REJECTED:'Provider rejected request.',
      TRANSPORT_UNKNOWN:'Transport result unknown. Check the device before retrying.',
      NOT_SENT:'No request sent.'};
    note(messages[data.status]||'Unknown result.');
  });
  $('remove').onclick=()=>run(async()=>{
    populate((await request('save',{prefs:{...config.prefs,optedIn:false}})).prefs);
    if(subscription){
      if(!await subscription.unsubscribe())throw Error('BROWSER_UNSUBSCRIBE_NOT_CONFIRMED');
      subscription=null;
    }
    await refreshDevice();note('Server opt-in disabled. No future test requests authorized.');
  });
  run(async()=>{
    Object.assign(config,await request());
    populate(config.prefs);
    await refreshDevice();
  });
})();`;
