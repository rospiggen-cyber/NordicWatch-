// Local civil AIS summaries only. Per-position data never enters the area store.
(function(root){
  'use strict';
  const marked=x=>x&&(x.demo||x.mock||x.synthetic||x.test||x.traceTest||x.fixture);
  const recent=(at,now,limit)=>Number.isSafeInteger(at)&&at>0&&at<=now&&now-at<=limit;
  function area(raw,now){
    if(!raw||marked(raw))return null;
    const {lat,lon,km}=raw,name=typeof raw.name==='string'?raw.name.trim():'';
    if(!name||name.length>40||!Number.isFinite(lat)||!Number.isFinite(lon)||!Number.isInteger(km)||
      km<5||km>200||lat<53.3||lat>66.4||lon<9.5||lon>31||lat>59.4&&lon<16)return null;
    const valid=new Map();
    for(const p of Array.isArray(raw.history)?raw.history.slice(-36):[]){
      if(!p||marked(p)||!recent(p.at,now,86400000)||!Number.isInteger(p.n)||p.n<0||p.n>300||typeof p.capped!=='boolean')continue;
      valid.set(p.at,{at:p.at,n:p.n,capped:p.capped});
    }
    return {name,lat,lon,km,history:[...valid.values()].sort((a,b)=>a.at-b.at)};
  }
  function inside(a,p){
    const rad=Math.PI/180;
    const h=Math.sin((p.lat-a.lat)*rad/2)**2+Math.cos(a.lat*rad)*Math.cos(p.lat*rad)*Math.sin((p.lon-a.lon)*rad/2)**2;
    return h<=Math.sin(a.km/12742)**2;
  }
  function record(a,entry,rows,now){
    if(!entry||marked(entry)||!recent(entry.at,now,1200000)||!rows.length||rows.length>300||
      rows.length!==entry.n||typeof entry.capped!=='boolean'||rows.some(p=>!p||marked(p)||!Number.isFinite(p.lat)||!Number.isFinite(p.lon)))return null;
    const point={at:entry.at,n:rows.filter(p=>inside(a,p)).length,capped:entry.capped};
    const last=a.history.at(-1);
    if(last&&point.at<=last.at)return point.at===last.at&&point.n===last.n&&point.capped===last.capped?last:null;
    a.history.push(point);
    a.history=a.history.slice(-36);
    return point;
  }
  function compare(a,at,now){
    const b=a.history.at(-1),p=a.history.at(-2);
    if(!b||b.at!==at||!recent(at,now,1200000))return {reason:'No validated current sample.'};
    if(!p)return {b,reason:'Waiting for a second sample.'};
    if(b.capped||p.capped)return {b,p,reason:'Comparison withheld · selection capped at 300.'};
    if(!b.n||!p.n)return {b,p,reason:'No matches in one selection · coverage unknown.'};
    if(b.at-p.at<300000||b.at-p.at>900000)return {b,p,reason:'Samples must be 5–15 minutes apart.'};
    return {b,p,delta:b.n-p.n};
  }
  if(typeof module==='object'&&module.exports){module.exports={area,inside,record,compare};return;}
  const get=id=>document.getElementById('personalWatch'+id),dialog=get('Desk');
  if(!dialog)return;
  document.body.append(dialog);
  const store=root.NordicWatchStorage,key='nw.staging.watch.v1';
  const stamp=t=>new Date(t).toISOString().slice(0,19).replace('T',' ')+' UTC';
  const describe=p=>stamp(p.at)+' · '+p.n+' matches'+(p.capped?' · capped':'');
  let areas=[],current=new Map(),temporary=false,circle,shown;
  function load(){
    let raw;
    try{raw=JSON.parse(store.getItem(key));}catch{/* Ignore unusable settings. */}
    areas=Array.isArray(raw)?raw.slice(0,8).map(x=>area(x,Date.now())).filter(Boolean):[];
  }
  load();
  function save(){
    temporary=!store.setItem(key,JSON.stringify(areas));
  }
  function observe(entry,rows){
    const now=Date.now(),before=JSON.stringify(areas);
    current.clear();
    for(const a of areas){
      a.history=a.history.filter(p=>recent(p.at,now,86400000));
      const b=record(a,entry,rows,now);
      if(b)current.set(a,b.at);
    }
    if(before!==JSON.stringify(areas))save();
    if(dialog.open){
      const focus=document.activeElement;
      const item=focus?.closest('#personalWatchList article');
      const index=item?[...item.querySelectorAll('summary,button')].indexOf(focus):-1;
      const i=item?[...get('List').children].indexOf(item):-1;
      render();
      if(index>=0)get('List').children[i]?.querySelectorAll('summary,button')[index]?.focus({preventScroll:true});
    }
  }
  root.NWWatch={observe};
  const el=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
  function button(text,run){
    const b=el('button',text);b.type='button';b.onclick=run;return b;
  }
  function hide(){
    circle?.remove();circle=null;shown=null;get('Hide').hidden=true;
  }
  function focus(a){
    hide();dialog.close();
    if(document.getElementById('mobileIntelPanel').classList.contains('mobile-open'))document.getElementById('mobileIntelClose').click();
    circle=L.circle([a.lat,a.lon],{radius:a.km*1000,color:'#6cead6',fillOpacity:.08,weight:2,dashArray:'6 5',interactive:false}).addTo(map);
    map.fitBounds(circle.getBounds(),{padding:[24,24],maxZoom:10,animate:false});
    shown=a;get('Hide').hidden=false;
  }
  function render(){
    const list=get('List'),now=Date.now(),allowed=root.NWLicense?.permits('ais','cache');
    get('Local').textContent=(temporary?'Session only · storage unavailable':'This browser')+' · '+areas.length+' / 8 areas';
    const expanded=new Set([...list.querySelectorAll('details[open]')].map(d=>d.dataset.name));
    list.replaceChildren();
    for(const a of areas){
      const {b,p,reason,delta}=compare(a,allowed?current.get(a):null,now);
      const bounds=a.lat+'° N · '+a.lon+'° E · '+a.km+' km';
      const headline=b?b.n+' selected positions'+(b.capped?' · capped':''):'Unknown';
      const detail=reason||p.n+' → '+b.n+' · '+(delta>0?'+':'')+delta+' in selection';
      const card=el('article',''),history=el('details',''),ul=el('ul',''),actions=el('div','');
      actions.className='personalWatchRow';
      history.dataset.name=a.name;history.open=expanded.has(a.name);
      for(const point of [...a.history].reverse())ul.append(el('li',describe(point)));
      history.append(el('summary','Local history · '+a.history.length),ul);
      const remove=button('Remove',()=>{
        if(!root.confirm('Remove '+a.name+' and its local history?'))return;
        if(shown===a)hide();
        get('Message').textContent='';areas=areas.filter(x=>x!==a);current.delete(a);save();render();
      });
      remove.className='remove';
      actions.append(button('View map',()=>focus(a)),button('Evidence Panel',()=>root.NWEvidence({
        topic:a.name,headline,detail,at:now,kind:!b?'Unknown':reason?'Observed':'Assessed',
        source:'Fintraffic / Digitraffic · CC BY 4.0',quality:'Rounded civil AIS positions at capture. All types.',
        uncertainty:'Reception and rounding can change the count, especially near the boundary.',
        gaps:reason||'Partial coverage outside and inside the circle.',
        scores:[{scope:'Area comparison',feed:'ais',at:b?.at,usable:!reason,coverage:detail,reason}],
        lines:[bounds,'Great-circle distance from centre ≤ radius. Comparing consecutive positive, uncapped selections 5–15 minutes apart.',
          ...[p,b].filter(Boolean).map(describe)]
      })),remove);
      card.append(el('h3',a.name),el('small',bounds),el('p',b?stamp(b.at):'Current sample unavailable'),el('strong',headline),el('p',detail),history,actions);
      list.append(card);
    }
  }
  function center(){
    const c=map.getCenter();
    get('Lat').value=c.lat.toFixed(4);get('Lon').value=c.lng.toFixed(4);
  }
  get('Center').onclick=center;get('Hide').onclick=hide;
  get('Open').onclick=()=>{
    if(!get('Name').value)center();
    get('Message').textContent='';root.NWAIS?.updateWatch();render();dialog.showModal();dialog.scrollTop=0;
  };
  get('Form').onsubmit=e=>{
    e.preventDefault();
    const a=area({name:get('Name').value,lat:get('Lat').valueAsNumber,lon:get('Lon').valueAsNumber,km:get('Km').valueAsNumber},Date.now());
    const msg=get('Message');
    if(!a){msg.textContent='Enter a name and a centre in the Baltic AIS window. North of 59.4° N use at least 16° E.';return;}
    if(areas.length>=8||areas.some(x=>x.name.toLowerCase()===a.name.toLowerCase())){msg.textContent='Use a unique name. Maximum eight areas.';return;}
    areas.unshift(a);save();root.NWAIS?.updateWatch();render();get('Name').value='';
    msg.textContent='Added '+a.name+'.';
  };
  get('Close').onclick=()=>dialog.close();
  dialog.addEventListener('keydown',e=>{if(e.key==='Escape')e.stopPropagation();});
  addEventListener('storage',e=>{if(e.key===key||e.key===null){hide();load();current.clear();if(dialog.open)root.NWAIS?.updateWatch();}});
})(globalThis);
