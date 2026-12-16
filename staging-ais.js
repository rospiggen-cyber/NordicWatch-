// Display-only civil AIS. No records enter imports, alerts, scores or tracking.
(function(root){
  'use strict';
  const colors={Cargo:'#57dcb4',Tanker:'#eab86f',Passenger:'#69cafa',Fishing:'#caa3fb'};
  const labels={STARTING:'Starting',UPDATING:'Updating',AVAILABLE:'Cached',NO_SAMPLE:'No sample',
    STORAGE_ERROR:'Storage error',UPSTREAM_ERROR:'Upstream error',RATE_LIMITED:'429 · Cooldown',
    DAILY_PAUSE:'Daily pause',OFFLINE:'Cache unavailable',INVALID:'Invalid cache'};
  const stamp=t=>Number.isSafeInteger(t)&&t>1e12&&t<1e14?new Date(t).toISOString().slice(5,19).replace('T',' ')+' UTC':'Unknown';
  const count=n=>Number.isSafeInteger(n)&&n>=0;
  const fixture=x=>x&&(x.demo||x.mock||x.synthetic||x.test||x.traceTest||x.fixture);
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
  // Approximate, mutually exclusive display windows. Use rounded positions only.
  const windows=[
    ['sound','Öresund',55.2,12,56.3,13.3],
    ['west','Kattegat & west coast',56.3,9.5,59.4,13.3],
    ['north','Gulf of Bothnia',60.5,16,66.4,26],
    ['finland','Gulf of Finland',59,23,60.5,31],
    ['central','Baltic proper',53.3,13.3,59,31],
    ['archipelago','Central Sweden & Åland',59,13.3,60.5,23],
    ['other','Other areas',53.3,9.5,66.4,31]
  ];
  function coverage(rows,hidden=new Set(),focus=null){
    const areas=windows.map(([id,name,s,w,n,e])=>({id,name,bounds:[[s,w],[n,e]],total:0,shown:0,types:{}}));
    const cells=new Map();
    for(const {lat,lon,type} of rows){
      const area=areas.find(({bounds:[[s,w],[n,e]]})=>lat>=s&&lat<=n&&lon>=w&&lon<=e);
      if(!area)continue;
      area.total++;
      if(hidden.has(type))continue;
      area.shown++;
      area.types[type]=(area.types[type]||0)+1;
      if(focus&&focus!=='all'&&area.id!==focus)continue;
      const y=Math.floor(lat*4)/4,x=Math.floor(lon*2)/2,key=y+','+x;
      if(!cells.has(key))cells.set(key,{bounds:[[y,x],[y+.25,x+.5]],count:0});
      cells.get(key).count++;
    }
    return {areas,cells:[...cells.values()]};
  }
  function timeline(history){
    const slots=[];
    for(const item of [...history].sort((a,b)=>a.at-b.at)){
      const previous=slots.at(-1);
      if(item.at===previous?.at)continue;
      if(previous&&item.at-previous.at>900000)slots.push({gap:true});
      slots.push(item);
    }
    return slots.slice(-6);
  }
  // Only selection counts survive aggregation. Never infer identity or motion.
  const horizon=6*3600000;
  function collect(data,now){
    const sample=data?.sample;
    if(sample?.scope!=='baltic-v1'||!count(sample.at)||sample.at>now||now-sample.at>1200000)return null;
    // Revalidate at collection time so normal ageing cannot change stored counts.
    const {rows}=model(data,sample.at);
    if(!rows.length||rows.length!==sample.rows.length)return null;
    return {at:sample.at,n:rows.length,capped:sample.eligible>300,
      bins:coverage(rows).areas.map(a=>a.total)};
  }
  // regionalV1 uses the seven display windows in first-match order.
  function validBins(raw,total){
    return count(total)&&total>0&&total<=10000000&&Array.isArray(raw)&&raw.length===7&&
      raw.every(count)&&raw.reduce((a,b)=>a+b,0)===total;
  }
  function quality(entry,info,now){
    const sample=info?.sample;
    if(!entry||!sample||sample.at!==entry.at||entry.at>now||now-entry.at>1200000)return null;
    const total=sample.eligible;
    const bins=sample.regionalV1===undefined&&!entry.capped?entry.bins:sample.regionalV1;
    const valid=validBins(bins,total)&&bins.every((n,i)=>n>=entry.bins[i]);
    const result={total,selected:entry.n,at:entry.at,bins:valid?bins:null,previous:null};
    if(!valid||!Array.isArray(info.history))return result;
    // Never bridge an intervening invalid or legacy snapshot.
    const end=info.history.at(-1),p=info.history.at(-2);
    if(!end||end.count!==entry.n||end.capped!==entry.capped||end.at!==entry.at||fixture(end)||end.scope!=='baltic-v1'||end.eligible!==total||
      !validBins(end.regionalV1,total)||end.regionalV1.some((n,i)=>n!==bins[i]))return result;
    if(p&&!fixture(p)&&p.scope==='baltic-v1'&&count(p.at)&&entry.at-p.at>=300000&&entry.at-p.at<=900000&&
      validBins(p.regionalV1,p.eligible)&&p.count===Math.min(p.eligible,300)&&p.capped===(p.eligible>300)){
      result.previous={at:p.at,bins:p.regionalV1};
    }
    return result;
  }
  function series(history,stored,entry,now){
    const points=new Map();
    const recent=t=>count(t)&&t<=now&&now-t<=horizon;
    for(const h of Array.isArray(history)?history.slice(-36):[]){
      if(!h||fixture(h)||h.scope!=='baltic-v1'||!recent(h.at)||typeof h.capped!=='boolean')continue;
      if(h.count!==null&&(!count(h.count)||h.count<1||h.count>300||h.capped&&h.count!==300))continue;
      points.set(h.at,{at:h.at,n:h.count,capped:h.capped});
    }
    const local=Array.isArray(stored)?stored.slice(-36):[];
    for(const h of [...local,entry]){
      if(!h||fixture(h)||!recent(h.at)||!count(h.n)||!h.n||h.n>300||
        typeof h.capped!=='boolean'||h.capped&&h.n!==300||!Array.isArray(h.bins)||
        h.bins.length!==windows.length||!h.bins.every(count)||h.bins.reduce((a,b)=>a+b,0)!==h.n)continue;
      const ref=points.get(h.at);
      if(ref&&h!==entry&&(ref.n!==h.n||ref.capped!==h.capped))continue;
      points.set(h.at,{at:h.at,n:h.n,capped:h.capped,bins:[...h.bins]});
    }
    return [...points.values()].sort((a,b)=>a.at-b.at).slice(-36);
  }
  const value=(p,area)=>area<0?p?.n??null:p?.bins?.[area]||null;
  const median=values=>{
    const sorted=[...values].sort((a,b)=>a-b),mid=Math.floor(values.length/2);
    return sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2;
  };
  function sharePair(p,previous,area){
    if(!value(p,area)||!value(previous,area)||p.capped!==previous.capped||
      p.at-previous.at<300000||p.at-previous.at>900000)return null;
    return [previous,p].map(item=>(100*item.bins[area]/item.n).toFixed(1)+'%');
  }
  function comparison(points,index,area){
    const current=points[index],n=value(current,area);
    const result={n,prior:[],times:[],reason:''};
    if(!n)return {...result,reason:'Unknown · no usable count for this selection.'};
    if(current.capped)return {...result,capped:true,reason:'Selection capped at 300 · comparisons withheld because coverage may shift.'};
    const {prior,times}=result;
    for(let i=index-1;i>=0&&prior.length<6;i--){
      const p=points[i],elapsed=points[i+1].at-p.at,v=value(p,area);
      if(!v||p.capped||elapsed>900000||elapsed<300000)break;
      prior.push(v);times.push(p.at);
    }
    if(!prior.length)return {...result,reason:'No adjacent comparable sample · need uncapped counts 5–15 min apart.'};
    if(prior.length<3)return {...result,reason:'Median needs 3 prior comparable samples ('+prior.length+' available).'};
    const base=median(prior),threshold=Math.max(5,Math.ceil(base*.25),Math.ceil(3*median(prior.map(x=>Math.abs(x-base)))));
    const diff=n-base;
    const direction=Math.sign(diff);
    const sequence=[n,...prior.slice(0,3)];
    const flag=Math.abs(diff)>=threshold;
    const pattern=flag&&sequence.slice(1).every((v,i)=>Math.sign(sequence[i]-v)===direction);
    return {...result,base,threshold,diff,flag,pattern};
  }
  function compareSeries(points,index,area){
    const {prior,reason,base,threshold,diff,flag,n}=comparison(points,index,area);
    const signed=x=>x>0?'+'+x:String(x);
    const change=prior.length?'Previous '+prior[0]+' · change '+signed(n-prior[0])+'. ':'';
    if(reason)return change+reason;
    return change+'Median '+base+' over '+prior.length+' prior samples · difference '+signed(diff)+
      ' · review threshold ±'+threshold+'. '+(flag?'Selection change for review.':'Below review threshold.');
  }
  function review(points,at){
    const index=points.length-1;
    if(!at||points[index]?.at!==at||!points[index].bins)return null;
    const overall=comparison(points,index,-1);
    const regional=windows.map(([,name],area)=>({...comparison(points,index,area),name}));
    return {at,overall,regional};
  }
  if(typeof module==='object'&&module.exports){module.exports={model,coverage,timeline,collect,series,compareSeries,sharePair,review,quality};return;}
  const get=id=>document.getElementById(id);
  if(!get('civilAIS')||!root.L||!get('map')?.classList.contains('leaflet-container'))return;
  const layer=L.layerGroup().addTo(G.vessels);
  const hidden=new Set(),buttons=new Map();
  let payload,busy=false,last=0,displayKey;
  root.NWBaseline?.regions(windows.map(w=>w[1]));
  const regionalKey='nw.staging.civil.baltic.v1',store=root.NordicWatchStorage;
  let stored=[],persistent=true,points=[],cursor=null,activeAt=null;
  try{stored=JSON.parse(store.getItem(regionalKey))||[];}catch{stored=[];}
  const picker=get('seaArea'),slider=get('seaCursor'),chart=get('seaChart');
  windows.forEach(([,name],i)=>picker.add(new Option(name,String(i))));
  function showSeries(){
    const area=Number(picker.value),found=points.findIndex(p=>p.at===cursor);
    const index=found<0?points.length-1:found,p=points[index];
    slider.max=String(Math.max(0,points.length-1));slider.value=String(Math.max(0,index));
    slider.disabled=points.length<2;
    get('seaPrev').disabled=index<=0;get('seaNext').disabled=index===points.length-1;
    const label=p?stamp(p.at)+' · '+(p.at===activeAt?'Latest sample':'Historical'):'No recent history';
    get('seaWhen').textContent=label;slider.setAttribute('aria-valuetext',label);
    const n=value(p,area);
    get('seaValue').textContent=n?n+' selected'+(p.capped?' *':''):'Unknown';
    get('seaReason').textContent=compareSeries(points,index,area);
    const limit=Math.max(1,...points.map(x=>value(x,area)||0));
    chart.replaceChildren();
    points.forEach((x,i)=>{
      const v=value(x,area),bar=document.createElement('span');
      bar.style.height=v?Math.max(5,Math.round(100*v/limit))+'%':'4px';
      bar.className=[v?'':'empty',x.capped?'cap':'',i===index?'picked':'',
        i&&x.at-points[i-1].at>900000?'break':''].join(' ');
      bar.title=stamp(x.at)+' · '+(v??'Unknown')+(x.capped?' · capped':'');
      bar.onclick=()=>{cursor=x.at;showSeries();};
      chart.append(bar);
    });
    get('seaRange').textContent=points.length?stamp(points[0].at).slice(6,11)+' — '+stamp(points.at(-1).at).slice(6,11)+
      ' UTC · '+points.length+' samples · '+points.filter(x=>value(x,area)).length+' with counts':'No samples in the last six hours.';
    const mix=get('seaMix');mix.replaceChildren();
    if(p?.bins)windows.forEach(([,name],i)=>{
      if(!p.bins[i])return;
      const row=document.createElement('div'),bar=document.createElement('i');
      bar.style.width=100*p.bins[i]/p.n+'%';
      row.append(name,bar,String(p.bins[i]));
      const pair=sharePair(p,points[index-1],i);
      const note=document.createElement('small');
      note.textContent=pair?pair.join(' → '):'Prior share unknown · '+(100*p.bins[i]/p.n).toFixed(1)+'% selected';
      row.append(note);mix.append(row);
    });
    get('seaLocal').textContent=(persistent?'Local':'Session only')+' · '+points.filter(x=>x.bins).length+
      ' regional samples. '+(p?.bins?'Shares of selection only. '+(points[index-1]?.bins?'Previous '+stamp(points[index-1].at)+' → selected time.':'No adjacent regional sample.'):'Regional history starts when this browser receives a sample.');
  }
  const desk=get('aqDesk');
  document.body.append(desk);
  let latestQuality;
  const fullStamp=t=>new Date(t).toISOString().slice(0,19).replace('T',' ')+' UTC';
  function drawQuality(){
    const now=Date.now(),q=latestQuality&&root.NWLicense?.permits('ais','cache')&&
      now>=latestQuality.at&&now-latestQuality.at<=1200000?latestQuality:null;
    const rows=get('aqRows');
    const index=[...rows.children].indexOf(document.activeElement);
    rows.replaceChildren();
    get('aqEligible').textContent=q?.total??'—';
    get('aqSelected').textContent=q?.selected??'—';
    get('aqExcluded').textContent=q?q.total-q.selected:'—';
    get('aqStatus').textContent=!q?'No current validated civil AIS selection.':!q.bins?
      'Regional counts unavailable. Waiting for a validated pre-limit sample.':
      'Sample · '+fullStamp(q.at)+(q.previous?' · previous · '+fullStamp(q.previous.at):' · Awaiting adjacent comparable history.');
    get('aqOpen').textContent='AIS Coverage & Data Quality'+(q?' · '+q.selected+' / '+q.total:' · Unknown');
    if(!q?.bins)return;
    const max=Math.max(...q.bins);
    windows.forEach(([,name],i)=>{
      const n=q.bins[i],prior=q.previous?.bins[i],canCompare=!!(n&&prior),delta=n-prior;
      const row=document.createElement('button'),label=document.createElement('span'),count=document.createElement('b');
      const diff=document.createElement('span'),bar=document.createElement('i');
      row.type='button';row.setAttribute('aria-haspopup','dialog');
      label.textContent=name;count.textContent=n;
      diff.textContent=canCompare?(delta>0?'+':'')+delta:'—';
      diff.className=canCompare?'aq-known':'';
      bar.style.width=100*n/max+'%';
      row.append(label,count,diff,bar);
      const reason=!q.previous?'No comparable adjacent snapshot.':!canCompare?'No matches in one selection. Activity unknown.':'';
      const detail=reason||prior+' → '+n+' · difference '+diff.textContent;
      row.onclick=()=>root.NWEvidence({
        topic:name+' · eligible civil AIS',headline:n+' eligible positions',detail,at:now,kind:canCompare?'Assessed':'Observed',
        source:'Fintraffic / Digitraffic · CC BY 4.0',quality:'All eligible civil positions before map selection · rounded to 0.01°.',
        uncertainty:'Partial reception and rounding can change regional counts.',
        gaps:reason||'Receiver coverage is incomplete.',
        scores:[{scope:'Regional comparison',feed:'ais',at:q.at,usable:canCompare,coverage:detail,reason}],
        lines:['First matching display window per eligible position. All vessel types in the civil selection.',
          'Map selection · '+q.selected+' of '+q.total+'. Map filters have no effect on these totals.',
          'Current · '+fullStamp(q.at)+' · '+n,
          q.previous?'Previous · '+fullStamp(q.previous.at)+' · '+prior:'Previous regional count unavailable.',
          'Current minus previous. Requires positive counts and adjacent snapshots 5–15 minutes apart.']
      });
      rows.append(row);
    });
    if(index>=0)rows.children[index]?.focus({preventScroll:true});
  }
  get('aqOpen').onclick=get('aqShortcut').onclick=()=>{drawQuality();desk.showModal();desk.scrollTop=0;};
  get('aqClose').onclick=()=>desk.close();
  get('aqBaseline').onclick=()=>{desk.close();get('baselineOpen').click();};
  desk.addEventListener('keydown',e=>{if(e.key==='Escape')e.stopPropagation();});
  function updateSeries(now,info){
    const allowed=root.NWLicense?.permits('ais','cache');
    const entry=allowed?collect(info,now):null;
    activeAt=entry?.at??null;
    latestQuality=quality(entry,info,now);
    drawQuality();
    root.NWBaseline?.observe(entry,latestQuality?.total,latestQuality?.bins);
    root.NWWatch?.observe(entry,entry?info.sample.rows:[]);
    points=series(allowed?info?.history:null,stored,entry,now);
    const next=points.filter(p=>p.bins);
    if(JSON.stringify(next)!==JSON.stringify(stored)){
      stored=next;
      persistent=store?.setItem(regionalKey,JSON.stringify(next))===true;
    }
    if(!allowed)points=[];
    if(!points.some(p=>p.at===cursor))cursor=null;
    showSeries();
  }
  function move(i){
    cursor=points[i]?.at??null;
    showSeries();
  }
  slider.oninput=()=>move(Number(slider.value));
  get('seaPrev').onclick=()=>move(Number(slider.value)-1);
  get('seaNext').onclick=()=>move(Number(slider.value)+1);
  get('seaLatest').onclick=()=>{cursor=null;showSeries();};
  picker.onchange=showSeries;
  const draw=()=>{
    const now=Date.now(),{state,rows,history,info}=model(payload,now);
    get('civilCount').textContent=rows.length||'—';
    get('civilState').textContent=root.NWLicense?.permits('ais','cache')?state:'Access paused';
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
    updateSeries(now,info);
    drawInsights(rows,info,state);
    const plot=get('civilHistory');plot.replaceChildren();
    for(const item of timeline(history)){
      const col=document.createElement('div'),bar=document.createElement('span');
      if(item.gap){col.textContent='Gap';col.className='missing';plot.append(col);continue;}
      if(!item.count)col.className='missing';
      bar.style.height=(item.count||0)*42/300+'px';
      col.append(String(item.count??'—')+(item.capped?'*':''),bar,stamp(item.at).slice(6,11));plot.append(col);
    }
    get('civilCaption').textContent=history.length?'All areas at collection · * capped at 300 · — unknown · Gap over 15 min. Changes in sample size cannot establish a traffic trend.':'No recent history available.';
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
    if(!root.NWLicense?.permits('ais','cache')){payload=null;draw();return;}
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
  const coverageBadge=get('coverageBadge');
  get('map').append(coverageBadge);
  L.DomEvent.disableClickPropagation(coverageBadge);
  L.DomEvent.disableScrollPropagation(coverageBadge);
  const areaButtons=new Map();
  let selected=null;
  function showCoverage(id){
    const {areas}=coverage(model(payload,Date.now()).rows,hidden);
    selected=id;
    get('coverRegion').value=id;
    beginOverlay();
    overlay=L.layerGroup().addTo(map);
    coverageBadge.hidden=false;
    draw();
    focusMap(areas.find(a=>a.id===id)?.bounds||[[53.3,9.5],[66.4,31]]);
  }
  get('coverAll').onclick=()=>showCoverage('all');
  get('coverRegion').onchange=event=>showCoverage(event.target.value);
  get('coverClose').onclick=closeOverlay;
  for(const [id,name] of windows){
    get('coverRegion').append(new Option(name,id));
    const button=document.createElement('button');
    button.type='button';
    button.append(name,document.createElement('b'),document.createElement('span'));
    button.onclick=()=>showCoverage(id);
    get('coverRows').append(button);
    areaButtons.set(id,button);
  }
  function drawInsights(rows,info,state){
    const {areas,cells}=coverage(rows,hidden,selected);
    const largest=Math.max(1,...areas.map(a=>a.shown));
    get('coverAll').setAttribute('aria-pressed',String(selected==='all'));
    for(const area of areas){
      const b=areaButtons.get(area.id),label=b.querySelector('b'),bar=b.querySelector('span');
      b.hidden=area.id==='other'&&!area.total;
      b.style.display=b.hidden?'none':'';
      b.setAttribute('aria-pressed',String(selected===area.id));
      label.dataset.gap=!area.shown;
      label.textContent=area.shown?area.shown+' observed':area.total?'Filtered':'Unknown';
      const parts=[];
      bar.replaceChildren();
      for(const [type,color] of Object.entries(colors)){
        const n=area.types[type];
        if(!n)continue;
        const segment=document.createElement('i');
        segment.style.background=color;
        segment.style.width=n*100/largest+'%';
        bar.append(segment);parts.push(type+' '+n);
      }
      b.title=parts.join(' · ')||label.textContent;
      b.setAttribute('aria-label',[area.name,label.textContent,...parts].join(', '));
    }
    get('coverHint').textContent='Approximate areas · bars follow type filters. Unknown means no fresh sample in this selection. Reception and traffic levels are uncertain.';
    if(!selected)return;
    const area=areas.find(a=>a.id===selected);
    get('coverTitle').textContent='Coverage Map · recent AIS';
    const total=area?area.shown:cells.reduce((n,c)=>n+c.count,0);
    const detail=area?Object.entries(area.types).map(([k,v])=>k+' '+v).join(' · '):'';
    const filtered=area?area.total:rows.length;
    get('coverStatus').textContent=[total?total+' selected':filtered?'All filtered':'Unknown · no current sample',
      detail,rows.length?stamp(info.sample.at)+(info.sample.eligible>300?' · capped':''):state].filter(Boolean).join(' · ');
    overlay.clearLayers();
    if(area&&area.id!=='other')L.rectangle(area.bounds,{color:'#bed5eb',weight:1.5,dashArray:'5 6',fill:false,interactive:false}).addTo(overlay);
    for(const cell of cells){
      const box=L.rectangle(cell.bounds,{color:'#8ff3df',weight:1,fillColor:'#39d2b2',fillOpacity:.62,className:'ais-cell'});
      box.bindPopup('Fintraffic / Digitraffic · '+cell.count+' selected in cell · '+stamp(info.sample.at)+
        ' · partial sample · rounded positions · reception unknown · CC BY 4.0').addTo(overlay);
    }
  }
  function focusMap(bounds){
    if(matchMedia('(max-width:850px)').matches&&get('mobileIntelClose').getClientRects().length)get('mobileIntelClose').click();
    root.NordicWatchLayers?.close({restoreFocus:false});
    map.fitBounds(bounds,{padding:[16,16],maxZoom:9,animate:false});
  }
  function resetAreaButtons(){
    get('coverAll').setAttribute('aria-pressed','false');
    for(const button of areaButtons.values())button.setAttribute('aria-pressed','false');
  }
  function closeOverlay(){
    if(!overlay)return;
    overlay.remove();overlay=null;badge.hidden=true;
    coverageBadge.hidden=true;selected=null;
    resetAreaButtons();
    badge.querySelector('details').open=false;
    if(restore&&!toggle.checked)toggle.click();
    restore=false;
  }
  toggle.addEventListener('change',()=>{if(toggle.checked)closeOverlay();});
  get('densityClose').onclick=closeOverlay;
  function beginOverlay(){
    if(!overlay)restore=toggle.checked;
    if(toggle.checked)toggle.click();
    overlay?.remove();
    coverageBadge.hidden=true;badge.hidden=true;
    map.closePopup();
  }
  const compare=get('densityCompare'),opacity=get('densityOpacity');
  for(const opt of get('densityType').options)compare.append(opt.cloneNode(true));
  compare.onchange=()=>{
    get('densityType').value=compare.value;
    showDensity(false);
  };
  opacity.oninput=()=>{
    get('densityPercent').textContent=opacity.value+'%';
    if(overlay&&!selected)overlay.setOpacity(Number(opacity.value)/100);
  };
  get('densityShow').onclick=()=>showDensity(true);
  function showDensity(fit){
    if(!root.NWLicense?.permits('density','asset')){closeOverlay();return;}
    selected=null;
    beginOverlay();
    resetAreaButtons();
    const type=get('densityType'),title=get('densityTitle');
    compare.value=type.value;
    const label='Historical · 2023 · '+type.selectedOptions[0].textContent;
    badge.hidden=false;title.textContent=label+' · Loading';
    badge.querySelector('img').src='data/density-legend.png';
    const current=overlay=L.imageOverlay('data/density-'+type.value+'.png',[[53.3,9.5],[66.4,31]],
      {opacity:Number(opacity.value)/100,interactive:false,className:'ais-density',alt:label});
    current.once('load',()=>{if(overlay===current)title.textContent=label;});
    current.once('error',()=>{
      if(overlay!==current)return;
      current.remove();title.textContent=label+' · Map unavailable';
    });
    if(fit)focusMap(regions[get('densityRegion').value]);
    current.addTo(map);
  }
  get('civilZoom').onclick=()=>{
    closeOverlay();
    if(!toggle.checked)toggle.click();
    const rows=model(payload,Date.now()).rows;
    if(rows.length)focusMap(rows.map(r=>[r.lat,r.lon]));
  };
  function metrics(){
    const now=Date.now(),{state,info,rows}=model(payload,now);
    const measured=info?.day===Math.floor(now/86400000)&&count(info.attempts)&&count(info.limited);
    const allowed=root.NWLicense?.permits('ais','cache');
    return {state:allowed?state:'Access paused',count:allowed&&rows.length||null,
      sampleAt:allowed&&rows.length?info.sample.at:null,checked:stamp(info?.checked),usage:measured?info.attempts+' / '+info.limited:'Unknown'};
  }
  root.NWAIS={metrics,updateWatch(){
    const entry=root.NWLicense?.permits('ais','cache')?collect(payload,Date.now()):null;
    root.NWWatch?.observe(entry,entry?payload.sample.rows:[]);
  },review:()=>review(points,activeAt),attach:()=>layer.addTo(G.vessels),available:()=>model(payload,Date.now()).rows.length>0,refresh};
  get('densityShow').disabled=!root.NWLicense?.permits('density','asset');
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
