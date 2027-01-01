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
      now-Math.min(...times)>day*2?'Archive only':new Set(rows.map(r=>r.source)).size<2?'Partial snapshot':'Dated snapshot';
    return {rows,dates,state};
  }
  // Only public document revisions and topic IDs are retained in this browser.
  const revision=r=>r.id+'@'+r.date;
  function preferences(raw){
    const values=x=>Array.isArray(x)?x:[];
    return {
      follow:new Set(topics.map(t=>t[0]).filter(id=>values(raw?.follow).includes(id))),
      read:new Set(values(raw?.read).filter(x=>typeof x==='string'&&/^[a-zA-Z0-9_]+@[0-9TZ:-]+$/.test(x)&&x.length<50).slice(-500))
    };
  }
  function readingList(rows,prefs,view){
    return rows.filter(r=>{
      const followed=prefs.follow.has(r.topic),read=prefs.read.has(revision(r));
      return view==='inbox'?followed&&!read:view==='watch'?followed:view==='unread'?!read:view==='read'?read:true;
    });
  }
  function scanInput(id){
    switch(id){
      case 'air-activity':case 'asw-maritime':case 'isr-ew':return 'ADS-B cache · see Source Health';
      case 'maritime':return 'Imported records only · civil AIS shown separately';
      case 'drone-gnss':return 'UAV dataset · remote news paused';
      case 'high-north':return 'Regional records · partial air and news coverage';
      case 'escalation':return 'Event records · remote feed paused';
      case 'defence-posture':return 'Stored reports · remote news paused';
      case 'infrastructure':case 'upstream-triggers':return 'Report inputs · remote news paused';
      default:return 'Source coverage unknown';
    }
  }
  function digest(snapshot,prefs,now){
    const {rows,dates,state}=snapshot;
    const followed=readingList(rows,prefs,'watch');
    const unread=readingList(followed,prefs,'unread');
    const publishers=Object.keys(sources).map(key=>{
      const at=dates[key],items=rows.filter(r=>r.source===key);
      return {key,name:sources[key].name,at,count:items.length,
        status:!items.length?'Coverage unknown':now-at>2*day?'Archive only':'Dated selection'};
    });
    const groups=topics.filter(([key])=>prefs.follow.has(key)).map(([key,name])=>{
      const items=followed.filter(r=>r.topic===key);
      return {key,name,count:items.length,unread:unread.filter(r=>r.topic===key).length};
    });
    return {state,groups,publishers,followed,unread,read:followed.length-unread.length};
  }
  function briefText(model,now){
    if(!model.followed.length)return '';
    const lines=['NordicWatch STAGING · Reading Brief',new Date(now).toISOString(),
      model.state+' · Partial selection of followed topics. No live feed.',
      'Publication only. Claims, incidents and threats are unassessed. Missing reports do not establish inactivity.',
      'Unread means unmarked in this browser, regardless of age.',''];
    for(const p of model.publishers){
      lines.push(p.name+' · '+p.status+(p.at!==undefined?' · captured '+new Date(p.at).toISOString():''));
    }
    const ids=new Set(model.unread.map(revision));
    for(const g of model.groups){
      lines.push('',g.name+' · '+(g.count?g.unread+' unread of '+g.count:'Coverage unknown'));
      for(const r of model.followed.filter(row=>row.topic===g.key)){
        lines.push((ids.has(revision(r))?'Unread':'Read')+' · '+r.date+' · '+r.kind+' · '+r.publisher,
          r.title,r.url,'Title matched “'+r.match+'”','');
      }
    }
    lines.push('Source: The Swedish Parliament · Sveriges riksdag',
      '© European Union · European Commission · selected original titles · CC BY 4.0',
      'https://creativecommons.org/licenses/by/4.0/');
    return lines.join('\n');
  }
  if(typeof module==='object'&&module.exports){module.exports={parse,filter,describe,preferences,readingList,revision,digest,briefText};return;}
  const get=id=>document.getElementById(id);
  if(get('archiveQuery')){
    const input=get('archiveQuery'),state=get('archiveState');
    async function archive(){
      try{
        const res=await fetch('data/staging-bulletins.json',{credentials:'same-origin',redirect:'error'});
        if(!res.ok)throw Error();
        const {rows,dates,state:status}=describe(await res.json(),Date.now());
        if(!rows.length)throw Error();
        state.textContent=status+' · '+rows.length+' indexed documents · partial coverage';
        for(const [key,source] of Object.entries(sources)){
          const tag=document.createElement('span');
          tag.textContent=source.name+' · '+(dates[key]?new Date(dates[key]).toISOString().slice(0,10)+' UTC':'Snapshot unavailable');
          get('archiveDates').append(tag);
        }
        input.disabled=false;
        input.oninput=()=>{
          const matches=filter(rows,{query:input.value});
          get('archiveCount').textContent=matches.length+' of '+rows.length+' documents shown';
          get('archiveRows').replaceChildren(...matches.map(r=>{
            const item=document.createElement('article'),link=document.createElement('a');
            item.textContent=r.date.slice(0,10)+' · '+r.publisher+' · '+r.kind;
            link.href=r.url;link.textContent=r.title;link.rel='noreferrer';link.target='_blank';
            item.append(link);return item;
          }));
        };
        input.oninput();
      }catch{state.textContent='Publication index unavailable. Coverage unknown. Reload to try again.';}
    }
    archive();return;
  }
  const el=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
  const dialog=get('bulletinDialog');
  if(!dialog)return;
  document.body.append(dialog);
  const stamp=t=>new Date(t).toISOString().slice(0,16).replace('T',' ')+' UTC';
  let data,back,loading=true;
  const storageKey='NW_STAGING_READING_V1';
  let prefs=preferences(),temporary=false;
  try{prefs=preferences(JSON.parse(root.localStorage.getItem(storageKey)));}catch{temporary=true;}
  function toggle(set,key){
    if(set.has(key))set.delete(key);else set.add(key);
    if(prefs.read.size>500)prefs.read.delete(prefs.read.values().next().value);
    try{
      root.localStorage.setItem(storageKey,JSON.stringify({follow:[...prefs.follow],read:[...prefs.read]}));
      temporary=false;
    }catch{temporary=true;}
    update();
  }
  function watchBar(){
    const topic=get('bulletinTopic').value,button=get('watchTopic');
    button.hidden=!topic;
    button.textContent=prefs.follow.has(topic)?'Unfollow topic':'Follow topic';
    button.setAttribute('aria-pressed',String(prefs.follow.has(topic)));
    const names=topics.filter(t=>prefs.follow.has(t[0])).map(t=>t[1]);
    get('watchNote').textContent=(temporary?'Session only':'This browser only')+' · '+
      (names.length?'Following '+names.join(', '):'Choose a topic to follow it.')+' · No notifications';
  }
  get('watchTopic').onclick=()=>{
    const topic=get('bulletinTopic').value;
    if(topic){toggle(prefs.follow,topic);render();}
  };
  get('watchView').onchange=render;
  get('watchOpen').onclick=e=>openIndex(e.currentTarget,'',prefs.follow.size?'inbox':'all');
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
  let previousDigest='';
  function drawBrief(snapshot){
    const model=digest(snapshot,prefs,Date.now());
    const {groups,publishers,followed,read}=model;
    const signature=JSON.stringify([groups,publishers,model.state]);
    if(signature===previousDigest)return;
    previousDigest=signature;
    get('readingStatus').textContent=model.state+' · '+(!groups.length?'Choose a topic above and select Follow topic.':
      !followed.length?'No matching documents in this selection. Coverage unknown.':
      read+' of '+followed.length+' read in followed topics');
    const meter=get('readingMeter');
    meter.hidden=!followed.length;meter.max=followed.length||1;meter.value=read;
    get('readingExport').disabled=!followed.length;
    const groupList=get('readingGroups'),sourceList=get('readingSources');
    groupList.replaceChildren();sourceList.replaceChildren();
    for(const g of groups){
      const b=el('button',g.name+' · '+(!g.count?'Unknown':g.unread?g.unread+' unread ↗':'All read ↗'));
      b.type='button';b.disabled=!g.count;
      b.onclick=()=>openIndex(b,g.key,g.unread?'inbox':'watch');
      groupList.append(b);
    }
    for(const p of publishers){
      const b=el('button','');
      b.type='button';b.disabled=!p.count;b.dataset.publisher=p.key;
      b.append(el('b',p.name),el('strong',p.count?p.count+' ↗':'—'),
        el('small',p.status+(p.at!==undefined?' · '+stamp(p.at):'')));
      b.onclick=()=>openIndex(b,'','all',p.key);
      sourceList.append(b);
    }
  }
  get('readingExport').onclick=()=>{
    const now=Date.now();
    const text=briefText(digest(snapshot(),prefs,now),now);
    if(!text)return;
    const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
    const a=el('a','');a.href=url;
    a.download='NordicWatch-reading-'+new Date(now).toISOString().slice(0,10)+'.txt';
    a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  };
  function update(){
    const summary=snapshot();
    drawBrief(summary);
    const {rows,state,dates}=summary;
    const unread=readingList(rows,prefs,'inbox').length;
    get('watchOpen').textContent=!prefs.follow.size?'＋ Follow topics':!rows.length?'My topics · coverage unknown':
      'My topics · '+unread+' unread in selection ↗';
    get('bulletinCount').textContent=rows.length?rows.length+' documents ↗':state;
    get('bulletinSummary').textContent=state+(rows.length?' · oldest capture '+stamp(Math.min(...Object.values(dates)))+' · partial selection':' · coverage unknown');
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
    watchBar();
    const view=get('watchView').value;
    const results=filter(readingList(rows,prefs,view),{query:get('bulletinSearch').value,topic:get('bulletinTopic').value,source:get('bulletinSource').value,days:Number(get('bulletinDays').value)});
    get('bulletinResult').textContent=state+' · '+results.length+' of '+rows.length+' documents';
    const list=get('bulletinList');list.replaceChildren();
    if(!results.length)list.append(el('p',rows.length&&['inbox','watch'].includes(view)&&!prefs.follow.size?'Choose a topic and press Follow topic.':rows.length?'No matches in this selection. Try another date range or clear filters.':'No usable snapshot. Current reporting is unknown.'));
    for(const r of results){
      const article=el('article',''),top=el('div',''),link=el('a',r.title+' ↗');
      top.append(el('b',topics.find(t=>t[0]===r.topic)[1]),el('span',r.kind),el('time',r.date.length===10?r.date:stamp(r.at)));
      link.href=r.url;link.target='_blank';link.rel='noopener noreferrer';
      if(r.source==='se')link.lang='sv';
      const detail=el('details','');
      detail.append(el('summary','Why included?'),el('p','Title matched “'+r.match+'”. Topic assigned by keyword. Only the publication is documented. The underlying claims, impact and threat are unassessed.'),
        el('p','Captured '+stamp(dates[r.source])+' · '+(r.source==='se'?'Publication date only · ':'')+'Original title · '+r.id+' · coverage incomplete.'));
      article.append(top,link,el('small','Source: '+(r.source==='se'?'The Swedish Parliament · Sveriges riksdag':'European Commission · © EU · CC BY 4.0')),detail);
      const key=revision(r),read=prefs.read.has(key);
      const actions=el('div',''),button=el('button',read?'Mark unread':'Mark read');
      actions.className='readRow';
      button.className='readToggle';button.type='button';
      button.setAttribute('aria-pressed',String(read));
      button.onclick=()=>{
        const scroll=list.scrollTop,index=[...list.children].indexOf(article);
        toggle(prefs.read,key);
        render();
        list.scrollTop=scroll;
        const buttons=list.querySelectorAll('.readToggle');
        (buttons[Math.min(index,buttons.length-1)]||get('watchView')).focus({preventScroll:true});
      };
      actions.append(el('span',(read?'Read':'Unread')+(prefs.follow.has(r.topic)?' · Following':'')),button);
      article.append(actions);
      list.append(article);
    }
    list.scrollTop=0;
  }
  function reset(topic='',view='all',source=''){
    get('watchView').value=view;
    get('bulletinTopic').value=topic;
    get('bulletinSearch').value='';get('bulletinSource').value=source;get('bulletinDays').value='0';
    render();
  }
  function openIndex(trigger,topic,view,source){
    back=trigger;reset(topic,view,source);dialog.showModal();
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
      if(target==='nwHealth'&&root.NWSystemHealth)return root.NWSystemHealth();
      if(target==='nwHealth')card.open=true;
      card.scrollIntoView({block:'start'});card.tabIndex=-1;card.focus({preventScroll:true});
    };
  }
  async function load(){
    try{
      const response=await fetch('data/staging-bulletins.json',{credentials:'same-origin',redirect:'error'});
      if(response.ok)data=await response.json();
    }catch{/* Unavailable data stays unknown. */}
    finally{loading=false;update();document.dispatchEvent(new Event("nw-situation"));if(dialog.open)render();}
  }
  // Reuse the specialist view model. A current zero is neither a gap nor positive evidence.
  const filters=get('specialistFilter').querySelectorAll('button');
  let mode='all';
  const groups=new Map();
  root.NWPublicationIndex=()=>snapshot().rows.map(r=>({key:revision(r),title:r.title,url:r.url,publisher:r.publisher,date:r.date}));
  root.NWPublicationMetrics=()=>{
    const {rows,dates,state}=snapshot();
    return {state,count:rows.length||null,oldest:rows.length?Math.min(...Object.values(dates)):null,
      unread:readingList(rows,prefs,'inbox').length,following:prefs.follow.size,
      total:groups.size,gaps:[...groups.values()].filter(g=>g==='gaps').length};
  };
  function applyMode(){
    const totals={all:groups.size,records:0,zero:0,gaps:0};
    for(const group of groups.values())totals[group]++;
    for(const node of get('scanCards').querySelectorAll('[data-collector]')){
      node.hidden=mode!=='all'&&groups.get(node.dataset.collector)!==mode;
    }
    const names={all:'All',records:'With records',zero:'Zero matches',gaps:'Gaps'};
    for(const button of filters){
      const key=button.dataset.mode;
      button.setAttribute('aria-pressed',String(mode===key));
      button.textContent=names[key]+' ('+totals[key]+')';
    }
    get('specialistHint').textContent=({
      all:'Counts cover only the available sources. A zero does not rule out activity.',
      records:totals.records?'Matching records in the current window. Incidents are unverified.':'No current matches in available records. Activity unknown.',
      zero:'A checked input returned zero matches in its window. Other activity remains unknown.',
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
    for(const node of get('scanCards').querySelectorAll('[data-collector]')){
      const id=node.dataset.collector;
      const note=el('span',scanInput(id));
      note.className='scan-input';
      node.append(note);
    }
    applyMode();
  };
  if(typeof refreshScanCards==='function')refreshScanCards();
  update();load();
  setInterval(()=>{if(!document.hidden)update();},10000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){update();if(dialog.open)render();}});
})(globalThis);
