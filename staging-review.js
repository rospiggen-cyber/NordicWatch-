(()=>{
  'use strict';
  const day=86400000;
  const utc=ms=>new Date(ms).toISOString().slice(0,10);
  const stamp=ms=>new Date(ms).toISOString().slice(0,16).replace('T',' ')+' UTC';
  const topics=[
    ['Su-34 / Il-20 · escort reports',/su-?34|il-?20/i,'Look for an attributable statement confirming or denying the specific escort claim.'],
    ['Kaliningrad · ISR and support claims',/kaliningrad|rc-?135|korpen|awacs|tanker/i,'Check route coverage separately from tasking. A partial flight path cannot establish encirclement. Co-presence cannot distinguish support from repositioning.'],
    ['Šiauliai · E-550A reports',/[šs]iauliai|e-?550/i,'Distinguish a reported arrival from an independently documented assignment.'],
    ['Kaliningrad · transport reports',/il-?76|an-?124|kaliningrad/i,'Check date, time zone and provenance. A missing return observation cannot establish an overnight departure.'],
    ['Baltic exercise areas · maritime reports',/(?=.*(?:baltic|östersjö))(?=.*(?:exercises?\b|övning|maritime|sjöfart|naval|marine traffic))/i,'Compare published notices with dated coverage. A notice cannot establish observed participation.'],
    ['Zapadnaya Litsa · K-572 Perm basing claims',/litsa|\bk-?572\b|submarine|ubåt/i,'Compare image capture date, video provenance, prior expectations and a dated capability record. Presence alone cannot establish permanent basing. Review support vessel, ASW and exercise reports separately.'],
    ['GNSS · daily coverage',/\b(?:gnss|gps)\b|(?:gnss|gps)(?:stör|signal|jamm|spoof)|satellitnavig|satellite navigation/i,'Use Daily comparison below. A high percentage on a partial day cannot establish escalation.'],
    ['Official reports · drones, infrastructure and cables',/drone|drönar|\buavs?\b|infrastruktur|infrastructure|cable|kabel/i,'Compare incident and publication dates. Separate an authority update from a new incident.'],
    ['GlobalEye · Netherlands and Sweden',/\bglobal[ -]?eye\b/i,'Review each milestone separately. Earlier contracting does not change delivery. Access to Swedish aircraft does not establish Dutch readiness.']
  ];
  const kinds=['Observation','Image or video','Historical expectation','Capability record','Possible correlation','Official confirmation','Official denial','Publication only'];
  const providers={
    prop:{name:'Sveriges riksdag · Bills',type:'Government bill',pattern:/^H[A-Z]03[1-9]\d{0,5}$/,base:'https://data.riksdagen.se/dokument/',suffix:'.html'},
    no:{name:'Stortinget',type:'Parliamentary case · updated',pattern:/^[1-9]\d{0,7}$/,base:'https://www.stortinget.no/no/Saker-og-publikasjoner/Saker/Sak/?p=',suffix:''},
    council:{name:'Council of the EU',type:'Press release',pattern:/^\d{4}\/\d\d\/\d\d\/[a-z0-9-]{1,220}$/,base:'https://www.consilium.europa.eu/en/press/press-releases/',suffix:'/' },
    se:{name:'Sveriges riksdag',type:'Written question',pattern:/^H[A-Z]11[1-9]\d{0,5}$/,base:'https://data.riksdagen.se/dokument/',suffix:'.html'},
    eu:{name:'European Commission',type:'Press release',pattern:/^ip_\d{2}_\d{1,6}$/,base:'https://ec.europa.eu/commission/presscorner/detail/en/',suffix:''}
  };
  const flagged=x=>x&&(x.demo||x.fixture||x.mock||x.synthetic||x.test||x.traceTest);
  const states=new Set(['OK','RATE_LIMITED','UPSTREAM_ERROR','TIMEOUT','NETWORK_ERROR','INVALID_DATA','PENDING','STARTING']);
  function publications(data,now,allowed){
    const articles=[],health=[];
    for(const [key,p] of Object.entries(providers)){
      const feed=data?.sources?.[key];
      const time=v=>Number.isSafeInteger(v)&&v>0&&v<=now;
      if(!allowed(key)){health.push(p.name+' · paused in tab');continue;}
      if(data?.stage!=='evidence-staging'||flagged(data)||flagged(data.sources)||flagged(feed)||
         !states.has(feed?.status)||!Array.isArray(feed.rows)||feed.count!==feed.rows.length||feed.count>100){
        health.push(p.name+' · coverage unknown');continue;
      }
      const age=time(feed.success)?now-feed.success:Infinity;
      const stale=feed.status!=='OK'||age>7200000||feed.stale!==false;
      const seen=new Set();
      if(age<=day)for(const r of feed.rows){
        if(!r||flagged(r)||typeof r.id!=='string'||!p.pattern.test(r.id)||seen.has(r.id)||
           typeof r.title!=='string'||!r.title.trim()||r.title.length>280||/[<>\x00-\x1f]/.test(r.title)||
           typeof r.date!=='string'||!time(Date.parse(r.date))||Date.parse(r.date)>feed.success)continue;
        if(r.date!==(key!=='eu'?utc(Date.parse(r.date)):new Date(r.date).toISOString()))continue;
        if(key==='council'&&r.id.slice(0,10).replaceAll('/','-')!==r.date)continue;
        seen.add(r.id);
        articles.push({feed:key,publisher:p.name,kind:p.type,title:r.title,date:r.date,at:Date.parse(r.date),
          url:p.base+r.id+p.suffix,stale,received:feed.success});
      }
      const status=feed.status==='OK'?(stale?'Stale':'Cached'):feed.status.replaceAll('_',' ');
      health.push(p.name+' · '+status+(Number.isInteger(feed.http)?' · HTTP '+feed.http:'')+
        (seen.size?' · '+seen.size+' titles · '+Math.floor(age/60000)+' min ago':' · no usable sample')+
        (feed.status!=='OK'&&Number.isSafeInteger(feed.next)&&feed.next>now&&feed.next<=8640000000000000?' · retry no earlier than '+stamp(feed.next):''));
    }
    return {health,articles:articles.sort((a,b)=>b.at-a.at)};
  }
  function titleMatch(id,title){
    return typeof title==='string'?topics[id]?.[1].test(title)===true:false;
  }
  function briefMatch(title){
    return topics.some((_,i)=>titleMatch(i,title))||
      /försvarssamarbete|försvarsberedskap|totalförsvar|beredskap|samfunnssikkerhet|kraftforsyning|strømforsyning|forsvarssamarbeid|sjøsikkerhet|jernbane|maritime security|energy security|baltic sea|\bsanctions?\b.*\brussia/i.test(title)||
      /cybersäkerhet|cybersecurity|vindkraft|kraftverk|elnät|energiförsörjning|järnväg|krisberedskap|military mobility|defence readiness|sanctions against russia|ukraine defence|critical infrastructure/i.test(title);
  }
  function briefSources(cache,at,permitted){
    const {articles,health}=publications(cache,at,permitted);
    const current=articles.filter(d=>!d.stale&&d.received<=at);
    const matches=current.filter(d=>briefMatch(d.title));
    const timed=matches.filter(d=>d.date.length>10&&d.at<=at&&at-d.at<=day);
    // Related reading, never event verification. Keep separate source URLs.
    const normalize=d=>d.title.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
    function topic(d){
      const title=normalize(d);
      const n=title.match(/\b(\d{1,3})(?:st|nd|rd|th) package of sanctions\b/);
      if(n&&/\brussia\b/.test(title))return 'russia-sanctions-'+n[1];
      if(title.length>=24)return title;
      return d.url;
    }
    const groups=new Map(),items=[],issuers=new Set(),titles=new Set();
    for(const d of [timed[0],...matches]){
      if(!d||at-d.at>7*day)continue;
      const k=topic(d),same=groups.get(k);
      if(same){
        if(d.publisher!==same.publisher&&Math.abs(d.at-same.at)<=2*day&&
          !same.related.some(r=>r.publisher===d.publisher))same.related.push(d);
        continue;
      }
      d.related=[];groups.set(k,d);
    }
    if(timed[0])titles.add(normalize(timed[0]));
    for(const d of groups.values()){
      if(d===timed[0])continue;
      const title=normalize(d),issuer=d.feed==='prop'?'se':d.feed;
      if(titles.has(title)||issuers.has(issuer))continue;
      titles.add(title);issuers.add(issuer);items.push(d);
      if(items.length===3)break;
    }
    return {health,count:current.length,total:matches.length,items,
      recent:timed.length,latest:timed[0]};
  }
  const globalEye=8;
  const milestones=new Map([
    ['decision','NL acquisition plan'],
    ['signature','NL contract signature'],
    ['payment','NL milestone payment'],
    ['training','Dutch training on Swedish aircraft'],
    ['access','Dutch access to Swedish aircraft'],
    ['delivery','Delivery of the Dutch aircraft'],
    ['ioc','Initial operational capability of the Dutch aircraft'],
    ['pool','Joint fleet in service']
  ]);
  const milestonesKinds=['Publication only','Planned','Official confirmation','Official denial'];
  // One source may address several questions. Never cascade an outcome to other steps.
  function milestoneState(rows,id){
    const claims=rows.filter(r=>r.step===id);
    const yes=claims.some(r=>r.kind==='Official confirmation');
    const no=claims.some(r=>r.kind==='Official denial');
    const years=[...new Set(claims.filter(r=>r.kind==='Planned'&&r.year).map(r=>r.year))];
    if(yes&&no)return 'Conflicting reports';
    if(no)return 'Reported denial';
    if(yes)return 'Reported completion · check original';
    if(claims.some(r=>r.kind==='Planned'))return 'Planned'+(years.length?' · '+years.join(' / '):'')+' · completion unknown';
    return 'Unknown';
  }
  function status(item){
    return item.id===globalEye?'Dutch aircraft · initial operational capability · '+milestoneState(item.rows,'ioc'):review(item.rows);
  }
  function validStep(r){
    return milestones.has(r.step)&&milestonesKinds.includes(r.kind)&&
      (r.year===''||r.kind==='Planned'&&/^20\d{2}$/.test(r.year));
  }
  function review(rows){
    const types=new Set(rows.map(r=>r.kind));
    const yes=types.has(kinds[5]),no=types.has(kinds[6]);
    const origins=new Set(rows.map(r=>r.origin.toLowerCase().trim())).size;
    const state=yes&&no?'Conflicting reports':yes?'Reported confirmation':no?'Reported denial':
      types.has(kinds[4])?'Possible correlation':types.has(kinds[0])||types.has(kinds[1])?'Observation documented':'Unknown';
    return state+' · '+origins+(origins===1?' named origin · ':' named origins · ')+(yes||no?'verify scope and attribution':'claim unresolved');
  }
  function compare(a,b,now=Date.now()){
    const gaps=new Set();
    for(const d of [a,b]){
      const ms=Date.parse(d.date+'T00:00:00Z');
      if(!Number.isFinite(ms)||utc(ms)!==d.date||d.date>utc(now)||
        ![d.total,d.hit,d.hours].every(Number.isSafeInteger)||d.total<=0||d.hit<0||d.hit>d.total||d.hours<0||d.hours>24)
        return 'Unknown · invalid or missing daily counts, date or coverage';
      if(ms+day>now||d.hours<24)gaps.add('Partial day');
      if(d.total<100)gaps.add('Insufficient sample');
    }
    if(Date.parse(b.date)-Date.parse(a.date)!==day)gaps.add('Use consecutive dates');
    const rate=d=>100*d.hit/d.total;
    const pair=[a,b].map(d=>d.hit+'/'+d.total+' ('+rate(d).toFixed(1)+'%)').join(' → ');
    if(gaps.size)return [...gaps].join(' · ')+' · Trend withheld · '+pair;
    const delta=rate(b)-rate(a);
    return pair+' · '+(delta>0?'+':'')+delta.toFixed(2)+' percentage points · descriptive only';
  }
  function valid(r,now){
    if(!r||!(kinds.includes(r.kind)||r.kind==='Planned')||!['origin','note','date','link'].every(k=>typeof r[k]==='string'&&r[k].trim()&&r[k].length<=400))return false;
    try{
      const u=new URL(r.link);
      if(u.href.length>400||!/^\d{4}-\d{2}-\d{2}$/.test(r.date))return false;
      return u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash&&
        utc(Date.parse(r.date))===r.date&&r.date<=utc(now);
    }catch{return false;}
  }
  function active(item,now){return item.start<=now&&now<item.start+day;}
  if(typeof module==='object'){module.exports={briefSources,briefMatch,review,compare,valid,active,publications,titleMatch,milestoneState,validStep};return;}
  const $=id=>document.getElementById(id);
  const dialog=$('review44'),topic=$('rvTopic'),key='nw-review-44';
  const add=(parent,tag,text)=>{
    const node=document.createElement(tag);node.textContent=text;parent.append(node);return node;
  };
  const button=(parent,title,fn)=>{add(parent,'button',title).onclick=fn;};
  const items=new Map();
  const unavailable=()=>$('rvStorage').textContent='Storage unavailable · changes may be lost on reload.';
  try{
    const saved=JSON.parse(sessionStorage.getItem(key)||'[]');
    for(const item of saved){
      if(Number.isInteger(item?.id)&&topics[item.id]&&Number.isSafeInteger(item.start)&&item.start>0&&item.start<=Date.now()&&
         Array.isArray(item.rows)&&item.rows.length<=30&&item.rows.every(r=>valid(r,Date.now())&&(item.id===globalEye?validStep(r):kinds.includes(r.kind))))items.set(item.id,item);
    }
  }catch{unavailable();}
  function save(){
    try{sessionStorage.setItem(key,JSON.stringify([...items.values()]));}catch{unavailable();}
    render();
  }
  topics.forEach(([name],i)=>topic.add(new Option(name,i)));
  const fields=$('rvSource').elements;
  for(const [id,label] of milestones)fields.step.add(new Option(label,id));
  function syncYear(){
    fields.year.disabled=fields.kind.value!=='Planned';
    if(fields.year.disabled)fields.year.value='';
  }
  fields.kind.onchange=syncYear;
  function showSteps(id,rows){
    const on=id===globalEye,box=$('rvStages');
    box.hidden=$('rvMilestone').hidden=$('rvMilestone').disabled=!on;
    if(fields.kind.dataset.topic!==String(id)){
      fields.kind.dataset.topic=String(id);
      const options=on?milestonesKinds:['Publication only',...kinds.slice(0,-1)];
      fields.kind.replaceChildren(...options.map(k=>new Option(k,k)));
    }
    syncYear();
    if(!on)return;
    box.replaceChildren();
    for(const [step,label] of milestones){
      const card=add(box,'article','');
      add(card,'b',label);
      add(card,'p',milestoneState(rows,step));
      for(const r of rows.filter(r=>r.step===step)){
        const link=add(add(card,'small',''),'a',r.date+' · '+r.origin+' · '+r.kind);
        link.href=r.link;link.target='_blank';link.rel='noopener noreferrer';
      }
    }
  }
  function select(id){
    topic.value=id;page=0;
    $('rvSource').reset();
    $('rvError').textContent='';
    render();
    $('rvCase').open=true;
    $('rvCase').scrollIntoView({block:'start'});
  }
  function start(id){
    if(!items.has(id))items.set(id,{id,start:Date.now(),rows:[]});
  }
  $('rvStart').onclick=()=>{start(+topic.value);save();select(+topic.value);};
  $('rvAll').onclick=()=>{topics.forEach((_,i)=>start(i));save();};
  topic.onchange=()=>select(+topic.value);
  const permitted=k=>window.NWLicense?.permits(k+'Docs','evidence');
  let cache=null,readAt=0,pending=false,error='',page=0;
  function showPublications(){
    const now=Date.now(),id=+topic.value;
    const {articles,health}=publications(cache,now,permitted);
    const hits=articles.filter(d=>titleMatch(id,d.title));
    $('rvFeeds').textContent=health.join('\n');
    $('rvTotal').textContent=pending?'Checking shared cache…':error||
      (articles.length?articles.length+' titles · '+hits.length+' matches for selected question':'Coverage unknown');
    const q=$('rvSearch').value.toLowerCase().trim();
    const rows=($('rvOnly').checked?hits:articles).filter(d=>d.title.toLowerCase().includes(q));
    const box=$('rvResults');
    box.replaceChildren();
    page=Math.max(0,Math.min(page,Math.ceil(rows.length/5)-1));
    $('rvBack').disabled=page===0;
    $('rvNext').disabled=rows.length<=(page+1)*5;
    $('rvPage').textContent=rows.length?(page*5+1)+'–'+Math.min(rows.length,page*5+5)+' of '+rows.length:'No matching titles in this selection. Coverage incomplete.';
    const matches=$('rvMatches');
    matches.replaceChildren();
    add(matches,'p',articles.length?hits.length+' candidate titles for this question. A title alone cannot verify the claim.':'No usable publication sample. Coverage unknown.');
    for(const d of rows.slice(page*5,page*5+5)){
      const card=add(box,'article','');
      add(card,'small',d.publisher+' · '+d.kind+' · '+d.date.slice(0,10)+(d.stale?' · previous sample':''));
      const link=add(card,'a',d.title);link.href=d.url;link.target='_blank';link.rel='noopener noreferrer';
      const match=d.title.match(topics[id][1]);
      if(match)add(card,'small','Title match · '+(match[0]||topics[id][0]));
      if(match&&activeReview(id,now)&&!d.stale){
        button(card,'Review source',()=>{
          select(id);
          const f=$('rvSource').elements;
          f.origin.value=d.publisher;f.date.value=utc(d.at);f.link.value=d.url;
          f.kind.value='Publication only';f.note.value='';f.note.focus();
        });
      }
    }
    if(hits.length)button(matches,'Show matching titles',()=>{
      $('rvOnly').checked=true;$('rvSearch').value='';page=0;
      $('rvBrowse').open=true;showPublications();$('rvBrowse').scrollIntoView();
    });
    for(const card of $('rvList').children){
      const k=Number(card.dataset.topic);
      const n=articles.filter(d=>titleMatch(k,d.title)).length;
      card.querySelector('.rvHits').textContent=activeReview(k,now)?(articles.length?n+' candidate titles · partial coverage':'Coverage unknown'):'';
    }
  }
  function activeReview(id,now){return items.has(id)&&active(items.get(id),now);}
  let request;
  function checkCache(brief=false){
    if(pending)return request;
    if((brief!==true&&!dialog.open)||document.hidden||Date.now()-readAt<300000||(!Object.keys(providers).some(permitted)&&!Object.keys(window.NWLicense?.publishers||{}).some(k=>window.NWLicense.permits(k,'regional'))))return;
    return request=loadCache();
  }
  window.NWGeoPublications=async()=>{
    await checkCache(true);
    const at=Date.now();
    const {articles,health}=publications(cache,at,permitted);
    const rows=articles.filter(a=>!a.stale);
    const ready=Object.keys(providers).filter(key=>{
      const size=rows.filter(a=>a.feed===key).length;
      return size>0&&size===cache.sources[key].count;
    }).length;
    return {at,rows,ready,health,history:ready===5?cache.geoDaily:[],
      regional:cache?.regional,regionalDaily:cache?.regionalDaily};
  };
  window.NWBriefRegional=async at=>{
    await checkCache(true);
    // Reuse the map selection at the report cutoff, without a historical comparison.
    return window.NWGeographic.regional({at,regional:cache?.regional},null,'strategic',window.NWLicense);
  };
  window.NWBriefPublications=async at=>{
    await checkCache(true);
    return briefSources(cache,at,permitted);
  };
  async function loadCache(){
    pending=true;readAt=Date.now();showPublications();
    try{
      const response=await fetch('https://nordicwatch-evidence-staging.rospiggen.workers.dev/publications',
        {credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)});
      const data=await response.json();
      if(!response.ok||data.stage!=='evidence-staging'){
        error=data.status==='STORAGE_ERROR'?'Internal storage error':'Evidence service unavailable';cache=null;
      }else{cache=data;error='';}
    }catch{error='Cache unreachable · coverage unknown';cache=null;}
    finally{pending=false;showPublications();}
  }
  $('rvSearch').oninput=$('rvOnly').onchange=()=>{page=0;showPublications();};
  $('rvBack').onclick=()=>{page--;showPublications();};
  $('rvNext').onclick=()=>{page++;showPublications();};
  document.addEventListener('visibilitychange',checkCache);
  function render(){
    const now=Date.now(),id=+topic.value,focus=items.get(id);
    const list=$('rvList'),records=$('rvEvidence'),matches=$('rvMatches');
    list.replaceChildren();records.replaceChildren();matches.replaceChildren();
    $('rvCount').textContent=[...items.values()].filter(item=>active(item,now)).length+' active · '+items.size+' saved in this tab';
    for(const item of items.values()){
      const card=add(list,'article',''),open=active(item,now);
      card.dataset.topic=item.id;add(card,'b',topics[item.id][0]);
      add(card,'small','').className='rvHits';
      add(card,'small',(open?'Ends ':'Closed ')+stamp(item.start+day));
      add(card,'strong',status(item));
      if(!open)add(card,'p',item.rows.length?'Final review · recorded sources only. Unverified claims remain unresolved.':'No evidence recorded. Activity unknown.');
      const row=add(card,'div','');row.className='rvRow';
      button(row,open?'Review':'Summary',()=>select(item.id));
      button(row,'Remove',()=>{
        if(item.rows.length&&!confirm('Delete this review and its local evidence?'))return;
        items.delete(item.id);save();
      });
    }
    $('rvStart').textContent=focus?'View review':'Start 24 h review';
    $('rvGuide').textContent=topics[id][0]+' — '+topics[id][2];
    showSteps(id,focus?.rows||[]);
    if(focus&&id!==globalEye){
      const cover=focus.rows.map(r=>r.kind);
      const required=id===5?['Image or video','Historical expectation','Capability record']:['Observation'];
      const missing=required.filter(type=>!cover.includes(type));
      add(records,'p',missing.length?'Evidence gaps · '+missing.join(' · '):'Evidence categories present. Reliability and independence still require review.');
      if(!cover.includes('Official confirmation')&&!cover.includes('Official denial'))add(records,'p','Official position unknown.');
    }
    $('rvSource').hidden=!focus||!active(focus,now);
    if(!focus)add(records,'p','Start a review to record public references.');
    if(focus){
      add(records,'strong',status(focus));
      for(const r of focus.rows){
        const card=add(records,'article','');
        if(id===globalEye)add(card,'small',milestones.get(r.step)+(r.year?' · target '+r.year:''));
        add(card,'b',r.kind+' · '+r.origin);
        add(card,'small','Published '+r.date+' · manual entry'+(Number.isSafeInteger(r.logged)&&r.logged<=now?' · '+stamp(r.logged):''));
        add(card,'p',r.note);
        const link=add(card,'a',r.link);link.href=r.link;link.target='_blank';link.rel='noopener noreferrer';
        if(active(focus,now))button(card,'Remove entry',()=>{focus.rows=focus.rows.filter(x=>x!==r);save();});
      }
    }
    showPublications();
    $('rvSource').elements.date.max=utc(now);
  }
  $('rvSource').onsubmit=e=>{
    e.preventDefault();
    const item=items.get(+topic.value),r=Object.fromEntries(new FormData(e.target));
    if(!item||!active(item,Date.now()))return render();
    if(item.id===globalEye){
      r.year=r.year||'';
      if(!validStep(r))return $('rvError').textContent='Select a milestone and check the target year.';
    }
    if(!valid(r,Date.now()))return $('rvError').textContent='Check date, source and HTTPS link. Remove credentials, query and fragment.';
    r.link=new URL(r.link).href;
    if(item.rows.length>=30||item.rows.some(x=>x.link===r.link&&x.step===r.step))return $('rvError').textContent='Duplicate reference for this step or 30 entries reached.';
    r.logged=Date.now();
    item.rows.push(r);e.target.reset();$('rvError').textContent='';save();
  };
  for(const name of ['Reference','Comparison']){
    const box=add($('rvDays'),'div','');
    add(box,'b',name);
    for(const field of ['date','hours','total','hit']){
      const input=add(add(box,'label',({date:'UTC day',hours:'Hours covered',total:'Observations',hit:'Affected'})[field]),'input','');
      input.name=name+field;input.required=true;
      input.type=field==='date'?'date':'number';
      if(field!=='date')input.min=field==='total'?1:0;
      if(field==='hours')input.max=24;
    }
  }
  $('rvCalc').oninput=()=>$('rvResult').textContent='Pending comparison';
  $('rvCalc').onsubmit=e=>{
    e.preventDefault();
    const data=new FormData(e.target);
    const read=n=>({date:data.get(n+'date'),hours:+data.get(n+'hours'),total:+data.get(n+'total'),hit:+data.get(n+'hit')});
    $('rvResult').textContent=compare(read('Reference'),read('Comparison'));
  };
  const example=kind=>({origin:'Synthetic source',kind});
  add($('rvLab'),'article','TEST · RC-135W / Kaliningrad · shared area, incomplete path. Support and encirclement unknown. '+review([example('Possible correlation')]));
  add($('rvLab'),'article','TEST · K-572 Perm · single video and previous plan. Permanent basing unknown. '+review([example('Image or video'),example('Historical expectation')]));
  add($('rvLab'),'article','TEST · GNSS · '+compare({date:'2026-12-16',hours:24,total:10000,hit:510},{date:'2026-12-17',hours:6,total:40,hit:12},Date.parse('2026-12-17T06:00Z')));
  const scenario=[['decision',''],['signature',''],['payment','2026'],['training','2028'],['access','2028'],['delivery','2031'],['pool','']].map(([step,year])=>({step,year,kind:'Planned'}));
  const lab=add($('rvLab'),'article','TEST · GlobalEye · illustrative scenario only. Planned fleet of three Swedish aircraft and one Dutch aircraft. Contract timing and payment may move forward.');
  for(const [step,label] of milestones)add(lab,'p',label+' · '+milestoneState(scenario,step));
  $('reviewOpen').onclick=()=>{render();dialog.showModal();checkCache();};
  $('rvClose').onclick=()=>dialog.close();
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  setInterval(()=>{if(dialog.open){render();checkCache();}},60000);
})();
