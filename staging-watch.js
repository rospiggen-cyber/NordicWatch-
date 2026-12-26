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
  function insight(a,at,now,size){
    const points=a.history.filter(p=>recent(p.at,now,21600000));
    const b=points.at(-1);
    const base={points,reference:[],b:null};
    if(!b||at!==b.at||!recent(at,now,1200000))return {...base,reason:'Current sample unavailable.'};
    base.b=b;
    if(![1,3,6].includes(size))return {...base,reason:'Unknown comparison window.'};
    base.reference=points.slice(-size-1,-1);
    const series=[...base.reference,b];
    if(series.some(p=>p.capped))return {...base,reason:'Selection capped at 300. Comparison withheld.'};
    if(series.some(p=>!p.n))return {...base,reason:'No matches in a sample. Activity unknown.'};
    if(series.some((p,i)=>i&&!adjacent(series[i-1],p)))return {...base,reason:'Gap in the series. Samples must be 5–15 min apart.'};
    if(base.reference.length<size)return {...base,reason:'Prior samples · '+base.reference.length+' of '+size+' needed.'};
    const sorted=base.reference.map(p=>p.n).sort((x,y)=>x-y);
    const median=(sorted[Math.floor((size-1)/2)]+sorted[Math.floor(size/2)])/2;
    return {...base,median,delta:b.n-median};
  }
  function adjacent(a,b){
    return !a.capped&&!b.capped&&a.n>0&&b.n>0&&b.at-a.at>=300000&&b.at-a.at<=900000;
  }
  if(typeof module==='object'&&module.exports){module.exports={area,inside,record,compare,insight};return;}
  const get=id=>document.getElementById('personalWatch'+id),dialog=get('Desk');
  if(!dialog)return;
  document.body.append(dialog);
  const store=root.NordicWatchStorage,key='nw.staging.watch.v1';
  const stamp=t=>new Date(t).toISOString().slice(0,19).replace('T',' ')+' UTC';
  const describe=p=>stamp(p.at)+' · '+p.n+' matches'+(p.capped?' · capped':'');
  const sessionAreas=new WeakSet();
  let areas=[],current=new Map(),temporary=false,circle,shown;
  function load(){
    let raw;
    try{raw=JSON.parse(store.getItem(key));}catch{/* Ignore unusable settings. */}
    areas=Array.isArray(raw)?raw.slice(0,8).map(x=>area(x,Date.now())).filter(Boolean):[];
  }
  load();
  function save(){
    temporary=!store.setItem(key,JSON.stringify(areas));
    if(!temporary)areas.forEach(a=>sessionAreas.delete(a));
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
    if(desk.open)overview();
    if(dialog.open){
      const focus=document.activeElement;
      const item=focus?.closest('#personalWatchList article');
      const index=item?[...item.querySelectorAll('summary,button')].indexOf(focus):-1;
      const i=item?[...get('List').children].indexOf(item):-1;
      render();
      if(index>=0)get('List').children[i]?.querySelectorAll('summary,button')[index]?.focus({preventScroll:true});
    }
  }
  root.NWWatch={observe,briefing(now,at){
    if(!root.NWLicense?.permits('ais','cache'))return [];
    return areas.map(a=>{
      const r=insight(a,current.get(a)===at?at:null,now,1);
      return {name:a.name,point:r.b,history:r.reference,delta:r.delta,reason:r.reason};
    });
  }};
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
        const next=areas.filter(x=>x!==a);
        const saved=store.setItem(key,JSON.stringify(next));
        if(!saved&&!sessionAreas.has(a)){
          // Restore the fallback memory copy too. A failed write must never look like deletion.
          save();
          get('Message').textContent='Removal failed. The area may still be saved in this browser. Check storage and try again.';
          render();get('Message').scrollIntoView({block:'nearest'});return;
        }
        temporary=!saved;
        if(saved)next.forEach(x=>sessionAreas.delete(x));
        if(shown===a)hide();
        get('Message').textContent='';areas=next;current.delete(a);render();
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
  const wi=id=>document.getElementById('wi'+id),desk=wi('Desk');
  document.body.append(desk);
  function chart(points,now){
    const node=(tag,attrs)=>{
      const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
      for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);
      return n;
    };
    const svg=node('svg',{viewBox:'0 0 348 86','aria-hidden':'true'});
    const max=Math.max(1,...points.map(p=>p.n));
    const x=p=>340-310*(now-p.at)/21600000,y=p=>76-p.n/max*66;
    for(const n of [0,max]){
      const line=y({n}),label=node('text',{x:3,y:line+4,fill:'#b7cde0','font-size':11});
      label.textContent=n;
      svg.append(label,node('path',{d:'M30 '+line+'H340',stroke:'#32526b'}));
    }
    points.forEach((p,i)=>{
      const prev=points[i-1];
      if(prev&&adjacent(prev,p))svg.append(node('line',{x1:x(prev),x2:x(p),y1:y(prev),y2:y(p),stroke:'#75decd','stroke-width':2}));
    });
    for(const p of points){
      const dot=p.capped?node('rect',{x:x(p)-3,y:y(p)-3,width:6,height:6,fill:'#ffca77'}):
        node('circle',{cx:x(p),cy:y(p),r:3,stroke:'#87ead5',fill:p.n?'#87ead5':'#081b2c'});
      const title=node('title',{});title.textContent=describe(p);dot.append(title);svg.append(dot);
    }
    return svg;
  }
  function overview(){
    const now=Date.now(),size=Number(wi('Period').value),allowed=root.NWLicense?.permits('ais','cache');
    const grid=wi('Grid'),stats=wi('Stats'),active=document.activeElement;
    const controls='summary,button',index=[...grid.querySelectorAll(controls)].indexOf(active);
    const opened=new Set([...grid.querySelectorAll('details[open]')].map(d=>d.dataset.name));
    grid.replaceChildren();stats.replaceChildren();
    let comparable=0,available=0;
    for(const a of areas){
      const {points,b,reference,median,delta,reason}=insight(a,allowed?current.get(a):null,now,size);
      if(b)available++;
      if(!reason)comparable++;
      const label=size===1?'Previous':'Median of '+size;
      const headline=b?b.n+' matches'+(b.capped?' · capped':''):'Unknown';
      const detail=reason||label+' · '+median+'   →   '+b.n+'   ('+(delta>0?'+':'')+delta+')';
      const card=el('article',''),row=el('div',''),scale=el('div',''),actions=el('div','');
      row.className=scale.className=actions.className='wi-line';
      row.append(el('h3',a.name),el('strong',headline));
      card.append(row,el('small',a.km+' km · '+(b?stamp(b.at):'No current sample')));
      const note=el('p',detail);
      if(reason)note.className='wi-gap';
      card.append(note);
      if(points.length){
        scale.append(el('small',stamp(now-21600000).slice(11,16)),el('small',stamp(now).slice(11,16)));
        card.append(chart(points,now),scale);
      }else card.append(el('p','No local samples in this window.'));
      const history=el('details',''),ul=el('ul','');
      history.dataset.name=a.name;history.open=opened.has(a.name);
      for(const p of [...points].reverse())ul.append(el('li',describe(p)));
      history.append(el('summary','Sample times & counts · '+points.length),ul);
      if(points.length)card.append(history);
      actions.append(button('View map',()=>{desk.close();focus(a);}),button('Evidence Panel',()=>root.NWEvidence({
        topic:a.name+' · '+label,headline,detail,at:now,kind:!b?'Unknown':reason?'Observed':'Assessed',
        source:'Fintraffic / Digitraffic · CC BY 4.0',quality:'Rounded civil AIS selections · all types at capture.',
        gaps:reason||'Partial reception. Other areas may overlap.',
        uncertainty:'Differences in reception or rounding can affect the count. No traffic trend is inferred.',
        scores:[{scope:'Area comparison',feed:'ais',at:b?.at,usable:!reason,coverage:detail,reason}],
        lines:[a.lat+'° N · '+a.lon+'° E · '+a.km+' km',
          'Current minus '+(size===1?'previous count.':'median of the previous '+size+' counts. The two middle counts are averaged for an even window.'),
          'Only consecutive positive uncapped selections 5–15 minutes apart qualify.',
          ...reference.map(p=>'Prior · '+describe(p)),b?'Current · '+describe(b):'No current sample.']
      })));
      card.append(actions);grid.append(card);
    }
    for(const [title,n] of [['Current areas',available],['Comparable',comparable],['Withheld',areas.length-comparable]]){
      const item=el('div','');item.append(el('b',String(n)),el('small',title));stats.append(item);
    }
    wi('Note').textContent=areas.length?areas.length+' saved areas · '+(temporary?'Session only':'Local history')+' · '+stamp(now):
      'Choose Manage areas to save your first circle. History starts when a validated sample arrives.';
    if(index>=0)grid.querySelectorAll(controls)[index]?.focus({preventScroll:true});
  }
  function openInsights(){
    if(dialog.open)dialog.close();
    root.NWAIS?.updateWatch();
    overview();desk.showModal();desk.scrollTop=0;
  }
  wi('Open').onclick=wi('FromAreas').onclick=openInsights;
  wi('Manage').onclick=()=>{desk.close();get('Open').click();};
  wi('Close').onclick=()=>desk.close();
  wi('Period').onchange=overview;
  desk.addEventListener('keydown',e=>{if(e.key==='Escape')e.stopPropagation();});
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
    sessionAreas.add(a);areas.unshift(a);save();root.NWAIS?.updateWatch();render();get('Name').value='';
    msg.textContent=temporary?'Session only. This area could not be saved in browser storage.':'Added '+a.name+'.';
  };
  get('Close').onclick=()=>dialog.close();
  dialog.addEventListener('keydown',e=>{if(e.key==='Escape')e.stopPropagation();});
  addEventListener('storage',e=>{if(e.key===key||e.key===null){hide();load();current.clear();if(dialog.open||desk.open)root.NWAIS?.updateWatch();}});
})(globalThis);
