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
    ['Baltic exercise areas · maritime reports',/exercise|övning|baltic|östersjö/i,'Compare published notices with dated coverage. A notice cannot establish observed participation.'],
    ['Zapadnaya Litsa · K-572 Perm basing claims',/litsa|k-?572|submarine|ubåt|\bperm\b/i,'Compare image capture date, video provenance, prior expectations and a dated capability record. Presence alone cannot establish permanent basing. Review support vessel, ASW and exercise reports separately.'],
    ['GNSS · daily coverage',/gnss|gps|interference|störning/i,'Use Daily comparison below. A high percentage on a partial day cannot establish escalation.'],
    ['Official reports · drones, infrastructure and cables',/drone|drönar|uav|infrastruktur|infrastructure|cable|kabel/i,'Compare incident and publication dates. Separate an authority update from a new incident.']
  ];
  const kinds=['Observation','Image or video','Historical expectation','Capability record','Possible correlation','Official confirmation','Official denial'];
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
    if(!r||!kinds.includes(r.kind)||!['origin','note','date','link'].every(k=>typeof r[k]==='string'&&r[k].trim()&&r[k].length<=400))return false;
    try{
      const u=new URL(r.link);
      if(u.href.length>400||!/^\d{4}-\d{2}-\d{2}$/.test(r.date))return false;
      return u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash&&
        utc(Date.parse(r.date))===r.date&&r.date<=utc(now);
    }catch{return false;}
  }
  function active(item,now){return item.start<=now&&now<item.start+day;}
  if(typeof module==='object'){module.exports={review,compare,valid,active};return;}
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
         Array.isArray(item.rows)&&item.rows.length<=30&&item.rows.every(r=>valid(r,Date.now())))items.set(item.id,item);
    }
  }catch{unavailable();}
  function save(){
    try{sessionStorage.setItem(key,JSON.stringify([...items.values()]));}catch{unavailable();}
    render();
  }
  topics.forEach(([name],i)=>topic.add(new Option(name,i)));
  function select(id){
    topic.value=id;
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
  function render(){
    const now=Date.now(),id=+topic.value,focus=items.get(id);
    const list=$('rvList'),records=$('rvEvidence'),matches=$('rvMatches');
    list.replaceChildren();records.replaceChildren();matches.replaceChildren();
    $('rvCount').textContent=[...items.values()].filter(item=>active(item,now)).length+' active · '+items.size+' saved in this tab';
    for(const item of items.values()){
      const card=add(list,'article',''),open=active(item,now);
      add(card,'b',topics[item.id][0]);
      add(card,'small',(open?'Ends ':'Closed ')+stamp(item.start+day));
      add(card,'strong',review(item.rows));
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
    if(focus){
      const cover=focus.rows.map(r=>r.kind);
      const required=id===5?['Image or video','Historical expectation','Capability record']:['Observation'];
      const missing=required.filter(type=>!cover.includes(type));
      add(records,'p',missing.length?'Evidence gaps · '+missing.join(' · '):'Evidence categories present. Reliability and independence still require review.');
      if(!cover.includes('Official confirmation')&&!cover.includes('Official denial'))add(records,'p','Official position unknown.');
    }
    $('rvSource').hidden=!focus||!active(focus,now);
    if(!focus)add(records,'p','Start a review to record public references.');
    if(focus){
      add(records,'strong',review(focus.rows));
      for(const r of focus.rows){
        const card=add(records,'article','');
        add(card,'b',r.kind+' · '+r.origin);
        add(card,'small','Published '+r.date+' · manual entry'+(Number.isSafeInteger(r.logged)&&r.logged<=now?' · '+stamp(r.logged):''));
        add(card,'p',r.note);
        const link=add(card,'a',r.link);link.href=r.link;link.target='_blank';link.rel='noopener noreferrer';
        if(active(focus,now))button(card,'Remove entry',()=>{focus.rows=focus.rows.filter(x=>x!==r);save();});
      }
    }
    const docs=window.NWPublicationIndex?.()||[];
    const hits=docs.filter(d=>topics[id][1].test(d.title));
    add(matches,'p',docs.length?'Stored publications · '+hits.length+' title matches in '+docs.length+' dated records. Context only.':'Stored publications unavailable. No live search.');
    for(const d of hits.slice(0,4)){
      if(!/^https:\/\//.test(d.url))continue;
      const link=add(add(matches,'p',''),'a',d.date+' · '+d.publisher+' · '+d.title);
      link.href=d.url;link.target='_blank';link.rel='noopener noreferrer';
    }
    $('rvSource').elements.date.max=utc(now);
  }
  $('rvSource').onsubmit=e=>{
    e.preventDefault();
    const item=items.get(+topic.value),r=Object.fromEntries(new FormData(e.target));
    if(!item||!active(item,Date.now()))return render();
    if(!valid(r,Date.now()))return $('rvError').textContent='Check date, source and HTTPS link. Remove credentials, query and fragment.';
    r.link=new URL(r.link).href;
    if(item.rows.length>=30||item.rows.some(x=>x.link===r.link))return $('rvError').textContent='Duplicate link or 30 entries reached.';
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
  $('reviewOpen').onclick=()=>{render();dialog.showModal();};
  $('rvClose').onclick=()=>dialog.close();
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  setInterval(()=>{if(dialog.open)render();},60000);
})();
