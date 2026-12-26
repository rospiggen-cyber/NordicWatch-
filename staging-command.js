// Display only. The workspace consumes existing diagnostics and never starts a feed.
(function(root){
  'use strict';
  const definitions=[
    ['changes','Significant changes','M3 17l6-6 4 4 8-10M14 5h7v7'],
    ['patterns','Emerging patterns','M2 12h5l3-8 4 16 3-8h5'],
    ['areas','Areas requiring attention','M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0'],
    ['confidence','Confidence level','M4 19v-4m5 4v-8m5 8V7m5 12V3'],
    ['latest','Latest verified observations','M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2']
  ];
  const utc=t=>new Date(t).toISOString().slice(0,19).replace('T',' ')+' UTC';
  // Ordinal evidence strength at snapshot time, never an event probability.
  function confidence(now,{scope,feed,at,coverage,usable,reason,partial=false}){
    const limit=feed==='ais'?20:feed==='air'?10:0;
    const age=now-at;
    const valid=limit>0&&Number.isSafeInteger(now)&&Number.isSafeInteger(at)&&at>0&&age>=0&&age<=limit*60000;
    const eligible=valid&&usable===true;
    const ageing=valid&&age>limit*30000;
    const level=!eligible?'Unknown':ageing||partial?'Low':'Limited';
    const why=!eligible?reason||'Comparable evidence unavailable.':
      ageing?'Sample past half its freshness window.':partial?'Only part of the comparison window is usable.':
      'One partial source. Independent confirmation is missing.';
    const factors=[
      ['Freshness',valid?Math.floor(age/60000)+' min '+Math.floor(age/1000%60)+' s old · '+limit+' min limit':
        limit?'No validated current sample':'Outside observation scoring'],
      ['Coverage',coverage],
      ['Source quality',valid?(feed==='ais'?'Fintraffic · filtered civil AIS':'ADSB.lol · delayed cache')+' · source and format checked':
        limit?'Current source checks unavailable':'No eligible observation source'],
      ['Independent confirmation','None established for this finding']
    ];
    return {scope,level,why,factors};
  }
  function situation(now,health,air,sea,review){
    const marked=x=>x&&(x.demo||x.fixture||x.test||x.synthetic||x.traceTest||x.mock);
    const fresh=(at,age)=>Number.isSafeInteger(at)&&at<=now&&now-at<=age;
    const hasAir=!marked(air)&&health?.d?.tone==='ok'&&fresh(air?.at,600000)&&Number.isSafeInteger(air.count)&&air.count>=0;
    const hasSea=!marked(sea)&&sea?.state==='Cached · partial'&&fresh(sea.sampleAt,1200000)&&
      Number.isInteger(sea.count)&&sea.count>0&&sea.count<=300;
    const observations=[];
    if(hasSea)observations.push({at:sea.sampleAt,text:sea.count+' civil AIS positions',source:'Fintraffic / Digitraffic · CC BY 4.0 · filtered, rounded'});
    if(hasAir)observations.push({at:air.at,text:air.count+' aircraft in selection',source:'ADSB.lol · delayed Nordic sample'});
    observations.sort((a,b)=>b.at-a.at);
    const sample=hasSea&&!marked(review)&&!marked(review?.overall)&&(review?.eligible?review.selected:review?.overall?.n)===sea.count&&review.at===sea.sampleAt?review:null;
    const total=sample?.overall;
    const unit=sample?.eligible?' eligible':' selected';
    const regions=sample?.regional||[];
    const ranked=regions.filter(r=>r.n&&r.name!=='Other areas').sort((a,b)=>b.n-a.n);
    const largest=ranked[0];
    const context=largest?(sample.eligible?'Eligible at capture · ':'Selected at capture · ')+largest.name+' '+largest.n+' of '+total.n+'.':'Insufficient regional history.';
    const flags=regions.filter(r=>r.flag);
    const usable=regions.filter(r=>!r.reason);
    const comparable=total&&!total.reason;
    const reason=total?.reason||'No comparable current AIS sample.';
    const limited=total?.capped;
    const why=limited?'Map limit reached. Full AIS counts unavailable.':reason;
    const evidence=r=>r.reason||(r.n+unit+' · median '+r.base+' · threshold ±'+r.threshold+
      '. Earlier counts, newest first: '+r.prior.map((n,i)=>n+' ('+utc(r.times[i])+')').join(', ')+'.');
    const rule='Review only. The difference must reach the largest of 5, 25% of the median or 3 median absolute deviations, rounded up. Requires 3–6 uncapped prior samples 5–15 minutes apart.';
    const label=sample?.eligible?'Fintraffic / Digitraffic · '+utc(sample.at)+' · '+total.n+' eligible before map selection · '+sample.selected+' selected.':sample?'Fintraffic / Digitraffic · '+utc(sample.at)+' · all types at collection.':'Civil AIS · coverage unknown.';
    const notes=[label,total?evidence(total):why,rule];
    const availability=[!hasAir?'Air data missing':'',!hasSea?'Civil AIS missing':''].filter(Boolean).join(' · ')||'Partial air and maritime coverage';
    const trend={scope:'AIS comparison',feed:'ais',at:hasSea?sea.sampleAt:null,
      coverage:comparable?total.prior.length+' earlier uncapped samples · partial reception':why,
      usable:!!comparable,reason:why};
    const regionalScore={...trend,scope:'Regional AIS',usable:usable.length>0,partial:usable.length<regions.length,
      coverage:regions.length?usable.length+' of '+regions.length+' areas comparable':why,
      reason:regions.length?'No comparable regions.':why};
    const latestScores=[
      {scope:'Civil AIS',feed:'ais',at:hasSea?sea.sampleAt:null,usable:hasSea,
        coverage:hasSea?sea.count+' selected · partial reception':'Missing',reason:'No validated civil AIS sample.'},
      {scope:'Nordic ADS-B',feed:'air',at:hasAir?air.at:null,usable:hasAir,
        coverage:hasAir?air.count+' in selection · partial reception':'Missing',reason:'No validated air sample.'}
    ];
    const rating=confidence(now,trend);
    const cards={
      changes:[comparable?(total.flag?'AIS change for review':'Below review threshold'):'Not assessable',
        comparable?total.n+unit+' vs median '+total.base+' · ±'+total.threshold:why,notes,total?.flag],
      patterns:[comparable?(total.pattern?(total.diff>0?'Rising selection':'Falling selection'):'No qualifying sequence'):'Not assessable',
        comparable?[...total.prior.slice(0,3).reverse(),total.n].join(' → ')+unit:'Needs four comparable samples.',
        [...notes,'Three successive changes in one direction must also meet the review threshold. This describes the sample only.']],
      areas:[flags.length?flags.map(r=>r.name).join(' · '):usable.length?'Below regional thresholds':'Review unavailable',
        usable.length?usable.length+' of '+regions.length+' areas comparable · '+context:context,
        [label,'Regional coverage is partial. A large share alone does not warrant attention.',
          ...regions.map(r=>r.name+' · '+(r.reason&&r.n?r.n+unit+'. ':'')+evidence(r)),rule],!!flags.length],
      confidence:[rating.level,'AIS comparison · '+rating.why,
        [availability+'.','Qualitative confidence in the AIS trend only. A partial single-source series cannot support high confidence. Air data and publications do not corroborate vessel activity.',...notes]],
      latest:[observations[0]?.text||'No current sample',observations.length?'Sample '+utc(observations[0].at)+(observations[1]?' · '+observations[1].text+' · '+utc(observations[1].at):''):'Observation coverage unknown.',
        ['Observed · source and freshness checks only. Counts refer to selections. Positions are not independently confirmed.',
          ...observations.map(o=>o.text+' · '+utc(o.at)+' · '+o.source),availability+'.']]
    };
    const panels={};
    for(const [id,topic] of definitions){
      const [headline,detail,lines]=cards[id];
      const latest=id==='latest',regional=id==='areas';
      const supported=latest?observations.length>0:regional?usable.length>0:!!comparable;
      const scores=latest?latestScores:[regional?regionalScore:trend];
      panels[id]={topic,headline,detail,lines,at:now,scores,
        kind:!supported?'Unknown':latest?'Observed':'Assessed',
        source:latest?observations.map(o=>o.source).join(' · ')||'Civil AIS and ADS-B unavailable':'Fintraffic / Digitraffic · CC BY 4.0 · civil AIS',
        quality:latest?'Freshness limits · AIS 20 min, ADS-B 10 min. Valid sources · '+observations.length:
          (sample?total.n+unit+' · '+utc(sample.at):'No matching validated series.')+
          (regional?' '+usable.length+' of '+regions.length+' areas comparable.':sample?' '+total.prior.length+' comparable earlier samples.':''),
        uncertainty:!supported?'Unknown · insufficient evidence.':latest?'Partial coverage · independent confirmation unavailable.':confidence(now,scores[0]).level+' confidence · reception can change the count.',
        gaps:latest?availability:regional&&regions.length?regions.length-usable.length+' areas without a comparison. See regional evidence.':
          !supported?why:'Coverage outside the sampled selection is unknown.'};
    }
    return {cards,availability,panels};
  }
  const ids=definitions.map(d=>d[0]);
  function layout(raw){
    const unique=list=>[...new Set(Array.isArray(list)?list.filter(x=>ids.includes(x)):[])];
    const order=unique(raw?.order),off=unique(raw?.off);
    return {order:[...order,...ids.filter(k=>!order.includes(k))],off:off.length===ids.length?[]:off};
  }
  if(typeof module==='object'&&module.exports){module.exports={layout,situation,confidence};return;}
  const get=id=>document.getElementById(id),center=get('commandCenter');
  if(!center||!document.body.classList.contains('nw-layout'))return;
  const store=root.NordicWatchStorage,key='nw.staging.command.v2';
  let prefs=layout();
  try{prefs=layout(JSON.parse(store.getItem(key)));}catch{/* Defaults remain usable. */}
  function button(text,run){
    const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=run;return b;
  }
  const closeMobile=()=>{if(get('mobileIntelPanel').classList.contains('mobile-open'))get('mobileIntelClose').click();};
  const system=get('ccSystem'),proof=get('ccProof'),health=get('nwHealth');
  document.body.append(system,proof);
  get('ccDiagnostics').append(health,get('licenseOpen'));
  health.open=true;
  const route=()=>{
    if(location.hash==='#system-health'){
      if(!system.open)system.showModal();
      system.scrollTop=0;
    }else if(system.open)system.close();
  };
  function openHealth(){
    if(location.hash!=='#system-health')location.hash='system-health';
    route();
  }
  root.NWSystemHealth=openHealth;
  get('ccStatus').onclick=openHealth;
  get('ccReturn').onclick=()=>system.close();
  system.onclose=()=>{
    if(location.hash==='#system-health')history.replaceState(null,'',location.pathname+location.search);
  };
  addEventListener('hashchange',route);
  for(const dialog of [system,proof])dialog.addEventListener('keydown',e=>{if(e.key==='Escape')e.stopPropagation();});
  get('ccProofClose').onclick=()=>proof.close();
  // Freeze the evidence with the finding. Background updates only update the tiles.
  function showEvidence(model){
    const {topic,headline,detail,kind,source,quality,uncertainty,gaps,at,lines,links=[]}=model;
    for(const [key,value] of Object.entries({Topic:topic,Finding:headline,Explanation:detail,Kind:kind,
      Origin:source,Quality:quality,Uncertainty:uncertainty,Gaps:gaps,AsOf:'Snapshot · '+utc(at)})){
      get('cc'+key).textContent=value;
    }
    get('ccKind').dataset.kind=kind;
    get('ccAsOf').dateTime=new Date(at).toISOString();
    const ratings=get('ccRatings');
    ratings.replaceChildren();
    for(const input of model.scores){
      const score=confidence(at,input);
      const box=document.createElement('article');
      box.dataset.level=score.level;
      const title=document.createElement('strong'),badge=document.createElement('b');
      badge.textContent=score.level;
      title.append(score.scope,badge);
      const why=document.createElement('p');
      why.textContent=score.why;
      box.append(title,why);
      for(const [label,value] of score.factors){
        const row=document.createElement('div'),name=document.createElement('span');
        name.textContent=label;
        row.append(name,value);
        box.append(row);
      }
      ratings.append(box);
    }
    const basis=get('ccBasis');
    basis.replaceChildren(...lines.map(text=>{
      const p=document.createElement('p');p.textContent=text;return p;
    }));
    for(const link of links)basis.append(link.cloneNode(true));
    proof.showModal();proof.scrollTop=0;
  }
  root.NWEvidence=showEvidence;
  root.NWConfidence=confidence;
  let panels;
  function jump(id){showEvidence(panels[id]);}
  function returnHome(){
    get('mobileIntelPanel').scrollTop=0;
    get('ccHeading').focus({preventScroll:true});
  }
  get('ccHeading').tabIndex=-1;
  const home=button('Command Center',returnHome);
  home.id='ccHome';home.setAttribute('aria-controls','commandCenter');
  get('activityDetails').before(home);
  const mobileHome=button('Command Center',returnHome);
  mobileHome.id='ccMobileHome';
  document.querySelector('.mobile-sheet-head b')?.replaceWith(mobileHome);
  const tiles=new Map();
  for(const [id,title,path] of definitions){
    const b=button('',()=>jump(id)),name=document.createElement('span');
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    const line=document.createElementNS(svg.namespaceURI,'path');
    svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
    line.setAttribute('d',path);svg.append(line);name.append(svg,title);
    b.dataset.module=id;b.append(name,document.createElement('strong'),document.createElement('small'));
    tiles.set(id,b);
  }
  function display(id,value,note,tone=''){
    const b=tiles.get(id);b.dataset.tone=tone;
    b.querySelector('strong').textContent=value;b.querySelector('small').textContent=note;
  }
  function refresh(){
    const h=root.NWHealth?.snapshot(),a=root.NWAIS?.metrics(),p=root.NWPublicationMetrics?.(),q=h?.q;
    const review=root.NWAIS?.review();
    const {cards,availability,panels:next}=situation(Date.now(),h,root.NWAirSummary,a,review);
    get('ccSample').textContent=review?.eligible&&review.at===a?.sampleAt&&review.selected===a?.count?
      'Civil AIS · '+review.overall.n+' eligible at capture · '+review.selected+' selected for map · partial coverage':
      'Civil AIS · pre-selection totals unavailable';
    get('ccClock').textContent=new Date().toISOString().slice(11,16)+' UTC';
    get('ccAvailability').textContent=availability;
    get('ccTechnical').textContent=[
      'Civil AIS · '+(a?.state||'Unknown'),
      'Publication index · '+(p?.state||'Unknown'),
      'Specialist gaps · '+(p?.total===10?p.gaps+' / 10':'Unknown'),
      'ADS-B daily limit · '+(q?.daily?q.limit:'Unknown')
    ].join('   /   ');
    for(const [id,[value,note,,flag]] of Object.entries(cards)){
      display(id,value,note,flag?'warn':id==='latest'&&value!=='No current sample'?'ok':'');
    }
    panels=next;
    return cards;
  }
  function save(focus){
    get('ccFeedback').textContent=store.setItem(key,JSON.stringify(prefs))?'Saved locally':'Session only';
    render();
    if(focus)get('ccOptions').querySelector(focus)?.focus({preventScroll:true});
  }
  function render(){
    const options=get('ccOptions'),grid=get('ccGrid');
    options.replaceChildren();grid.replaceChildren();
    prefs.order.forEach((id,index)=>{
      const visible=!prefs.off.includes(id),title=definitions.find(d=>d[0]===id)[1];
      if(visible)grid.append(tiles.get(id));
      const row=document.createElement('div'),label=document.createElement('label'),check=document.createElement('input');
      row.dataset.id=id;check.type='checkbox';check.checked=visible;
      check.disabled=visible&&prefs.off.length===ids.length-1;
      check.onchange=()=>{
        prefs.off=check.checked?prefs.off.filter(x=>x!==id):[...prefs.off,id];
        save('[data-id="'+id+'"] input');
      };
      label.append(check,title);row.append(label);
      for(const delta of [-1,1]){
        const to=index+delta,dir=delta<0?'up':'down';
        const move=button(delta<0?'↑':'↓',()=>{
          [prefs.order[index],prefs.order[to]]=[prefs.order[to],prefs.order[index]];
          save('[data-id="'+id+'"] '+(to===0||to===ids.length-1?'input':'[data-dir="'+dir+'"]'));
        });
        move.setAttribute('aria-label','Move '+title+' '+dir);move.dataset.dir=dir;
        move.disabled=to<0||to>=ids.length;row.append(move);
      }
      options.append(row);
    });
    refresh();
  }
  get('betaSave').onclick=()=>{
    const note=get('betaText').value.trim(),status=get('betaStatus');
    if(!note){status.textContent='Describe the result first.';return;}
    if(/sk-lol-|https?:\/\/|api[-_ ]?key|bearer\s/i.test(note)){
      status.textContent='Remove links and possible credentials first.';return;
    }
    const data=[get('brandVersion').textContent.trim(),get('betaTopic').value,note].join('\n\n');
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([data],{type:'text/plain;charset=utf-8'}));
    link.download='nordicwatch-feedback.txt';link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    status.textContent='Download requested. Share the file manually after review.';
  };
  get('ccCustomize').onclick=()=>{
    const edit=get('ccEdit');edit.hidden=!edit.hidden;
    get('ccCustomize').textContent=edit.hidden?'Customize':'Done';
    get('ccCustomize').setAttribute('aria-expanded',String(!edit.hidden));
  };
  get('ccReset').onclick=()=>{prefs=layout();save();};
  get('ccOverview').onclick=()=>{closeMobile();get('showDashboard').click();};
  get('ccMap').onclick=()=>{closeMobile();get('mapViews').click();};
  get('ccLicense').onclick=()=>get('licenseOpen').click();
  render();center.hidden=false;route();
  for(const event of ['nw-health-render','nw-situation','visibilitychange'])document.addEventListener(event,refresh);
  new MutationObserver(refresh).observe(get('specialistFilter'),{subtree:true,childList:true});
  get('bulletinDialog').addEventListener('close',refresh);
  setInterval(refresh,15000);
})(globalThis);
