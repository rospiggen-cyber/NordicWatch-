// Only literal mentions in archived titles. No geocoding or location inference.
(function(root){
  'use strict';
  const regions=[
    ['ISL','Iceland',76,106,'ísland'],
    ['NOR','Norway',308,204,'norge|noreg'],
    ['SWE','Sweden',392,243,'sverige'],
    ['FIN','Finland',510,191,'suomi'],
    ['DNK','Denmark',326,405,'danmark'],
    ['EST','Estonia',514,324,'estland|eesti'],
    ['LVA','Latvia',520,368,'lettland|latvija'],
    ['LTU','Lithuania',510,413,'litauen|lietuva']
  ].map(([id,name,x,y,aliases])=>({id,name,x,y,
    match:new RegExp('(?<![\\p{L}\\p{N}_])(?:'+name+'|'+aliases+')(?![\\p{L}\\p{N}_])','iu')}));
  const utc=r=>Math.floor(r.at/86400000);
  function collect(report){
    const groups=new Map(regions.map(r=>[r.id,new Map()]));
    let eligible=0,unmatched=0;
    const seen=new Set();
    for(const row of report.rows){
      if(row.flag||row.mode!=='Assessed'||row.scope!=='Relevance only'||!row.basis||
        !row.source||row.source==='Unknown'||!row.timestamp||row.timestamp==='Unknown'||
        /degraded coverage|precision unverified/i.test(row.gaps)||seen.has(row.key))continue;
      seen.add(row.key);eligible++;
      let found=false;
      for(const r of regions){
        const mention=row.title.normalize('NFC').match(r.match);
        if(!mention)continue;
        groups.get(r.id).set(row.key,{row,word:mention[0]});found=true;
      }
      if(!found)unmatched++;
    }
    const blocked=report.gaps.some(g=>/^(Selection capped|News ·)/.test(g))||
      report.rows.some(r=>!r.flag&&r.scope==='Relevance only'&&/degraded coverage|precision unverified/i.test(r.gaps));
    return {groups,eligible,unmatched,blocked};
  }
  function analyze(reports,current){
    const previous=reports.filter(r=>r.kind===current.kind&&utc(r)<utc(current)).sort((a,b)=>b.at-a.at)[0];
    const now=collect(current),past=previous&&collect(previous);
    const items=regions.map(region=>{
      const rows=[...now.groups.get(region.id).values()];
      const prior=past?[...past.groups.get(region.id).values()]:[];
      const sources=list=>JSON.stringify([...new Set(list.map(x=>x.row.source))].sort());
      const reason=!rows.length?'No eligible mention':!previous?'No earlier matching brief':
        !prior.length?'No comparable earlier mention':now.blocked||past.blocked?'Incomplete or capped selection':
        sources(rows)!==sources(prior)?'Source mix changed':'';
      return {...region,rows,prior,reason,delta:reason?null:rows.length-prior.length};
    });
    return {previous,items,eligible:now.eligible,unmatched:now.unmatched,blocked:now.blocked};
  }
  if(typeof module==='object'&&module.exports){module.exports={analyze};return;}
  function mount({reports,current,node,button,date,name,content,view,insights}){
    const timeline=[...reports].sort((a,b)=>a.at-b.at);
    let index=current?timeline.findIndex(r=>r.at===current.at&&r.kind===current.kind):timeline.length-1;
    if(index<0&&current){timeline.push(current);timeline.sort((a,b)=>a.at-b.at);index=timeline.indexOf(current);}
    const header=node('div',undefined,'br-head');
    header.append(node('strong','Nordic & Baltic · headline mentions'),button('← Insights',()=>insights(timeline[index])));
    content.append(header,node('p','Country names in saved news headlines. A mention does not verify an event or its location.','br-note'));
    const controls=node('div',undefined,'geo-controls');
    const prev=button('‹',()=>go(index-1)),next=button('›',()=>go(index+1));
    prev.setAttribute('aria-label','Earlier brief');next.setAttribute('aria-label','Later brief');
    const range=node('input');range.type='range';range.min=0;range.max=Math.max(0,timeline.length-1);
    range.setAttribute('aria-label','Saved brief timeline');range.oninput=()=>go(Number(range.value));
    const stamp=node('strong'),when=node('div');
    when.append(stamp,range);controls.append(prev,when,next);
    const main=node('div',undefined,'geo-grid'),left=node('div'),detail=node('section',undefined,'geo-detail');
    detail.setAttribute('aria-live','polite');
    main.append(left,detail);content.append(controls,main);
    const svg=(tag,attrs)=>{
      const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
      for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);
      return el;
    };
    let choice,changes=false;
    const mode=node('div',undefined,'geo-mode');
    const counts=button('Mentions',()=>{changes=false;go(index);});
    const difference=button('Change',()=>{changes=true;go(index);});
    const jump=button('Evidence ↓',()=>detail.scrollIntoView({block:'center'}));
    mode.append(counts,difference,jump);
    const signed=n=>n>0?'+'+n:String(n);
    function go(i){
      index=i;range.value=i;prev.disabled=i<=0;next.disabled=i>=timeline.length-1;range.disabled=timeline.length<2;
      const report=timeline[i];
      stamp.textContent=report?name(report.kind)+' · '+date(report.at):'No saved briefs';
      range.setAttribute('aria-valuetext',stamp.textContent);
      const data=analyze(timeline,report||{at:0,kind:'',rows:[],gaps:[]});
      const {items,previous}=data;
      if(!choice)choice=(items.find(x=>x.delta!==null)||items.find(x=>x.rows.length)||items[2]).id;
      counts.setAttribute('aria-pressed',String(!changes));
      difference.setAttribute('aria-pressed',String(changes));
      left.replaceChildren(mode);
      const map=svg('svg',{viewBox:'0 0 640 480',class:'geo-map','aria-label':'Headline mentions by country',role:'img'});
      map.append(svg('path',{d:root.NWOutlines.context,fill:'#142b40'}));
      const keys=node('div',undefined,'geo-keys');
      for(const r of items){
        const group=svg('g',{'data-id':r.id});
        const value=changes?(r.delta===null?'—':signed(r.delta)):(r.rows.length||'—');
        const fill=changes?(r.delta>0?'#18798a':r.delta<0?'#785ba5':'#446688'):'#18798a';
        const shape=svg('path',{d:root.NWOutlines[r.id],fill:value==='—'?'#314b60':fill});
        const label=svg('text',{x:r.x,y:r.y+6,'text-anchor':'middle'});
        label.textContent=r.id+' '+value;
        group.append(shape,svg('rect',{x:r.x-41,y:r.y-15,width:82,height:30,rx:9}),label);
        group.onclick=()=>select(r);map.append(group);
        const key=button(r.name+' · '+value,()=>select(r));
        key.dataset.id=r.id;keys.append(key);
      }
      const legend=changes?'Teal = more · violet = fewer · blue = same · — = unavailable':'Teal = mention · — = no eligible data';
      left.append(map,node('p',legend+' · Natural Earth','br-note'),keys);
      if(changes&&previous)left.append(node('p','Change since '+date(previous.at),'br-source'));
      function select(r){
        choice=r.id;
        jump.textContent=r.id+' ↓';jump.setAttribute('aria-label','View evidence for '+r.name);
        for(const el of keys.children)el.setAttribute('aria-pressed',String(el.dataset.id===choice));
        for(const el of map.querySelectorAll('g'))el.classList.toggle('chosen',el.dataset.id===choice);
        detail.replaceChildren(node('h3',r.name));
        if(!report){
          detail.append(node('strong','Insufficient data'),node('p','Open Morning Brief or Evening Brief to create your first local snapshot.'));return;
        }
        const metrics=node('div',undefined,'br-counts ins-values');
        for(const [key,value] of [['Selected',r.rows.length||'—'],['Earlier',r.prior.length||'—'],['Change',r.delta===null?'—':signed(r.delta)]]){
          const box=node('div');box.append(node('span',key),node('b',value));metrics.append(box);
        }
        detail.append(metrics,node('strong',r.reason?'Unknown · '+r.reason:'Assessed · headline count difference','br-source'));
        if(previous)detail.append(node('p','Compared with '+name(previous.kind)+' · '+date(previous.at)+' ('+(utc(report)-utc(previous))+' UTC '+(utc(report)-utc(previous)===1?'day':'days')+' apart).'));
        detail.append(node('p','Partial coverage · high uncertainty. Missing mentions cannot establish inactivity.','br-note'));
        for(const [desc,entries,source] of [['Selected',r.rows,report],['Earlier',r.prior,previous]]){
          if(!source)continue;
          const section=node('details',undefined,'ins-details');
          section.open=desc==='Selected';
          section.append(node('summary',desc+' · evidence & sources'));
          for(const {row,word} of entries){
            const item=node('article');
            item.append(node('strong',row.title),node('p',row.source+' · '+row.timestamp,'br-source'),
              node('p','Matched “'+word+'” · '+row.quality+' · '+row.uncertainty),node('p',row.gaps));
            section.append(item);
          }
          section.append(button('Open brief →',()=>view(source,true)));detail.append(section);
        }
      }
      select(items.find(x=>x.id===choice));
      if(report)left.append(node('p','Eligible headlines · '+data.eligible+' / Without a mapped name · '+data.unmatched+(data.blocked?' / Limited selection':''),'br-note'));
    }
    go(index);
    content.append(node('p','Each headline counts once per named country. Only dated relevance assessments with sources qualify. Examples, test data and unknowns are excluded. Changes require matching sources and uncapped coverage in the latest same-type brief from an earlier UTC date.','br-note'));
  }
  root.NWGeographic={mount};
})(globalThis);
