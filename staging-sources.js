// Public staging register. No credentials, account identifiers or live endpoints.
(function(root){
  'use strict';
  const reviewed='2026-12-16';
  const publishers={
    SWE:['SVT','www.svt.se'],NOR:['Aftenposten','www.aftenposten.no'],
    FIN:['Yle','yle.fi'],DNK:['The Copenhagen Post','cphpost.dk'],
    ISL:['RÚV','www.ruv.is'],EST:['ERR','news.err.ee'],
    LVA:['LSM','eng.lsm.lv'],LTU:['LRT','www.lrt.lt']
  };
  const entries=[
    {id:'adsb',name:'ADSB.lol',group:'Aviation',policy:'Review',access:'cache',
      license:'ODbL 1.0 · API terms separate',url:'https://www.adsb.lol/sponsor',
      use:'Existing staging cache only. Commercial API use requires sponsorship. Confirm public display, cloud hosting and regional scope with the provider before expansion.',
      retention:'Snapshot TTL 1 hour · maximum display age 10 min. Local derived history is separate.',
      credit:'ADSB.lol · ODbL 1.0. Review share-alike obligations for derived databases.',
      cost:'Account billing unknown. Clearance is an option at €20/month, billed at US$24 via GitHub. No SLA included.',
      budget:'5 min schedule · up to 288 attempts/day. Actual provider allowance requires a reported daily window.'},
    {id:'ais',name:'Fintraffic / Digitraffic',group:'Maritime',policy:'Open',access:'cache',
      license:'CC BY 4.0',url:'https://www.digitraffic.fi/en/terms-of-service/',
      use:'Public display with attribution. Civil type selection only. Incomplete reception and unverified vessel type.',
      retention:'Latest selection · display up to 20 min per sample and 30 min per position. Up to 36 aggregate samples within 6 h, including local regional counts. Central hourly regional counts for today and 90 prior UTC dates. Local counts fill gaps.',
      credit:'© Fintraffic / Digitraffic · CC BY 4.0 · filtered and rounded to 0.01°.',
      cost:'Open data · hosting costs excluded.',
      budget:'Two calls per 10 min cycle · local cap 288 attempts per UTC day. Provider balance unknown.'},
    {id:'density',name:'EMODnet',group:'Maritime',policy:'Open',access:'asset',
      license:'CC BY 4.0',url:'https://emodnet.ec.europa.eu/en/human-activities',
      use:'Historical 2023 vessel density only. Four classes. No inference about current traffic.',
      retention:'Static regional images packaged with this release.',
      credit:'© EU · EMODnet / Cogea Srl · CC BY 4.0 · regional crop and reprojection.',
      cost:'Open data · hosting costs excluded.',budget:'No runtime provider calls.'},
    {id:'osm',name:'OpenStreetMap',group:'Base map',policy:'Open',access:'tiles',
      license:'ODbL 1.0 · tile policy applies',url:'https://operations.osmfoundation.org/policies/tiles/',
      use:'Interactive map only. Keep attribution visible. Reassess hosting before scaling.',
      retention:'Respect HTTP cache headers. No bulk download or offline tile pack.',
      credit:'© OpenStreetMap contributors',cost:'Community tile service · no guaranteed availability.',
      budget:'On demand · provider capacity unknown.'},
    {id:'sky',name:'OpenSky Network',group:'Aviation',policy:'Paused',access:'none',
      license:'Public staging requires a licence',
      use:'Free private development excludes this public site and shared cloud hosting. Written scope and restart approval required.',
      retention:'No collection. Short operational caching only if authorised. No raw archive or redistribution. Agree statistics and tracks separately.',
      credit:'Provider credit, link and Schäfer et al. (IPSN 2014) required if enabled.',
      cost:'No subscription confirmed. Obtain a current commercial quote.',budget:'No requests from staging.'},
    {id:'seDocs',name:'Sveriges riksdag',group:'Publications',policy:'Open',access:'evidence',reviewed:'2026-12-17',
      license:'Parliament open data · attribution required',url:'https://www.riksdagen.se/sv/dokument-och-lagar/riksdagens-oppna-data/anvandarstod/anvandningsvillkor/',
      use:'Selected written question titles and dates only. Questions do not establish events.',
      retention:'Dated static index plus latest automatic selection. Stale after 2 h. Automatic results hidden after 24 h.',credit:'Source: The Swedish Parliament · Sveriges riksdag',
      cost:'Open data',budget:'One shared collection per hour at most.'},
    {id:'euDocs',name:'European Commission',group:'Publications',policy:'Open',access:'evidence',reviewed:'2026-12-17',
      license:'CC BY 4.0 for EU-owned content unless stated otherwise',url:'https://commission.europa.eu/legal-notice_en',
      use:'Selected Press Corner titles and dates. Exclude third-party works, images and logos.',
      retention:'Dated static index plus latest automatic selection. Stale after 2 h. Automatic results hidden after 24 h.',credit:'© European Union · European Commission · CC BY 4.0 · selected metadata',
      cost:'Open data',budget:'One shared collection per hour at most.'},
    ...[
      ['prop','Sveriges riksdag · Bills','Parliament open data','https://www.riksdagen.se/sv/dokument-och-lagar/riksdagens-oppna-data/anvandarstod/anvandningsvillkor/','Government bill titles and dates'],
      ['no','Stortinget','NLOD','https://data.stortinget.no/om-datatjenesten/bruksvilkar/','Case titles and update dates · session 2026–27'],
      ['council','Council of the EU','Attribution, preserve meaning and indicate changes','https://www.consilium.europa.eu/en/about-site/copyright/','Press titles and permalink dates']
    ].map(([key,name,license,url,use])=>({id:key+'Docs',name,license,url,use,reviewed:'2026-12-18',
      group:'Publications',policy:'Open',access:'evidence',credit:name+' · selected metadata',
      retention:'Latest selection. Stale after 2 h. Hidden after 24 h.',cost:'Open data',budget:'One shared collection per hour at most.'})),
    ...Object.entries(publishers).map(([id,[name,host]])=>({
      id,group:'Regional press',name,policy:'Review',access:'regional',credit:name+' · direct links',
      url:id==='FIN'?'https://yle.fi/aihe/a/20-10008076':'https://'+host+'/',
      license:'Publisher rights reserved · review before wider use',
      use:'Free staging only. Derived subject labels, dates and links. No publisher text or media displayed.',
      retention:'Latest link sample · 24 h display window. Daily totals for today and 90 prior UTC dates.',
      cost:'No paid access configured',budget:'One shared collection per hour at most.',reviewed:'2026-12-18'
    })),
    {id:'news',name:'GDELT & event feed',group:'News',policy:'Paused',access:'none',
      license:'Rights unconfirmed',url:'https://www.gdeltproject.org/',
      use:'Remote news and production feed connections blocked by staging policy. Underlying publisher rights must be reviewed.',
      retention:'No new remote feed data via this dashboard.',credit:'Retain publisher and original link for each permitted item.',
      cost:'Unknown',budget:'Remote connections blocked.'},
    {id:'infra',name:'Infrastructure feed',group:'Context',policy:'Paused',access:'none',
      license:'Rights unconfirmed',use:'Production feed blocked in staging. Local context may still appear.',
      retention:'No staging ingestion from the production service.',credit:'Review each underlying source before activation.',
      cost:'Unknown',budget:'Remote connections blocked.'},
    {id:'earth',name:'Copernicus EMS',group:'Earth observation',policy:'Review',access:'reference',
      license:'Source-specific terms',url:'https://mapping.emergency.copernicus.eu/',
      use:'Bundled activation catalogue for context. Review individual rights before redistributing products.',
      retention:'Static catalogue in staging assets.',credit:'Copernicus Emergency Management Service · preserve references.',
      cost:'Billing unknown',budget:'Bundled catalogue · external updates outside this view.'},
    {id:'demo',name:'Demo & test layers',group:'Simulation',policy:'Test only',access:'reference',
      license:'Staging fixtures',use:'Demonstration only. Exclude from verified observations and operational conclusions.',
      retention:'Bundled fixtures. User imports require their own provenance checks.',credit:'Label as test data.',
      cost:'No provider subscription',budget:'Local fixtures.'}
  ].map(e=>Object.freeze({reviewed,expires:null,...e}));
  const index=new Map(entries.map(e=>[e.id,e]));
  // The client may narrow access only. Server permissions remain independent.
  function allowed(e,access,now){
    if(!e||!['Open','Review'].includes(e.policy)||!['tiles','cache','asset','evidence','regional'].includes(access)||e.access!==access)return false;
    if(e.policy==='Review'&&e.id!=='adsb'&&!(access==='regional'&&Object.hasOwn(publishers,e.id)))return false;
    if(e.expires===null)return true;
    const end=Date.parse(e.expires);
    return Number.isFinite(end)&&new Date(end).toISOString()===e.expires&&end>now;
  }
  const localKey=id=>'nw.staging.pause.'+id;
  function muted(id){
    try{return root.sessionStorage?.getItem(localKey(id))==='1';}
    catch{return false;}
  }
  function permits(id,access){
    return allowed(index.get(id),access,Date.now())&&!muted(id);
  }
  function estimate(minutes){
    if(![5,10,15,30].includes(minutes))return null;
    const calls=1440/minutes;
    return {calls,percent:Math.round(calls*1000/6000)/10};
  }
  if(typeof module==='object'&&module.exports){module.exports={entries,allowed,permits,estimate};return;}
  root.NWLicense=Object.freeze({permits,publishers});
  const get=id=>document.getElementById(id);
  const dialog=get('licenseDialog'),launch=get('licenseOpen');
  if(!dialog||!launch)return;
  document.body.append(dialog);
  const node=(tag,text)=>{const x=document.createElement(tag);x.textContent=text;return x;};
  let active=entries[0],filter='All';
  const options=['All','Review','Open','Paused','Test only'];
  function readings(id){
    if(id==='adsb'){
      const {d,q}=root.NWHealth?.snapshot()||{};
      return [['Last cache reading',d?.label||'Unknown'],['Source check',d?.checked||'Unknown'],
        ['Attempts / 401 / 429',[q?.attempts,q?.unauthorized,q?.limited].map(n=>n??'—').join(' / ')],
        ['Measured since',d?.since||'Unknown'],['Provider daily limit',q?.daily?q.limit:'Unknown'],
        ['Reported remaining',q?.left??'Unknown'],['Retry policy',q?.policy||'Unknown'],['Retry deadline',d?.deadline||'Unknown']];
    }
    if(id==='ais'){
      const m=root.NWAIS?.metrics?.();
      return [['Cache',m?.state||'Unknown'],['Last attempt',m?.checked||'Unknown'],['Attempts / 429 today',m?.usage||'Unknown']];
    }
    return [];
  }
  function populate(target,rows){
    target.replaceChildren(...rows.flatMap(([k,v])=>[node('dt',k),node('dd',v)]));
  }
  function update(){
    populate(get('licenseLive'),readings(active.id));
  }
  function detail(){
    const e=active;
    get('licenseName').textContent=e.name;
    const permitted=allowed(e,e.access,Date.now());
    get('licenseLocal').hidden=!permitted;
    get('licenseToggle').textContent=muted(e.id)?'Resume in tab & reload':'Pause in tab & reload';
    get('licenseNote').textContent='Local display only. Shared collectors and schedules are unchanged.';
    get('licenseTag').textContent=e.policy;
    get('licenseTag').dataset.policy=e.policy;
    get('licenseUse').textContent=(permitted&&muted(e.id)?'Paused in this tab. ':'')+e.use;
    populate(get('licenseTerms'),[['Licence',e.license],['Attribution',e.credit],['Retention',e.retention],
      ['Cost',e.cost],['API budget',e.budget],['Reviewed',e.reviewed],['Expiry',e.expires||'No date recorded']]);
    update();
    const link=get('licenseLink');
    link.hidden=!e.url;
    if(e.url)link.href=e.url;else link.removeAttribute('href');
    get('licensePlan').hidden=e.id!=='adsb';
    get('licenseDetail').scrollTop=0;
  }
  function render(){
    const list=entries.filter(e=>filter==='All'||e.policy===filter);
    if(!list.includes(active))active=list[0];
    const select=get('licenseSelect');
    select.replaceChildren(...list.map(e=>new Option(e.name,e.id)));
    select.value=active.id;
    get('licenseList').replaceChildren(...list.map(e=>{
      const b=node('button',''),badge=node('small',e.policy);
      badge.dataset.policy=e.policy;
      b.type='button';b.dataset.source=e.id;
      b.setAttribute('aria-pressed',String(e===active));
      b.append(node('b',e.name),node('span',e.group),badge);
      b.onclick=()=>{active=e;render();get('licenseList').querySelector('[aria-pressed=true]').focus({preventScroll:true});};
      return b;
    }));
    for(const b of get('licenseFilters').children)b.setAttribute('aria-pressed',String(filter===b.dataset.filter));
    detail();
  }
  for(const name of options){
    const n=entries.filter(e=>name==='All'||e.policy===name).length;
    const b=node('button',name+' · '+n);
    b.type='button';b.dataset.filter=name;
    b.onclick=()=>{filter=name;render();};
    get('licenseFilters').append(b);
  }
  get('licenseSelect').onchange=event=>{active=index.get(event.target.value);render();};
  function budget(){
    const result=estimate(Number(get('licenseMinutes').value));
    get('licenseEstimate').textContent=result?result.calls+' calls/day · '+result.percent+'% of 6,000':'Unknown';
  }
  get('licenseMinutes').onchange=budget;
  get('licenseToggle').onclick=()=>{
    if(!allowed(active,active.access,Date.now()))return;
    try{
      const k=localKey(active.id);
      if(muted(active.id))root.sessionStorage.removeItem(k);
      else root.sessionStorage.setItem(k,'1');
      root.location.reload();
    }catch{get('licenseNote').textContent='Tab storage unavailable. No change applied.';}
  };
  get('licenseExport').onclick=()=>{
    // Export only static, public fields. Exclude runtime payloads and local state.
    const url=URL.createObjectURL(new Blob([JSON.stringify({scope:'staging',entries},null,2)],{type:'application/json'}));
    const a=node('a','');a.href=url;a.download='nordicwatch-staging-sources.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  launch.onclick=()=>{render();budget();dialog.showModal();};
  get('licenseClose').onclick=()=>dialog.close();
  dialog.addEventListener('keydown',e=>{if(e.key==='Escape')e.stopPropagation();});
  dialog.onclose=()=>launch.focus({preventScroll:true});
  setInterval(()=>{if(dialog.open&&!document.hidden)update();},10000);
})(globalThis);
