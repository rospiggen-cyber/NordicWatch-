// Display-only document index. Publications never enter the event or score pipeline.
(function(root){
  'use strict';
  const day=86400000;
  const sources={
    se:{name:'Sveriges riksdag',pattern:/^H[A-Z]11[1-9]\d{0,5}$/,url:id=>'https://data.riksdagen.se/dokument/'+id+'.html'},
    eu:{name:'European Commission',pattern:/^(ip|speech)_\d{2}_\d{1,6}$/,url:id=>'https://ec.europa.eu/commission/presscorner/detail/en/'+id}
  };
  const topics=[
    ['energy','Energy','Grid & supply',/fjärrvärme|vindkraft|kraftverk|elnät|energiförsörjning/i],
    ['transport','Transport','Routes & services',/postnord|postservice|flyglinj|järnväg/i],
    ['digital','Information','Digital policy',/cybersäkerhet|information manipulation/i],
    ['resilience','Resilience','Preparedness & resources',/crisis preparedness|resource dependence/i]
  ];
  const fixture=x=>x&&(x.test||x.demo||x.synthetic||x.mock||x.traceTest||x.fixture);
  function parse(data,now){
    const rows=[],seen=new Set(),dates={};
    if(!Array.isArray(data?.items)||fixture(data)||fixture(data.sources))return {rows,dates};
    for(const key of Object.keys(sources)){
      const raw=data.sources?.[key],t=typeof raw==='string'?Date.parse(raw):NaN;
      if(typeof raw==='string'&&Number.isFinite(t)&&t<=now&&new Date(t).toISOString().replace('.000Z','Z')===raw)dates[key]=t;
    }
    for(const item of data.items.slice(0,200)){
      if(!item||fixture(item))continue;
      const {id,source,title,date}=item;
      if(typeof source!=='string'||!Object.hasOwn(dates,source)||typeof id!=='string'||!sources[source].pattern.test(id)||
         typeof title!=='string'||title.length>220||/[<>\x00-\x1f]/.test(title)||typeof date!=='string')continue;
      const at=Date.parse(date);
      if(!Number.isFinite(at)||at>dates[source])continue;
      const iso=new Date(at).toISOString();
      if(date!==(source==='se'?iso.slice(0,10):iso.replace('.000Z','Z')))continue;
      const topic=topics.find(t=>t[3].test(title));
      if(!topic||seen.has(id))continue;
      seen.add(id);
      const age=Math.floor(now/day)-Math.floor(at/day);
      rows.push({id,title,date,at,age,source,topic:topic[0],match:title.match(topic[3])[0],
        publisher:sources[source].name,url:sources[source].url(id),
        kind:source==='se'?'Written question':id.startsWith('speech')?'Speech':'Press release'});
    }
    return {rows:rows.sort((a,b)=>b.at-a.at||a.id.localeCompare(b.id)),dates};
  }
  function filter(rows,{topic,source,days,query}){
    const q=query.trim().toLowerCase();
    return rows.filter(r=>(!topic||r.topic===topic)&&(!source||r.source===source)&&(!days||r.age<days)&&
      [r.title,r.publisher,r.kind,r.id].some(t=>t.toLowerCase().includes(q)));
  }
  function describe(data,now,loading=false){
    const {rows,dates}=parse(data,now);
    const times=Object.values(dates);
    const state=loading?'Loading':!times.length||!rows.length?'Unavailable':
      now-Math.min(...times)>day*2?'Archive only':times.length<2?'Partial snapshot':'Dated snapshot';
    return {rows,dates,state};
  }
  if(typeof module==='object'&&module.exports){module.exports={parse,filter,describe};return;}
  const get=id=>document.getElementById(id);
  const el=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
  const dialog=get('bulletinDialog');
  if(!dialog)return;
  document.body.append(dialog);
  const stamp=t=>new Date(t).toISOString().slice(0,16).replace('T',' ')+' UTC';
  let data,back,loading=true;
  const topicButtons=[];
  for(const [id,title,sub] of topics){
    const button=el('button','');
    button.type='button';button.dataset.topic=id;
    button.append(el('b',title),el('strong','—'),el('small',sub),el('span','Waiting'));
    button.onclick=()=>openIndex(button,id);
    get('bulletinCards').append(button);
    topicButtons.push(button);
    get('bulletinTopic').append(new Option(title,id));
  }
  const snapshot=()=>describe(data,Date.now(),loading);
  function update(){
    const {rows,state,dates}=snapshot();
    get('bulletinCount').textContent=rows.length?rows.length+' documents ↗':state;
    get('bulletinSummary').textContent=state+(rows.length?' · captured '+stamp(Math.max(...Object.values(dates)))+' · partial selection':' · coverage unknown');
    for(const b of topicButtons){
      const items=rows.filter(r=>r.topic===b.dataset.topic);
      b.querySelector('strong').textContent=items.length||'—';
      b.querySelector('span').textContent=items.length?'Latest '+items[0].date.slice(0,10):'Unknown';
    }
    get('scanPublications').textContent=rows.length?rows.length+' dated publications ↗':'Publications · '+state;
    const ais=root.NWAIS?.metrics?.();
    get('scanCivil').textContent='Civil AIS · '+(ais?.count?ais.count+' selected':ais?.state||'Unknown')+' ↗';
    const air=root.NWHealth?.snapshot?.().d;
    get('bulletinSea').textContent=ais?.state||'Unknown';
    get('bulletinAir').textContent=air?.label||'Unknown';
  }
  function render(){
    const {rows,dates,state}=snapshot();
    const results=filter(rows,{query:get('bulletinSearch').value,topic:get('bulletinTopic').value,source:get('bulletinSource').value,days:Number(get('bulletinDays').value)});
    get('bulletinResult').textContent=state+' · '+results.length+' of '+rows.length+' documents';
    const list=get('bulletinList');list.replaceChildren();
    if(!results.length)list.append(el('p',rows.length?'No matches in this selection. Try another date range or clear filters.':'No usable snapshot. Current reporting is unknown.'));
    for(const r of results){
      const article=el('article',''),top=el('div',''),link=el('a',r.title+' ↗');
      top.append(el('b',topics.find(t=>t[0]===r.topic)[1]),el('span',r.kind),el('time',r.date.length===10?r.date:stamp(r.at)));
      link.href=r.url;link.target='_blank';link.rel='noopener noreferrer';
      if(r.source==='se')link.lang='sv';
      const detail=el('details','');
      detail.append(el('summary','Why included?'),el('p','Title matched “'+r.match+'”. Topic assigned by keyword. Only the publication is documented. The underlying claims, impact and threat are unassessed.'),
        el('p','Captured '+stamp(dates[r.source])+' · '+(r.source==='se'?'Publication date only · ':'')+'Original title · '+r.id+' · coverage incomplete.'));
      article.append(top,link,el('small','Source: '+(r.source==='se'?'The Swedish Parliament · Sveriges riksdag':'European Commission · © EU · CC BY 4.0')),detail);
      list.append(article);
    }
    list.scrollTop=0;
  }
  function reset(topic=''){
    get('bulletinTopic').value=topic;
    get('bulletinSearch').value='';get('bulletinSource').value='';get('bulletinDays').value='0';
    render();
  }
  function openIndex(trigger,topic){
    back=trigger;reset(topic);dialog.showModal();
  }
  for(const id of ['bulletinOpen','bulletinLegacy','scanPublications'])get(id).onclick=e=>openIndex(e.currentTarget,'');
  for(const id of ['bulletinSearch','bulletinTopic','bulletinSource','bulletinDays'])get(id).oninput=render;
  get('bulletinReset').onclick=()=>reset();
  get('bulletinClose').onclick=()=>dialog.close();
  dialog.addEventListener('keydown',e=>{if(e.key==='Escape')e.stopPropagation();});
  dialog.onclose=()=>back?.focus({preventScroll:true});
  for(const [id,target] of [['scanCivil','civilAIS'],['bulletinAirLink','nwHealth'],['bulletinSeaLink','civilAIS']]){
    get(id).onclick=()=>{
      const card=get(target);
      if(target==='nwHealth')card.open=true;
      card.scrollIntoView({block:'start'});card.tabIndex=-1;card.focus({preventScroll:true});
    };
  }
  async function load(){
    try{
      const response=await fetch('data/staging-bulletins.json',{credentials:'omit',redirect:'error'});
      if(response.ok)data=await response.json();
    }catch{/* Unavailable data stays unknown. */}
    finally{loading=false;update();if(dialog.open)render();}
  }
  // Reuse the specialist view model. A current zero is neither a gap nor positive evidence.
  const filters=get('specialistFilter').querySelectorAll('button');
  let mode='all';
  const groups=new Map();
  function applyMode(){
    const totals={all:groups.size,records:0,gaps:0};
    for(const group of groups.values())if(group!=='zero')totals[group]++;
    for(const node of get('scanCards').querySelectorAll('[data-collector]')){
      node.hidden=mode!=='all'&&groups.get(node.dataset.collector)!==mode;
    }
    const names={all:'All',records:'With records',gaps:'Gaps'};
    for(const button of filters){
      const key=button.dataset.mode;
      button.setAttribute('aria-pressed',String(mode===key));
      button.textContent=names[key]+' ('+totals[key]+')';
    }
    get('specialistHint').textContent=({
      all:'Counts cover only the available sources. A zero does not rule out activity.',
      records:totals.records?'Matching records in the current window. Incidents are unverified.':'No current matches in available records. Activity unknown.',
      gaps:totals.gaps?'Current counts unavailable. Retained records may be older.':'No missing counts detected. Coverage remains partial.'
    })[mode];
  }
  for(const button of filters)button.onclick=()=>{mode=button.dataset.mode;applyMode();};
  root.NWPublicationScan=cards=>{
    groups.clear();
    for(const card of cards){
      const current=root.NordicWatchScanCards.describe(card).countIsCurrent;
      groups.set(card.collectorId,!current?'gaps':card.observationCount>0?'records':'zero');
    }
    applyMode();
  };
  if(typeof refreshScanCards==='function')refreshScanCards();
  update();load();
  setInterval(()=>{if(!document.hidden)update();},10000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){update();if(dialog.open)render();}});
})(globalThis);
