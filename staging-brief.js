// Display-only staging reports. Store bounded text snapshots, never raw feeds or DOM.
(function(root){
  'use strict';
  const trace=typeof module==='object'?require('./staging-trace.js'):root.NWTrace;
  const KEY='nw.staging.briefs.v1',LIMIT=30,MAX=24;
  const modes=['Observed','Assessed','Unknown'];
  const date=t=>new Date(t).toISOString().slice(0,19).replace('T',' ')+' UTC';
  const name=k=>k==='morning'?'Morning Intelligence Brief':'Evening Brief';
  const validTime=t=>Number.isSafeInteger(t)&&t>=1e12&&t<1e14;
  function clean(value){
    return String(value??'').replace(/https?:\/\/\S+|(?:bearer|(?:x-)?api[-_ ]?key|token|password|secret|authorization)\s*[:= ]\s*(?:(?:bearer|basic)\s+)?\S+/gi,'[redacted]')
      .replace(/[\x00-\x1f\x7f]+/g,' ').trim().slice(0,240).trimEnd();
  }
  function airReading(sample,at){
    if(!sample||!validTime(sample.at)||sample.at>at||at-sample.at>600000||
      !Number.isSafeInteger(sample.count)||sample.count<0||!Array.isArray(sample.times)||
      sample.times.length!==sample.count||sample.times.some(t=>!validTime(t)||t>at||t>sample.at+1000))return null;
    const count=sample.times.filter(t=>at-t<=600000).length;
    return {count,expired:sample.count-count};
  }
  function reference(sea,b,days){
    const required={7:5,30:15,90:45}[days];
    const aligned=sea&&b&&b.ref===sea.at&&b.current===sea.total&&Number.isInteger(b.used)&&b.used>=0&&b.used<=days;
    const valid=aligned&&!b.reason&&b.used>=required&&Number.isFinite(b.base)&&b.base>0&&
      b.delta===sea.total-b.base&&Number.isFinite(b.threshold)&&b.threshold>=5;
    const label=days+'d · ';
    if(!valid)return label+(aligned?b.used:0)+'/'+required+' required dates';
    return label+'median '+b.base+' ('+(b.delta>0?'+':'')+b.delta+', '+b.used+' dates)'+
      (Math.abs(b.delta)>=b.threshold?' · review':'');
  }
  function assess(sea,baseline){
    const points=[];
    for(const p of (sea?.series||[]).slice(-18)){
      if(!validTime(p?.at)||!Number.isSafeInteger(p.n)||p.n<=0){points.length=0;continue;}
      const gap=p.at-points.at(-1)?.at;
      if(gap>900000||gap<300000)points.length=0;
      points.push(p);
    }
    if(!sea||points.at(-1)?.at!==sea.at||points.at(-1)?.n!==sea.total)points.length=0;
    let summary='No comparable AIS series available.';
    if(points.length>=4){
      const start=points[0],change=sea.total-start.n;
      summary='Civil AIS sample '+(change===0?'unchanged':change>0?'up '+change:'down '+Math.abs(change))+
        ' ('+Math.abs(100*change/start.n).toFixed(1)+'%) over '+Math.round((sea.at-start.at)/60000)+' min ('+start.n+' → '+sea.total+').';
    }
    const references=sea?[7,30,90].map(days=>reference(sea,typeof baseline==='function'?baseline(days):days===7?baseline:null,days)):[];
    if(sea&&!references.some(x=>x.includes('median')))summary+=' Too little history to judge whether this is unusual.';
    return {summary,points,references};
  }
  function displayTitle(title){
    return title.replace(/(^|·\s*)[@?*#_–-]{2,}$/,'$1Unknown callsign');
  }
  function fingerprint(text){
    let h=2166136261;
    for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);
    return (h>>>0).toString(16);
  }
  function diff(rows,previous){
    if(!previous)return null;
    const before=new Map(previous.rows.map(r=>[r.key,r]));
    const changes={at:previous.at,kind:previous.kind,added:0,updated:0,missing:0};
    for(const row of rows){
      const old=before.get(row.key);
      if(!old){changes.added++;row.change='New in report';}
      else if(old.signature!==row.signature){changes.updated++;row.change='Updated';}
      before.delete(row.key);
    }
    changes.missing=before.size;
    return changes;
  }
  function originKey(r,explicit=false){
    const prefix=trace.testData(r)?'fixture:':'';
    for(const value of [r.originUrl,r.originalSourceUrl,r.canonicalUrl,explicit?null:r.url]){
      if(!value)continue;
      try{
        const u=new URL(value);
        if(!/^https?:$/.test(u.protocol)||u.username||u.password||u.pathname==='/')continue;
        u.hash='';
        for(const k of [...u.searchParams.keys()])if(/^(utm_|fbclid$|gclid$)/i.test(k))u.searchParams.delete(k);
        return prefix+u.href;
      }catch{}
    }
    if(explicit)return null;
    return prefix+(r.eventId||r.signalId||r.id||r.title);
  }
  function build(brief,inputs={},previous=null){
    const at=brief.snapshot.t;
    const rows=[],seen=new Set(),gaps=[];
    let truncated=false;
    const articles=new Map();
    const input=[...(brief.developments||[]).map(d=>d.article),...(brief.news?.articles||[])].filter(Boolean);
    const origins=new Set(input.map(r=>originKey(r,true)).filter(Boolean));
    const keyOf=r=>{
      const key=originKey(r);
      return origins.has(key)?key:(trace.testData(r)?'fixture:':'')+(r.eventId||r.signalId||r.id||key);
    };
    const stamp=r=>{
      const value=r.updatedAt||r.lastUpdatedAt||r.articlePublishedAt;
      const t=typeof value==='number'?value:Date.parse(value);
      return t<=at?t:0;
    };
    for(const r of input){
      const key=keyOf(r),old=articles.get(key),t=stamp(r);
      if(!old||t<=at&&t>(stamp(old)||0))articles.set(key,r);
    }
    function add(kind,r,title,identity){
      if(kind==='news'){
        identity=keyOf(r);r=articles.get(identity);title=r.title;
      }
      if(!r)return;
      const key=fingerprint(kind+'|'+(identity||r.eventId||r.signalId||r.id||r.url||title));
      if(seen.has(key))return;
      seen.add(key);
      if(rows.length>=MAX){truncated=true;return;}
      const evidence=trace.model(kind,r,at);
      const row={key,title:clean(title)||'Untitled record'};
      for(const field of ['mode','scope','flag','timestamp','source','quality','uncertainty','basis','gaps'])row[field]=clean(evidence[field]);
      row.signature=fingerprint(JSON.stringify(row));
      if(evidence.recent)row.recent=true;
      rows.push(row);
    }
    if(inputs.sample){
      add('snapshot',inputs.sample,'ADS-B cache sample','cache');
      if(rows[0].mode!=='Observed')gaps.push('ADS-B · no current verified snapshot.');
      else gaps.push('ADS-B · partial receiver coverage. A sample cannot establish complete traffic.');
    }else gaps.push('ADS-B · no current verified snapshot.');
    if(brief.newsCoverage?.status!=='SUFFICIENT')gaps.push('News · limited to selected sources.');
    if(!brief.externalEventCoverage?.checked)gaps.push('GDELT and external events paused.');
    if(!inputs.aisChecked)gaps.push('Maritime · current feed coverage unverified.');
    else gaps.push('Maritime · partial Fintraffic selection. West coast and Öresund coverage uncertain.');
    for(const d of brief.developments||[]){
      if(d.article)add('news',d.article,d.article.title);
      else if(d.event)add('event',d.event,d.event.title);
      else if(d.signal)add('record',d.signal,d.signal.title);
      else for(const item of d.situation?.observations||[])add('record',item,item.title);
    }
    for(const article of brief.news?.articles||[])add('news',article,article.title);
    for(const event of inputs.events||[])add('event',event,event.title);
    for(const r of inputs.maritime||[])add('maritime',r,r.title);
    if(truncated)gaps.push('Selection capped at '+MAX+' records. Other records may be available.');
    if(rows.some(r=>r.flag))gaps.push('Examples and test data are shown separately and excluded from evidence totals.');
    const comparison=diff(rows.filter(r=>!r.flag),previous&&{...previous,rows:previous.rows.filter(r=>!r.flag)});
    return {at,kind:brief.snapshot.kind,build:clean(inputs.build),news:new Set((brief.news?.articles||[]).map(keyOf)).size,rows,gaps,comparison};
  }
  const safeText=x=>typeof x==='string'&&x.length<=240&&clean(x)===x;
  function valid(report){
    if(!report||!validTime(report.at)||!['morning','evening'].includes(report.kind)||
      !safeText(report.build)||!Number.isSafeInteger(report.news)||report.news<0||
      !Array.isArray(report.gaps)||report.gaps.length>10||!report.gaps.every(safeText)||
      !Array.isArray(report.rows)||report.rows.length>MAX)return false;
    if(['seaAt','airAt','previousSea','previousAir'].some(k=>report[k]!==undefined&&(!validTime(report[k])||report[k]>report.at)))return false;
    const c=report.comparison;
    if(c!==null&&(!c||!validTime(c.at)||!['morning','evening'].includes(c.kind)||
      ![c.added,c.updated,c.missing].every(n=>Number.isInteger(n)&&n>=0&&n<=MAX)))return false;
    return report.rows.every(r=>r&&(r.recent===undefined||r.recent===true)&&modes.includes(r.mode)&&['','TEST DATA','EXAMPLE'].includes(r.flag)&&
      ['title','key','signature','source','scope','timestamp','quality','uncertainty','basis','gaps'].every(k=>safeText(r[k]))&&
      (!r.change||['Updated','New in report'].includes(r.change))&&
      (r.mode==='Unknown'||(!r.flag&&r.basis&&r.timestamp!=='Unknown'&&r.source!=='Unknown')));
  }
  function read(storage){
    try{
      const data=JSON.parse(storage.getItem(KEY)||'[]');
      if(!Array.isArray(data)||data.length>LIMIT||!data.every(valid))return null;
      return data;
    }catch{return null;}
  }
  if(typeof module==='object'&&module.exports){module.exports={reference,assess,airReading,displayTitle,build,valid,read,KEY,LIMIT,MAX};return;}

  const get=id=>document.getElementById(id);
  const drawer=get('briefDrawer'),sheet=drawer.querySelector('.sheet'),content=get('briefContent');
  const storage=root.NordicWatchStorage;
  let temporary=false,session=[],opener;
  function history(){
    const saved=read(storage);
    if(saved===null)temporary=true;
    return saved??session;
  }
  function node(tag,text,cls){
    const el=document.createElement(tag);
    if(cls)el.className=cls;
    if(text!==undefined)el.textContent=clean(text);
    return el;
  }
  function button(text,run){
    const el=node('button',text);el.type='button';el.onclick=run;return el;
  }
  let refreshDashboard;
  function open(title,sub){
    refreshDashboard=null;
    if(!drawer.classList.contains('show'))opener=document.activeElement;
    get('briefTitle').textContent=title;
    drawer.querySelector('.eye').textContent=sub;
    content.replaceChildren();drawer.classList.add('show');
    sheet.scrollTop=0;get('briefClose').focus({preventScroll:true});
  }
  function bar(report){
    const nav=node('div',undefined,'br-actions');
    nav.append(button('Report archive · '+history().length,archive),button('Insights',()=>insights(report)),
      button('Geographic Insights',()=>geographic(report)),button('Print / Save PDF',()=>window.print()));
    return nav;
  }
  function storageNote(){
    return node('p',temporary?'Storage unavailable or unreadable. New reports are kept in this tab only.':
      'Saved in this browser · latest '+LIMIT+' briefs. Save as PDF to retain charts and publications. Turn off browser headers and footers.','br-note br-screen');
  }
  function section(title){
    const box=node('section',undefined,'mb-panel');
    box.append(node('h3',title));
    return box;
  }
  function activity(report,lead){
    const at=report.at,air=root.NWAirSummary;
    const allowed=root.NWLicense?.permits('adsb','cache');
    const health=allowed&&root.NWHealth?.snapshot(at)?.d;
    const reading=health?.tone==='ok'&&report.rows.some(r=>r.scope==='Cache sample'&&r.mode==='Observed'&&!r.flag)
      ?airReading(air,at):null;
    const sea=root.NWAIS?.briefing(at);
    const {summary,points,references}=assess(sea,days=>root.NWBaseline?.regional(at,days,-1));
    const airText=!reading?'Air sample unavailable':reading.count?reading.count+' military-feed ADS-B '+(reading.count===1?'match':'matches'):
      reading.expired?'All returned positions expired':'No matches in the military ADS-B sample';
    const hours=root.NWBaseline?.hours?.();
    const toggle=button('SV',()=>render(!swedish));
    toggle.className='mb-lang';
    lead.firstChild.append(toggle);
    const title=node('strong'),analysis=node('p'),refs=node('small');
    const press=node('p',undefined,'br-source');
    lead.append(title,analysis,refs,press);
    let coverage;
    function summarize(){
      if(coverage===undefined)return;
      if(!coverage?.ready){
        press.textContent=swedish?'Regional nyhetsbevakning saknas.':'Regional news coverage unavailable.';
        return;
      }
      const {matched,ready,items}=coverage;
      const countries=items.filter(c=>c.rows.length).length;
      press.textContent=swedish?
        'Regionala nyheter · '+matched+(matched===1?' strategisk träff':' strategiska träffar')+' från '+countries+' utgivarländer · '+ready+'/8 flöden tillgängliga.':
        'Regional news · '+matched+' strategic '+(matched===1?'match':'matches')+' from '+countries+' publisher '+(countries===1?'country':'countries')+' · '+ready+'/8 feeds available.';
    }
    let swedish=false;
    function render(sv){
      swedish=sv;summarize();
      lead.lang=sv?'sv':'en';
      toggle.textContent=sv?'EN':'SV';
      toggle.setAttribute('aria-label',sv?'Show English summary':'Visa svensk sammanfattning');
      lead.firstChild.firstChild.nodeValue=sv?'Sammanfattning':'Executive Summary';
      const same=[];
      if(sea&&report.previousSea===sea.at)same.push('AIS');
      if(reading&&report.previousAir===air.at)same.push('ADS-B');
      const airSv=!reading?'Flygdata saknas':reading.count?'Militärt ADS-B-urval · '+reading.count+(reading.count===1?' träff':' träffar'):
        reading.expired?'Flygpositionerna är för gamla':'Inga träffar i det militära ADS-B-urvalet';
      title.textContent=sv?airSv+' · '+(sea?sea.total+' civila AIS-positioner':'AIS-data saknas'):
        airText+' · '+(sea?sea.total+' civil AIS positions':'AIS unavailable')+'.';
      let trend='Ingen jämförbar AIS-serie.';
      if(points.length>=4){
        const first=points[0],change=sea.total-first.n;
        trend='AIS-urvalet '+(change===0?'var oförändrat':(change>0?'ökade':'minskade')+' med '+
          Math.abs(100*change/first.n).toFixed(1).replace('.',',')+' %')+' på '+
          Math.round((sea.at-first.at)/60000)+' min ('+first.n+' → '+sea.total+').';
      }
      if(sea&&!references.some(x=>x.includes('median')))trend+=' Historiken räcker ännu inte för att avgöra om förändringen är ovanlig.';
      analysis.textContent=sv?trend+' Mottagningen påverkar antalet.':summary+' Counts depend on reception.';
      if(same.length)analysis.textContent+=sv?' Samma mätning som i förra morgonrapporten för '+same.join(' och ')+'.':
        ' Same '+same.join(' and ')+' sample as the previous morning brief.';
      const scope=hours==null?(sv?'Lokal historik':'Local history'):(sv?'Centralt · '+hours+' timvärden + lokala data':'Central · '+hours+' hourly samples + local data');
      refs.textContent=sea?scope+(sv?' · samma UTC-timme · ':' · same UTC hour · ')+references.map(x=>sv?
        x.replace('d ·',' dygn ·').replace('required dates','dygn som krävs').replace('dates','dygn').replace('review','granska'):x).join(' | '):'';
    }
    render(false);
    const box=section('Air & Maritime Activity');
    function sampleTime(t,previous){
      return date(t).slice(11,19)+' UTC · '+Math.floor((at-t)/60000)+' min ago'+
        (previous===t?' · unchanged sample':previous>t?' · older sample':'');
    }
    const status=!allowed?'Paused':health?.tone==='ok'?'Position timing unverified':health?.label||'Awaiting cache';
    box.append(node('p','ADSB.lol /mil · '+(reading?sampleTime(air.at,report.previousAir)+' · '+reading.count+' within 10 min'+
      (reading.expired?' · '+reading.expired+' expired':''):status)),
      node('small','54–71° N, 5–32° E · Partial coverage only.'));
    box.append(node('p',sea?'Civil AIS · '+sea.total+' eligible · '+sea.selected+' mapped · '+sampleTime(sea.at,report.previousSea):
      'Civil AIS · No validated aggregate within 20 minutes.'));
    if(points.length>1){
      const graph=node('div',undefined,'mb-chart');
      const peak=Math.max(1,...points.map(p=>p.n));
      graph.setAttribute('role','img');
      graph.setAttribute('aria-label','Eligible civil AIS position counts in order: '+points.map(p=>p.n).join(', '));
      for(const p of points){
        const bar=node('span');bar.style.height=100*p.n/peak+'%';bar.title=date(p.at)+' · '+p.n;graph.append(bar);
      }
      const label=p=>date(p.at).slice(5,16)+' · '+p.n;
      box.append(graph,node('small','AIS positions · '+label(points[0])+' → '+label(points.at(-1))+' UTC · '+points.length+' samples · zero baseline'));
    }else box.append(node('small','AIS trend unavailable · Requires adjacent samples 5–15 minutes apart.'));
    const region=section('Regional Overview');
    const map=get('brRegion').content.cloneNode(true);
    region.append(map);
    if(sea?.regions?.length===7&&sea.regions.every(r=>Number.isSafeInteger(r.current)&&r.current>=0)&&
      sea.regions.reduce((s,r)=>s+r.current,0)===sea.total){
      region.append(node('small','Eligible civil AIS positions'));
      for(const r of sea.regions){
        const line=node('div',undefined,'mb-region');
        line.append(node('span',r.name),node('b',r.current===0?'—':r.current));region.append(line);
        line.style.setProperty('--share',100*r.current/sea.total+'%');
      }
    }else region.append(node('p','Regional counts unavailable. Coverage varies across the Nordic and Baltic region.'));
    region.append(node('small','— No matches, coverage uncertain · Natural Earth'));
    const group=node('div',undefined,'mb-grid');group.append(box,region);content.append(group);
    const credit=node('small','© Fintraffic / Digitraffic · CC BY 4.0 · filtered AIS. ADSB.lol · ODbL 1.0. Sample changes may reflect reception.');
    content.append(credit);
    return data=>{coverage=data;summarize();};
  }
  // Optional navigation hints only. Link terms never affect matching or scoring.
  const linkTerms=[
    ['NATO',/nato/],['Baltic Sea',/baltic-sea|ostersjon|ostersjoen/],
    ['Rail',/railway|railways|togtrafikken|tagtrafik/],['Bridges',/bridge|bridges|brua/],
    ['Flight restrictions',/flight-restrictions/],['Airspace',/airspace|luftrom|luftrum/],
    ['Electricity market',/electricity-market|elmarknad/],['Power grid',/power-grid|kraftnett|elnat/],
    ['Fuel stations',/petrol-stations|fuel-stations/],['Pipelines',/pipeline|pipelines/],
    ['Emergency services',/emergency-agency|emergency-services/],['Sabotage',/sabotage/],
    ['Military capabilities',/military-capabilities/],['Vehicles',/vehicles|biler|fordon/],
    ['Russia',/russia|russland|ryssland/],['Ukraine',/ukraine|ukraina/],['Poland',/poland|polen/],
    ['Microsoft',/microsoft/],['Vulnerabilities',/vulnerability|vulnerabilities/],
    ['Cyberattacks',/cyberattack|cyberattacks|cyberattacker|cyber-attack/]
  ].map(([label,re])=>[label,new RegExp('(?:^|[-_.])(?:'+re.source+')(?:[-_.]|$)','i')]);
  function articleLabel(row){
    const slug=new URL(row.url).pathname.split('/').filter(Boolean).pop()||'';
    const hints=linkTerms.filter(([,re])=>re.test(slug)).slice(0,2).map(([label])=>label);
    return row.tags.join(' · ')+(hints.length?' — '+hints.join(', '):'');
  }
  async function strategicNews(box,at,updateSummary){
    const status=node('small','Checking regional publishers…');
    box.append(status);
    try{
      const data=await root.NWBriefRegional(at);
      if(!box.isConnected)return;
      updateSummary(data);
      status.textContent='Grouped by publisher country. Topics from headlines, keywords after the dash from article links. Publication times in UTC.';
      const grid=node('div',undefined,'mb-press-grid');
      const more=node('div',undefined,'mb-press-grid mb-extra');
      let extra=0;
      function article(row){
        const line=node('div',undefined,'mb-article');
        const label=articleLabel(row);
        const link=node('a',label+' ↗');
        link.href=row.url;link.target='_blank';link.rel='noopener noreferrer';
        const time=date(row.at).slice(5,16);
        link.setAttribute('aria-label',row.publisher+' · '+label+' · '+time+' UTC');
        line.append(link,node('small',row.publisher+' · '+time));
        return line;
      }
      for(const country of data.items){
        const group=node('div');
        group.dataset.country=country.id;
        group.append(node('strong',country.name+' · '+country.total));
        if(country.rows.length)group.append(article(country.rows[0]));
        else group.append(node('small',country.complete?'No topic match':country.paused?'Paused in this tab':'Feed unavailable'));
        grid.append(group);
        for(const row of country.rows.slice(1)){
          more.append(article(row));extra++;
        }
      }
      box.append(grid);
      if(extra){
        const toggle=button('',()=>expand(toggle.getAttribute('aria-expanded')!=='true'));
        function expand(open){
          toggle.setAttribute('aria-expanded',String(open));
          toggle.textContent=open?'Show latest per country':'Show '+extra+' more '+(extra===1?'article':'articles');
          more.classList.toggle('mb-collapsed',!open);
        }
        expand(false);box.append(toggle,more);
      }
    }catch{
      status.textContent='Regional news unavailable.';
      updateSummary(null);
    }
  }
  async function official(box,at,key){
    const state=node('p','Checking official publications…');box.append(state);
    try{
      const data=await root.NWBriefPublications(at);
      if(!box.isConnected)return;
      function related(parent,item){
        for(const other of item.related||[]){
          const link=node('a',other.publisher+' · '+other.date.slice(0,10));
          link.href=other.url;link.target='_blank';link.rel='noopener noreferrer';link.title=other.title;
          parent.append(' · Related ',link);
        }
      }
      if(data.latest){
        const link=node('a',data.latest.title);
        link.href=data.latest.url;link.target='_blank';link.rel='noopener noreferrer';
        key.append(node('small',data.latest.publisher+' · Published '+date(data.latest.at)+' · '+data.recent+' timed '+(data.recent===1?'publication':'publications')+', incident time unknown'),link);
        related(key,data.latest);
      }else key.append(node('small',data.count?'No matched official titles with a confirmed publication time in this window. Date-only entries excluded.':'Official coverage unavailable.'));
      state.textContent=data.count?data.total+' topic matches in '+data.count+' titles · '+data.items.length+' further selections from the last week · Metadata only.':
        'No current publication sample available.';
      for(const item of data.items){
        const line=node('p',undefined,'mb-title'),link=node('a',item.title);
        link.href=item.url;link.target='_blank';link.rel='noopener noreferrer';
        line.append(node('span',item.publisher+(item.feed==='no'?' · updated ':' · ')+item.date.slice(0,10)),' · ',link);related(line,item);box.append(line);
      }
      const sources=node('div',undefined,'mb-feeds');
      for(const label of data.health)sources.append(node('small',label.replace('Cached · HTTP 200 · ','')));
      box.append(sources);
      if(data.latest||data.items.some(d=>d.publisher==='European Commission'))box.append(node('small','© European Union · CC BY 4.0 · selected metadata'));
    }catch{state.textContent='Official publication cache unavailable.';}
  }
  async function industrial(){
    if(!get('didmOpen')||!get('didmContext'))return;
    const box=section('European industrial disruptions · 30 complete UTC days');
    content.append(box);
    try{
      const res=await fetch('/beta/disruption-summary',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(4500)});
      if(!res.ok)throw Error();
      const data=await res.json(),v=data.views?.Europe30;
      const age=Date.now()-data.good;
      if(data.statusData!=='OK'||!(age>=0&&age<=10800000))throw Error();
      const feeds=data.europe||[];
      box.append(node('small','Core scan '+date(data.good)+' · European feeds current: '+feeds.filter(f=>f.status==='OK').length+'/'+feeds.length+' · Partial coverage.'));
      if(data.status==='SUPPRESSED'||!v?.total){
        box.append(node('p','No publishable reviewed total. This does not establish inactivity.'));
        return;
      }
      box.append(node('p','Reviewed occurrences: '+v.total+' · Through '+date(v.end-1)+'. Cause not assessed.'));
      for(const [key,n] of Object.entries(v.changes||{}))box.append(node('small',key+' since previous snapshot: '+n));
      box.append(node('p',v.sources.join(' · ')));
    }catch{box.append(node('p','Current reviewed coverage unavailable.'));}
  }
  function morning(report){
    const evidence=report.rows.filter(r=>!r.flag);
    const known=evidence.filter(r=>r.mode!=='Unknown');
    const lead=section('Executive Summary');
    if(!known.length)lead.append(node('p','Insufficient evidence for regional conclusions.'));
    const key=section('Key Developments · Last 24 hours');
    const recent=known.filter(r=>r.recent);
    for(const r of recent.slice(0,4))key.append(node('p',displayTitle(r.title)+' · '+r.source+' · '+r.timestamp));
    if(!recent.length)key.append(node('small','No verified event times in this selection.'));
    else key.append(node('small','Showing '+Math.min(recent.length,4)+' of '+recent.length+' · Report times may differ from event times.'));
    content.append(lead,key);
    const regional=section('Strategic News · Nordic & Baltic · Last 24 hours');
    regional.classList.add('mb-press');
    content.append(regional);
    const updateSummary=activity(report,lead);
    const news=section('News & Official Reports');
    if(report.news)news.append(node('small',report.news+' additional stored news items.'));
    content.append(news);
    const print=content.querySelector('.br-actions button:last-child');
    print.disabled=true;
    Promise.allSettled([industrial(),official(news,report.at,key),strategicNews(regional,report.at,updateSummary)]).finally(()=>{print.disabled=false;});
  }
  function view(report,archived=false){
    const isMorning=report.kind==='morning';
    open(name(report.kind),'NordicWatch · '+report.build+(archived?' · Archive':''));
    const heading=node('div',undefined,'br-head');
    heading.append(node('span',date(report.at)),bar(report));
    content.append(heading,node('p',archived?'Historical snapshot · conditions may have changed.':'Staging snapshot · partial coverage. Test data may be present.','br-notice'));
    if(isMorning){
      const logo=node('img');logo.src='icon-192.png';logo.alt='';logo.width=38;logo.height=38;
      heading.prepend(logo);
      if(!archived)morning(report);
    }
    if(isMorning&&archived)content.append(node('p','Historical evidence only. Charts, regional news and official publications are available in the original PDF if saved.'));
    const counts=node('div',undefined,'br-counts');
    for(const mode of modes){
      const box=node('div');box.dataset.mode=mode;
      box.append(node('b',report.rows.filter(x=>!x.flag&&x.mode===mode).length),node('span',mode));counts.append(box);
    }
    content.append(counts,node('p','Counts describe selected records only. Missing observations cannot establish an absence of activity.','br-note'));
    const change=node('section',undefined,'br-change');
    change.append(node('h3','Since the previous brief'));
    const c=report.comparison;
    if(c){
      change.append(node('p',name(c.kind)+' · '+date(c.at)),
        node('strong',c.added+' new in report · '+c.updated+' updated · '+c.missing+' no longer listed'),
        node('p','Differences reflect selection and coverage. A missing record does not confirm resolution.'));
    }else change.append(node('p','No previous archived report for comparison. This is the first snapshot.'));
    content.append(change);
    const gaps=node('section',undefined,'br-gaps');
    gaps.append(node('h3',isMorning?'Data Quality · Coverage & data gaps':'Coverage & data gaps'));
    const list=node('ul');
    for(const gap of report.gaps)list.append(node('li',gap));
    gaps.append(list);
    if(!isMorning||archived)gaps.append(node('p','Relevant stored news evaluated: '+report.news));
    if(isMorning&&!archived){
      const pair=node('div',undefined,'mb-quality');
      pair.append(change,gaps);content.append(pair);
    }else content.append(gaps);
    for(const mode of [...modes,'Examples']){
      const rows=report.rows.filter(r=>mode==='Examples'?r.flag:!r.flag&&r.mode===mode);
      if(!rows.length)continue;
      const group=node('section',undefined,'br-group');group.dataset.mode=mode;
      if(isMorning&&!archived&&rows.length===1&&rows[0].scope==='Cache sample'&&mode==='Observed'){
        const r=rows[0];
        group.classList.add('mb-cache');
        group.append(node('small','Observed · ADS-B cache sample · '+r.timestamp+' · '+r.gaps));
        content.append(group);continue;
      }
      group.append(node('h3',mode==='Examples'?'Examples & test data':mode));
      if(isMorning&&mode==='Unknown'){
        const table=node('table',undefined,'mb-unknown'),head=table.createTHead().insertRow();
        const common=rows.every(r=>r.scope==='Archived record'&&r.source===rows[0].source&&r.gaps===rows[0].gaps);
        if(common)group.append(node('small',rows[0].source+' · '+rows[0].gaps));
        const labels=common?['Unverified record','Collection time','Report change']:['Unverified record','Source & time','Limitation'];
        for(const label of labels)head.append(node('th',label));
        const body=table.createTBody();
        for(const r of rows){
          const tr=body.insertRow();
          const fields=common?[displayTitle(r.title),r.timestamp.replace(/^Collector · /,''),r.change||'—']:
            [displayTitle(r.title),r.source+' · '+r.timestamp,r.gaps];
          for(const value of fields)tr.append(node('td',value));
        }
        group.append(table);content.append(group);continue;
      }
      for(const r of rows){
        const item=node('article');
        item.append(node('small',[r.flag||r.scope,r.change].filter(Boolean).join(' · ')),
          node('h4',displayTitle(r.title)),node('p',r.source+' · '+r.timestamp,'br-source'));
        if(r.basis)item.append(node('p','Evidence · '+r.basis));
        item.append(node('p','Data quality · '+r.quality+'  /  Uncertainty · '+r.uncertainty),node('p','Data gaps · '+r.gaps));
        group.append(item);
      }
      content.append(group);
    }
    if(!report.rows.some(r=>!r.flag))content.append(node('h3','Unknown'),node('p','Insufficient evidence to assess change. No current source records qualify for this report.'));
    content.append(node('p','Observed = measurement only. Assessed = interpretation supported by evidence. Neither establishes a threat.','br-note'),storageNote());
  }
  function geographic(current){
    open('Geographic Insights','NordicWatch · v5.4 STAGING');
    root.NWGeographic.mount({reports:history(),current,node,button,date,name,content,view,insights});
  }
  function insights(current,days=7){
    const reports=history();
    current=current||reports[0];
    open('Intelligence & Insights','NordicWatch · v5.4 STAGING');
    const nav=node('div',undefined,'br-head br-screen');
    const windows=node('div',undefined,'ins-windows');
    for(const n of [1,7,30]){
      const btn=button(n===1?'Prior day':n+' days',()=>{
        insights(current,n);
        content.querySelector('[aria-pressed=true]').focus({preventScroll:true});
      });
      btn.setAttribute('aria-pressed',String(n===days));windows.append(btn);
    }
    nav.append(windows,button('Geographic Insights',()=>geographic(current)),button('Archive',archive));content.append(nav);
    if(!current){
      content.append(node('h3','Insufficient data','ins-empty'),
        node('p','Open Morning Brief or Evening Brief to save a first snapshot. Repeat on different UTC dates to compare the same type of brief.'),storageNote());
      return;
    }
    const cards=root.NWInsights.compare(reports,current,days);
    if(Date.now()-current.at>86400000||current.at>Date.now()){
      content.append(node('p','Check the report date. This snapshot is outside the last 24 hours.','br-notice'));
    }
    const flagged=cards.filter(x=>x.flag).length;
    content.append(node('p',name(current.kind)+' · '+date(current.at)+' · '+current.build,'br-source'),
      node('p','Local archive · '+reports.length+' / '+LIMIT+' briefs. Latest matching brief per prior UTC day. Each count covers distinct selected records in one brief.','br-note'));
    const overview=node('section',undefined,'br-change');
    overview.append(node('h3',days===1?'Previous UTC day':days+' prior UTC days'),
      node('strong',!cards.some(x=>!x.reason)?'Unknown · Insufficient data':days===1?'Descriptive comparison only':'Flagged differences · '+flagged+' / '+cards.filter(x=>!x.reason).length+' comparable groups'),
      node('p','Reports reflect selection and coverage. Missing records cannot establish inactivity. Test data, examples and unknowns are excluded. No threat assessment.'));
    if(!cards.length)overview.append(node('p','No eligible records in this brief. Review the coverage notes below.'));
    content.append(overview);
    const evidence=(label,r)=>button(label,()=>view(r,true));
    for(const x of cards){
      const group=node('section',undefined,'br-group');group.dataset.mode=x.row.mode;
      const card=node('article');
      card.append(node('small',x.row.mode+' · '+x.row.scope),node('h4',x.row.source),
        node('p',x.used+' / '+days+' comparable days · Gaps '+(days-x.used)));
      const metrics=node('div',undefined,'br-counts ins-values');
      for(const [label,value] of [['Selected',x.count],[days===1?'Previous':'Median',x.base],['Change',x.delta>0?'+'+x.delta:x.delta]]){
        const box=node('div');box.append(node('span',label),node('b',value??'—'));metrics.append(box);
      }
      card.append(metrics);
      const chart=node('div',undefined,'ins-chart');
      const peak=Math.max(x.count,...x.history.map(h=>h.count||0));
      for(const h of [...x.history,{at:current.at,count:x.count}]){
        const bar=node('span');
        bar.title=date(h.at).slice(0,10)+' · '+(h.count??h.reason);
        if(h.count===null)bar.className='gap';
        else bar.style.height=(100*h.count/peak)+'%';
        chart.append(bar);
      }
      card.append(chart,node('p',date(x.history[0].at).slice(0,10)+' → '+date(current.at).slice(0,10)+' UTC · dashed = gap · cyan = selected brief','br-note'));
      if(x.reason)card.append(node('strong','Unknown · '+x.reason),node('p','Requires an uncapped, comparable selection and at least '+x.required+' prior UTC '+(x.required===1?'day':'days')+' from the same source and scope.'));
      else if(days===1)card.append(node('p','One day provides a comparison only. No deviation test.'));
      else card.append(node('strong',x.flag?'Assessed · Unusual record count':'Assessed · Below deviation threshold',x.flag?'br-notice':''),
        node('p','Absolute change '+Math.abs(x.delta)+(x.flag?' ≥ ':' < ')+'threshold '+Number(x.threshold.toFixed(3))+'. Threshold = larger of 2 records or 3 × 1.4826 × median absolute deviation ('+x.mad+').'),
        node('p','Uncertainty is high. This comparison describes the brief, not underlying activity. Collection times and source coverage may vary.'));
      const details=node('details',undefined,'ins-details');
      details.append(node('summary','Evidence & daily counts'));
      for(const h of x.history){
        const label=(h.report?date(h.report.at):date(h.at).slice(0,10))+' · '+(h.count??h.reason);
        details.append(h.report?evidence(label+' →',h.report):node('p',label));
      }
      card.append(details);group.append(card);content.append(group);
    }
    const coverage=node('section',undefined,'br-gaps');
    coverage.append(node('h3','Selected brief · coverage & gaps'));
    for(const gap of current.gaps)coverage.append(node('p',gap));
    coverage.append(evidence('Open selected brief →',current));content.append(coverage,storageNote());
  }
  get('showInsights').onclick=()=>insights();
  function archive(){
    open('Report archive','NordicWatch · v5.4 STAGING');
    const reports=history();
    content.append(node('p','Open a saved snapshot without generating a new report.','br-note'));
    if(!reports.length)content.append(node('p','No briefs saved here. Open Morning Brief or Evening Brief to create one.'));
    for(const report of reports){
      const entry=button('',()=>view(report,true));entry.className='br-entry';
      entry.append(node('b',name(report.kind)),node('span',date(report.at)),node('span','Open →'));content.append(entry);
    }
    content.append(storageNote());
  }
  function present(brief,inputs){
    const stored=read(storage);
    const reports=stored??session;
    const report=build(brief,inputs,reports[0]);
    const previous=reports.find(r=>r.kind===report.kind&&r.at<=report.at);
    const sea=report.kind==='morning'&&root.NWAIS?.briefing(report.at);
    if(sea)report.seaAt=sea.at;
    if(report.kind==='morning'&&inputs.sample&&report.rows.some(r=>r.scope==='Cache sample'&&r.mode==='Observed'))
      report.airAt=Date.parse(inputs.sample.snapshotAt);
    if(previous?.seaAt<=report.at)report.previousSea=previous.seaAt;
    if(previous?.airAt<=report.at)report.previousAir=previous.airAt;
    session=[report,...reports].slice(0,LIMIT);
    temporary=stored===null||!storage.setItem(KEY,JSON.stringify(session));
    view(report);
  }
  get('showDashboard').onclick=()=>{
    open('Situation Dashboard',get('brandVersion').textContent);
    refreshDashboard=root.NWDashboard.mount({reports:history(),content,node,button,date,name,archive,view,insights,geographic,storageNote});
  };
  window.addEventListener('load',()=>{
    if(location.hash!=='#system-health'&&storage.getItem('nw.staging.home')==='dashboard'&&!drawer.classList.contains('show'))get('showDashboard').click();
  });
  for(const event of ['nw-health-render','nw-situation'])document.addEventListener(event,()=>{
    if(drawer.classList.contains('show'))refreshDashboard?.();
  });
  get('briefClose').addEventListener('click',()=>{refreshDashboard=null;});
  get('reportArchive').onclick=archive;
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&drawer.classList.contains('show')&&!get('explanationDrawer').classList.contains('show'))get('briefClose').click();
  });
  get('briefClose').addEventListener('click',()=>opener?.focus?.({preventScroll:true}));
  root.NWBrief={present,archive};
})(globalThis);
