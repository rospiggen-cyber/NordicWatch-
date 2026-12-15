// Display-only civil AIS. No records enter imports, alerts, scores or tracking.
(function(root){
  'use strict';
  const colors={Cargo:'#57dcb4',Tanker:'#eab86f',Passenger:'#69cafa',Fishing:'#caa3fb'};
  const labels={STARTING:'Starting',UPDATING:'Updating',AVAILABLE:'Cached',NO_SAMPLE:'No sample',
    STORAGE_ERROR:'Storage error',UPSTREAM_ERROR:'Upstream error',RATE_LIMITED:'429 · Cooldown',
    DAILY_PAUSE:'Daily pause',OFFLINE:'Cache unavailable',INVALID:'Invalid cache'};
  const stamp=t=>Number.isSafeInteger(t)&&t>1e12&&t<1e14?new Date(t).toISOString().slice(5,19).replace('T',' ')+' UTC':'Unknown';
  const count=n=>Number.isSafeInteger(n)&&n>=0;
  const fixture=x=>x&&(x.demo||x.mock||x.synthetic||x.test||x.traceTest);
  function model(data,now){
    const unknown={state:'Invalid cache',rows:[],history:[]};
    if(!data)return {...unknown,state:'Cache unavailable'};
    if(data.status==='STORAGE_ERROR')return {...unknown,state:'Storage error'};
    if(data.license!=='CC BY 4.0'||data.stage!=='ais-staging'||data.source!=='Fintraffic / Digitraffic'||fixture(data)||!Object.hasOwn(labels,data.status))return unknown;
    const scope=data.sample?.scope;
    if(scope!==undefined&&scope!=='baltic-v1')return unknown;
    const history=Array.isArray(data.history)?data.history.filter(h=>h&&h.scope===scope&&!fixture(h)&&count(h.at)&&h.at<=now&&now-h.at<=6*3600000&&
      (h.count===null||count(h.count)&&h.count>0&&h.count<=300)).slice(-6):[];
    const state=data.status==='RATE_LIMITED'&&now>=data.next?'Last result 429':labels[data.status];
    const base={...unknown,state,history,info:data};
    if(data.status!=='AVAILABLE')return base;
    const s=data.sample;
    if(!s||fixture(s)||!count(s.at)||s.at>now+30000||!Array.isArray(s.rows)||!s.rows.length||
      !count(s.eligible)||s.rows.length!==Math.min(s.eligible,300)||!count(s.received)||s.received<s.eligible)return unknown;
    if(now-s.at>1200000)return {...base,state:'Stale cache'};
    const rows=s.rows.filter(r=>r&&!fixture(r)&&Object.hasOwn(colors,r.type)&&Number.isFinite(r.lon)&&Number.isFinite(r.lat)&&
      (scope==='baltic-v1'?
        r.lon>=9.5&&r.lon<=31&&r.lat>=53.3&&r.lat<=66.4&&(r.lat<=59.4||r.lon>=16):
        r.lon>=19&&r.lon<=31&&r.lat>=58.5&&r.lat<=61.5)&&count(r.at)&&r.at<=s.at&&now-r.at<=1800000&&r.at<=now);
    return {...base,state:rows.length?'Cached · partial':'No fresh sample',rows};
  }
  if(typeof module==='object'&&module.exports){module.exports={model};return;}
  const get=id=>document.getElementById(id);
  if(!get('civilAIS')||!root.L||!get('map')?.classList.contains('leaflet-container'))return;
  const layer=L.layerGroup().addTo(G.vessels);
  const hidden=new Set(),buttons=new Map();
  let payload,busy=false,last=0,displayKey;
  const draw=()=>{
    const now=Date.now(),{state,rows,history,info}=model(payload,now);
    get('civilCount').textContent=rows.length||'—';
    get('civilState').textContent=state;
    get('civilState').dataset.ready=!!rows.length;
    get('civilZoom').disabled=!rows.length;
    const time=rows.length?'Observed · position only · sample '+stamp(info.sample.at):
      'Unknown · no current sample'+(info?.next>now?' · next attempt no earlier than '+stamp(info.next):'');
    get('civilTime').textContent=time;
    const visible=rows.filter(r=>!hidden.has(r.type));
    const scope=rows.length?visible.length+' after filters · '+info.sample.eligible+' eligible at collection · '+
      (info.sample.scope?'regional selection':'Gulf pilot')+' · max 300 · partial coverage' :
      'Unavailable data does not establish an absence of traffic.';
    get('civilScope').textContent=scope;
    get('aisUpdated').textContent='Civil AIS · '+state;
    for(const [type,button] of buttons){
      button.querySelector('b').textContent=rows.length?rows.filter(r=>r.type===type).length:'—';
      button.setAttribute('aria-pressed',String(!hidden.has(type)));
    }
    const key=[info?.sample?.at,rows.length,...hidden].join(':');
    if(key!==displayKey){
      displayKey=key;
      layer.clearLayers();
      for(const r of visible){
        const pop=document.createElement('div');
        pop.textContent=r.type+' · AIS type reported · Observed position only · '+stamp(r.at)+
          ' · Fintraffic / Digitraffic · CC BY 4.0 · rounded to 0.01° · partial coverage · uncertainty unquantified · not for navigation';
        L.circleMarker([r.lat,r.lon],{radius:5,weight:1,color:'#071729',fillColor:colors[r.type],fillOpacity:.9,className:'civil-ais-point'})
          .bindPopup(pop).addTo(layer);
      }
    }
    const plot=get('civilHistory');plot.replaceChildren();
    for(const item of history){
      const col=document.createElement('div'),bar=document.createElement('span');
      bar.style.height=(item.count||0)*42/300+'px';
      col.append(String(item.count??'—')+(item.capped?'*':''),bar,stamp(item.at).slice(6,11));plot.append(col);
    }
    get('civilCaption').textContent=history.length?'Historical selections · UTC · up to 6 samples · gaps possible. * = capped, — = unknown.':'No recent history available.';
    const metrics=get('civilMetrics');metrics.replaceChildren();
    for(const [label,value] of [
      ['Last attempt',stamp(info?.checked)],
      ...(['locations','vessels'].includes(info?.endpoint)?[['Feed',info.endpoint]]:[]),
      ...(['HTTP','INVALID_JSON','INVALID_SCHEMA','NETWORK','DNS','TLS','TIMEOUT','RUNTIME_BINDING','SIZE_LIMIT','UNSUPPORTED_RUNTIME'].includes(info?.error)?[['Failure',info.error]]:[]),['Provider HTTP',count(info?.http)?info.http:'Unknown'],
      ['Attempts / 429 · UTC day',info?.day===Math.floor(now/86400000)&&count(info.attempts)&&count(info.limited)?info.attempts+' / '+info.limited:'Unknown'],
      ['Local ceiling','288 calls / UTC day'],['Provider balance','Unknown'],['Age limit','30 min / position'],
      ['Feed positions',rows.length?info.sample.received:'Unknown'],['Selection cap',rows.length?(info.sample.eligible>300?'Applied':'Not reached'):'Unknown']]){
      const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=value;metrics.append(dt,dd);
    }
    root.NWHealth?.ais(state);
  };
  async function refresh(){
    if(busy||Date.now()-last<60000)return;
    busy=true;last=Date.now();
    try{
      const response=await fetch('https://nordicwatch-ais-staging.rospiggen.workers.dev/ais',
        {credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
      const value=await response.json();
      payload=response.ok||value?.status==='STORAGE_ERROR'?value:null;
    }catch{payload=null;}
    finally{busy=false;draw();}
  }
  for(const [type,color] of Object.entries(colors)){
    const b=document.createElement('button');b.type='button';b.style.setProperty('--ship',color);
    b.append(type,document.createElement('b'));b.onclick=()=>{if(hidden.has(type))hidden.delete(type);else hidden.add(type);draw();};
    buttons.set(type,b);get('civilTypes').append(b);
  }
  const regions={west:[[56,10],[59.4,13.3]],sound:[[55.2,12],[56.3,13.3]],
    baltic:[[53.3,12],[66.4,31]],north:[[60.5,16],[66.4,26]],finland:[[58.5,19],[61.5,31]]};
  const badge=get('densityBadge'),toggle=document.querySelector('[data-l="vessels"]');
  get('map').append(badge);
  L.DomEvent.disableClickPropagation(badge);
  L.DomEvent.disableScrollPropagation(badge);
  let overlay,restore=false;
  function focusMap(bounds){
    if(matchMedia('(max-width:850px)').matches)get('mobileIntelClose').click();
    root.NordicWatchLayers?.close({restoreFocus:false});
    map.fitBounds(bounds,{padding:[16,16],maxZoom:9,animate:false});
  }
  function closeDensity(){
    if(!overlay)return;
    overlay.remove();overlay=null;badge.hidden=true;
    badge.querySelector('details').open=false;
    if(restore&&!toggle.checked)toggle.click();
    restore=false;
  }
  toggle.addEventListener('change',()=>{if(toggle.checked)closeDensity();});
  get('densityClose').onclick=closeDensity;
  get('densityShow').onclick=()=>{
    if(!overlay)restore=toggle.checked;
    if(toggle.checked)toggle.click();
    overlay?.remove();
    const type=get('densityType'),title=get('densityTitle');
    const label='Historical · 2023 · '+type.selectedOptions[0].textContent;
    badge.hidden=false;title.textContent=label+' · Loading';
    badge.querySelector('img').src='data/density-legend.png';
    const current=overlay=L.imageOverlay('data/density-'+type.value+'.png',[[53.3,9.5],[66.4,31]],
      {opacity:.9,interactive:false,className:'ais-density',alt:label});
    current.once('load',()=>{if(overlay===current)title.textContent=label;});
    current.once('error',()=>{
      if(overlay!==current)return;
      current.remove();title.textContent=label+' · Map unavailable';
    });
    focusMap(regions[get('densityRegion').value]);
    current.addTo(map);
  };
  get('civilZoom').onclick=()=>{
    closeDensity();
    if(!toggle.checked)toggle.click();
    const rows=model(payload,Date.now()).rows;
    if(rows.length)focusMap(rows.map(r=>[r.lat,r.lon]));
  };
  root.NWAIS={attach:()=>layer.addTo(G.vessels),available:()=>model(payload,Date.now()).rows.length>0,refresh};
  const sync=get('syncFintrafficBtn');
  sync.textContent='Refresh AIS cache view';sync.onclick=()=>{draw();refresh();};
  function tick(){
    if(document.hidden)return;
    const shortWait=['STARTING','UPDATING'].includes(payload?.status);
    if(Date.now()-last>=(shortWait?60000:600000))refresh();
    draw();
  }
  setInterval(tick,60000);
  document.addEventListener('visibilitychange',tick);
  refresh();
})(globalThis);
