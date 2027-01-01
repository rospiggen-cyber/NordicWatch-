// Display-only comparison of validated aggregate snapshots and public document revisions.
(function(root){
  'use strict';
  const limit=10000000;
  const count=n=>Number.isSafeInteger(n)&&n>=0&&n<=limit;
  const time=t=>Number.isSafeInteger(t)&&t>=1e12;
  const stamp=t=>new Date(t).toISOString().slice(0,19).replace('T',' ')+' UTC';
  function sample(input,at,sea){
    if(!input||!time(input.at)||input.at>at||at-input.at>(sea?1200000:600000)||
      !count(input.total)||sea&&!input.total||input.traceTest||input.test||input.demo||input.fixture||input.mock||input.synthetic)return null;
    return {at:input.at,total:input.total};
  }
  function review(raw,now){
    if(!raw||!time(raw.at)||raw.at>now||raw.traceTest||raw.test||raw.demo||raw.fixture||raw.synthetic||raw.mock)return null;
    const ids=raw.docs;
    const valid=Array.isArray(ids)&&ids.length>0&&ids.length<=200&&ids.every(id=>typeof id==='string'&&
      /^(H[A-Z]11[1-9]\d{0,5}|(?:ip|speech)_\d{2}_\d{1,6})@\d{4}-\d\d-\d\d(?:T\d\d:\d\d:\d\dZ)?$/.test(id));
    return {at:raw.at,sea:sample(raw.sea,raw.at,true),air:sample(raw.air,raw.at,false),
      docs:valid?[...new Set(ids)]:null,gaps:count(raw.gaps)&&raw.gaps<=10?raw.gaps:null};
  }
  function difference(before,after,hasReview){
    if(!after)return {gap:true,title:before?'Coverage lost':'Unknown',detail:'No current validated sample.'};
    if(!before)return {gap:true,title:hasReview?'Now available':'No comparison',detail:'Earlier sample unavailable.'};
    if(after.at<before.at)return {gap:true,title:'Older sample',detail:'Comparison withheld.'};
    if(after.at===before.at)return {gap:before.total!==after.total,title:before.total===after.total?'Same sample':'Conflicting counts',detail:'No newer observation.'};
    const delta=after.total-before.total;
    return {title:delta?(delta>0?'+':'')+delta+(Math.abs(delta)===1?' position':' positions'):'Same count',detail:before.total+' → '+after.total+' · distinct samples',changed:delta!==0};
  }
  function publications(a,b){
    if(!a||!b)return null;
    return {added:b.filter(id=>!a.includes(id)),removed:a.filter(id=>!b.includes(id))};
  }
  if(typeof module==='object'&&module.exports){module.exports={review,difference,publications};return;}
  const get=id=>document.getElementById(id),desk=get('deltaDesk'),store=root.NordicWatchStorage;
  if(!desk||!get('changed'))return;
  document.body.append(desk);
  const key='nw.staging.review.v1',legacy=get('changed').onclick;
  const el=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
  let temporary=false,displayed;
  function card(name,title,detail,lines,gap,model){
    const row=el('article',''),proof=el('details','');
    row.dataset.gap=String(gap);
    proof.append(el('summary','Evidence & limits'));
    for(const text of lines)proof.append(el('p',text));
    row.append(el('h3',name),el('strong',title),el('p',detail),proof);
    const button=el('button','Evidence Panel ›');
    button.type='button';button.setAttribute('aria-haspopup','dialog');
    button.onclick=()=>root.NWEvidence({topic:name,headline:title,detail,lines:[...lines,...model.notes],
      links:proof.querySelectorAll('a'),...model});
    row.append(button);
    get('deltaCards').append(row);
    return proof;
  }
  function capture(now,docs){
    const a=root.NWAirSummary,h=root.NWHealth?.snapshot(),p=root.NWPublicationMetrics?.();
    return review({at:now,sea:root.NWBaseline?.selection(),
      air:h?.d.tone==='ok'&&a?{at:a.at,total:a.count}:null,docs:docs.map(d=>d.key),
      gaps:p?.total===10?p.gaps:null},now);
  }
  function render(){
    const now=Date.now(),docs=root.NWPublicationIndex?.()||[],current=capture(now,docs);
    const days=Number(get('deltaPeriod').value);
    let prior=null;
    try{prior=review(JSON.parse(store.getItem(key)),now);}catch{/* Unusable checkpoint. */}
    if(days){
      const historical=current.sea&&root.NWBaseline?.selection(days);
      prior=historical?review({at:historical.at,sea:historical},now):null;
    }
    const ready=!!(current.sea||current.air||current.docs);
    get('deltaSave').disabled=!!days||!ready;
    displayed=ready&&!days?current:null;
    get('deltaCards').replaceChildren();
    get('deltaStamp').textContent='Viewed '+stamp(now)+(prior?' · compared with '+stamp(prior.at):'')+
      (days?' · same UTC hour':' · '+(temporary?'Session only':'This browser'));
    const snapshot={at:now,notes:['Viewed · '+stamp(now),prior?'Reference · '+stamp(prior.at):'Reference unavailable.']};
    let changes=0,unavailable=0;
    for(const [id,title,source] of [
      ['sea','Civil AIS · Baltic selection','© Fintraffic / Digitraffic · CC BY 4.0 · eligible positions before the map limit of 300. Reception varies.'],
      ['air','Air · Nordic selection','ADSB.lol · delayed cache. Incomplete coverage.']
    ]){
      if(days&&id==='air')continue;
      const a=prior?.[id],b=current[id],result=difference(a,b,!!prior);
      if(result.changed)changes++;
      if(result.changed===undefined)unavailable++;
      card(title,result.title,(b?b.total+' now · ':'')+result.detail,
        [source,'Before · '+(a?a.total+' · '+stamp(a.at):'Unknown'),'Current · '+(b?b.total+' · '+stamp(b.at):'Unknown')],result.gap,{
          scores:[{scope:'Count comparison',feed:id==='sea'?'ais':'air',at:b?.at,
            usable:result.changed!==undefined,coverage:result.detail,reason:result.detail}],
          ...snapshot,source,kind:result.gap?'Unknown':result.changed===undefined?'Observed':'Assessed',
          quality:(id==='sea'?'20':'10')+' min freshness limit at each review. '+(days?'Matched by UTC hour.':'Local reference.'),
          uncertainty:result.changed===undefined?'Unknown · no distinct comparable pair.':'Count difference only. Reception varies.',
          gaps:result.gap?result.detail:'Activity outside the selection is unknown.'});
    }
    if(!days){
      const delta=publications(prior?.docs,current.docs);
      const added=docs.filter(d=>delta?.added.includes(d.key));
      if(!delta)unavailable++;
      else if(added.length||delta.removed.length)changes++;
      const proof=card('Publication index',delta?added.length+' added · '+delta.removed.length+' removed':'No comparison',
        (current.docs?.length??'Unknown')+' in curated selection · '+(root.NWPublicationMetrics?.().state||'Unknown'),
        ['Sveriges riksdag and European Commission. Changes refer to document ID and date. Removed titles may have left the selection. Publication is not confirmation of an event.'],!delta,{
          scores:[{scope:'Event confidence',coverage:'Curated publications only',reason:'An index change cannot verify an event.'}],
          ...snapshot,kind:delta?'Observed':'Unknown',source:'Sveriges riksdag · European Commission',
          quality:'Curated document revisions. Only additions have links below.',
          uncertainty:'Event verification unknown. A document records a publication only.',
          gaps:delta?'The index is selective. Removed entries may still exist.':'Two valid document selections required.',
          notes:[...snapshot.notes,...(delta?.removed||[]).map(id=>'Left selection · '+id)]});
      for(const doc of added){
        const link=el('a',doc.date+' · '+doc.publisher+' · '+doc.title);link.href=doc.url;
        link.target='_blank';link.rel='noopener noreferrer';proof.append(link);
      }
      const a=prior?.gaps,b=current.gaps;
      card('Coverage · mixed staging checks',a!=null&&b!=null?a+' → '+b+' gaps':'No comparison',
        b==null?'Current coverage unknown':b+' of 10 without current counts',
        ['Includes staging test layers. A gap describes a missing count. It is not a change in activity.'],a==null||b==null,{
          scores:[{scope:'Activity confidence',coverage:'Mixed staging checks',reason:'Test data excluded from scoring.'}],
          ...snapshot,kind:'Mixed test data',source:'NordicWatch · staging Scan Cards',
          quality:'Diagnostic counts include test layers.',
          uncertainty:'Unknown · excluded from activity assessments.',
          gaps:b==null?'No complete diagnostic run.':b+' of 10 checks without current counts.'});
    }
    get('deltaSummary').textContent=
      !prior?(days?(current.sea?'No matching sample in local history.':'Current AIS sample unavailable.'):
        ready?'No saved review. Save a starting point for your next visit.':'No validated selection available to save.'):
      unavailable===(days?1:3)?'No comparable updates. Check the sample times and coverage.':
      'Changed selections · '+changes+' / '+((days?1:3)-unavailable)+' comparable. Unavailable · '+unavailable+'. Coverage is shown separately.';
  }
  function open(){
    get('deltaPeriod').value='0';render();desk.showModal();desk.scrollTop=0;
  }
  get('changed').onclick=open;get('deltaOpen').onclick=open;
  get('deltaRefresh').onclick=()=>render();get('deltaSave').onclick=()=>{
    if(!displayed||get('deltaPeriod').value!=='0')return;
    temporary=!store.setItem(key,JSON.stringify(displayed));
    get('deltaSave').disabled=true;
    get('deltaSummary').textContent='Review saved '+(temporary?'for this session only.':'in this browser.')+' The next comparison will use it.';
  };
  get('deltaPeriod').onchange=()=>render();
  get('deltaClose').onclick=()=>desk.close();
  desk.addEventListener('keydown',e=>{if(e.key==='Escape')e.stopPropagation();});
  get('deltaHealth').onclick=()=>{desk.close();root.NWSystemHealth?.();};
  get('deltaBaseline').onclick=()=>{desk.close();get('baselineOpen').click();};
  get('deltaReports').onclick=()=>{
    desk.close();
    if(get('mobileIntelPanel').classList.contains('mobile-open'))get('mobileIntelClose').click();
    legacy?.();
  };
})(globalThis);
