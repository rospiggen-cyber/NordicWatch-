// Read-only overview. Diagnostics and archived reports have different clocks.
(function(root){
  'use strict';
  const analysis=typeof module==='object'?require('./staging-insights.js'):root.NWInsights;
  function summarize(reports){
    const latest=reports[0];
    if(!latest)return null;
    const records=latest.rows.filter(r=>!r.flag);
    const counts=['Observed','Assessed','Unknown'].map(mode=>records.filter(r=>r.mode===mode).length);
    const day=Math.floor(latest.at/86400000);
    const dates=new Set(reports.filter(r=>r.kind===latest.kind).map(r=>Math.floor(r.at/86400000))
      .filter(d=>d<day&&d>=day-7));
    const groups=analysis.compare(reports,latest,7);
    const comparable=groups.filter(g=>!g.reason);
    const trend=comparable[0]||groups[0];
    return {latest,counts,days:dates.size,excluded:latest.rows.length-records.length,trend,
      comparable:comparable.length,flagged:comparable.filter(g=>g.flag).length};
  }
  const metrics=['air','sea','news','gaps'];
  const valid=n=>Number.isSafeInteger(n)&&n>=0&&n<=10000000;
  function situation(now,health,air,sea,news){
    const fresh=health?.d?.tone==='ok'&&Number.isSafeInteger(air?.at)&&air.at<=now&&now-air.at<=600000;
    return {at:now,air:fresh&&valid(air.count)?air.count:null,
      sea:sea?.state==='Cached · partial'&&valid(sea.count)&&sea.count>0&&sea.count<=300&&
        Number.isSafeInteger(sea.sampleAt)&&sea.sampleAt<=now&&now-sea.sampleAt<=1200000?sea.count:null,
      news:valid(news?.count)&&news.count>0?news.count:null,
      gaps:news?.total===10&&valid(news.gaps)&&news.gaps<=10?news.gaps:null};
  }
  function changes(current,prior){
    if(!prior||!Number.isSafeInteger(prior.at)||prior.at>current.at||prior.at<1e12||
      !metrics.every(k=>prior[k]===null||valid(prior[k])))return null;
    return metrics.map(k=>{
      const a=prior[k],b=current[k];
      if(a===null)return b===null?'Unknown both visits':'Now available';
      if(b===null)return 'Now unavailable';
      return a===b?'Same count':a+' → '+b;
    });
  }
  if(typeof module==='object'&&module.exports){module.exports={summarize,situation,changes};return;}
  function mount({reports,content,node,button,date,name,archive,view,insights,geographic,storageNote}){
    const panel=node('div',undefined,'dash');
    const system=node('div',undefined,'dash-grid');
    const summary=summarize(reports);
    const section=title=>{
      const el=node('section');el.append(node('h3',title));return el;
    };
    function line(el,key,value,tone){
      const row=node('div',undefined,'dash-line');
      const val=node('strong',value??'Unknown');
      if(tone)val.dataset.tone=tone;
      row.append(node('span',key),val);el.append(row);
    }
    const store=root.NordicWatchStorage,key='nw.staging.situation.v1';
    let previous=null,lastSaved='',saved=false;
    try{previous=JSON.parse(store.getItem(key));}catch{/* Ignore malformed local data. */}
    const overview=node('div',undefined,'sit-grid');
    const config=node('label',undefined,'sit-start'),home=node('input');
    home.type='checkbox';home.checked=store.getItem('nw.staging.home')==='dashboard';
    const feedback=node('span');
    home.onchange=()=>{
      feedback.textContent=store.setItem('nw.staging.home',home.checked?'dashboard':'map')?'Saved':'Session only';
    };
    config.append(home,node('span','Open Dashboard on startup'),feedback);
    const visit=node('p',undefined,'br-source');
    const cards=[
      ['Air activity','ADS-B · Nordic selection','adsbStagingCard'],
      ['Civil maritime','Fintraffic / Digitraffic · CC BY 4.0','civilAIS'],
      ['News Intelligence','Riksdag / EU · curated titles','bulletinOpen'],
      ['Coverage gaps','Specialist checks · missing counts','specialistFilter']
    ].map(([name,label,id])=>{
      const tile=button('',()=>{
        const target=document.getElementById(id);
        if(!target)return;
        document.getElementById('briefClose').click();
        const intel=document.getElementById('mobileIntel');
        if(intel?.offsetWidth&&intel.getAttribute('aria-expanded')!=='true')intel.click();
        if(id==='specialistFilter')target.querySelector('[data-mode="gaps"]').click();
        target.scrollIntoView({block:'start'});
        if(id==='bulletinOpen')target.click();
        else{target.tabIndex=-1;target.focus({preventScroll:true});}
      });
      const value=node('strong'),detail=node('span'),delta=node('small');
      tile.append(node('b',name),value,detail,node('span',label),delta);
      overview.append(tile);return {value,detail,delta};
    });
    function updateOverview(h){
      const now=Date.now(),air=root.NWAirSummary,sea=root.NWAIS?.metrics(),news=root.NWPublicationMetrics?.();
      const current=situation(now,h,air,sea,news),diff=changes(current,previous);
      const values=metrics.map(k=>current[k]),signature=JSON.stringify(values);
      if(signature!==lastSaved&&news?.state!=='Loading'){
        saved=store.setItem(key,JSON.stringify(current));
        lastSaved=signature;
      }
      visit.textContent=(diff?'Since previous Dashboard visit · '+date(previous.at):'No previous Dashboard visit available')+
        (saved?' · This browser':' · Session only');
      const details=[
        (h?.d.label||'Unknown')+(current.air!==null?' · '+date(air.at):''),
        (sea?.state||'Unknown')+(current.sea!==null?' · '+date(sea.sampleAt):''),
        (news?.state||'Unknown')+(news?.oldest?' · oldest capture '+date(news.oldest):''),
        current.gaps===null?'Checks unavailable':'Missing evidence does not establish inactivity.'
      ];
      const units=[' aircraft',' positions',' documents',' / 10'];
      cards.forEach(({value,detail,delta},i)=>{
        value.textContent=values[i]===null?'Unknown':values[i]+units[i];
        value.dataset.tone=values[i]===null||i===3&&values[i]>0?'warn':'ok';
        detail.textContent=details[i];
        delta.textContent=diff?.[i]||'No comparison yet';
      });
    }
    function diagnostics(){
      const h=root.NWHealth?.snapshot();
      updateOverview(h);
      const sources=section('Source Health'),quota=section('ADSB.lol · last reported quota');
      if(!h){sources.append(node('p','Diagnostics unavailable'));system.replaceChildren(sources);return;}
      const {d,q}=h;
      line(sources,'ADS-B cache',d.label,d.tone);
      line(sources,'Snapshot freshness',d.cache);
      line(sources,'Provider response',d.upstream);
      if(h.cooldown)line(sources,'Retry no earlier than',d.deadline,'warn');
      for(const [key,value] of h.sources)line(sources,key,value);
      sources.append(node('p','Staging blocks describe browser policy. Provider availability remains unknown.','br-note'));
      line(quota,q.daily?'Daily limit':q.limit==='Unknown'?'Provider limit':'Limit · window unknown',q.limit);
      line(quota,'Remaining',q.left);
      if(q.used!==null){
        const meter=node('meter');meter.min=0;meter.max=100;meter.value=q.used;
        meter.setAttribute('aria-label','Quota used');meter.low=70;meter.high=90;meter.optimum=0;
        quota.append(meter);
      }
      line(quota,'Usage',q.used===null?'Unknown':Math.floor(q.used*10)/10+'% · '+q.level,q.used>=70?'warn':'');
      line(quota,'Attempts / 429s',q.attempts+' / '+q.limited);
      line(quota,'Meter since',d.since);
      line(quota,'Cloudflare KV',d.kv,d.tone==='storage'?'storage':'');
      line(quota,'Est. reads · this tab',h.reads+(h.unresolved?' + '+h.unresolved+' unresolved':''));
      quota.append(node('p','Attempts cover up to 24 h. KV excludes jobs and other tabs. Account totals unknown.','br-note'));
      system.replaceChildren(sources,quota);
      status.textContent='Diagnostics · '+(h.at?'last cache read '+date(h.at):'awaiting cache')+' · '+(root.NordicWatchStorage.degraded?'Local storage degraded':'Browser session');
    }
    const status=node('p',undefined,'br-source');
    const nav=node('div',undefined,'dash-nav');
    nav.append(button('Insights',()=>insights()),button('Geographic Insights',()=>geographic()),button('Archive · '+reports.length,archive));
    panel.append(config,visit,overview,node('p','Partial staging coverage · test data may affect specialist checks. Counts describe selected records, not traffic trends or threats.','br-note'),status,system,nav);
    if(summary){
      const {latest,counts,excluded,trend,comparable,flagged}=summary;
      const history=section('Archived data quality · '+name(latest.kind));
      history.append(node('p',date(latest.at)+' · '+latest.build,'br-source'));
      const cards=node('div',undefined,'br-counts ins-values');
      ['Observed','Assessed','Unknown'].forEach((label,i)=>{
        const card=node('div');card.dataset.mode=label;
        card.append(node('span',label),node('b',counts[i]));cards.append(card);
      });
      history.append(cards,node('p','Selected records only · '+excluded+' examples or test records excluded. A missing observation cannot establish inactivity.','br-note'));
      line(history,'Prior dates with same brief type',summary.days+' / 7');
      if(latest.at>Date.now()||Date.now()-latest.at>86400000)history.append(node('p','Outside the last 24 hours · historical only.','br-notice'));
      const gaps=node('details',undefined,'ins-details');
      gaps.append(node('summary','Coverage & data gaps'));
      for(const gap of latest.gaps)gaps.append(node('p',gap));
      history.append(gaps);
      const chart=section('Historical comparison · prior 7 UTC days');
      if(trend){
        chart.append(node('p',trend.row.source+' · '+trend.row.scope,'br-source'));
        chart.append(node('p',date(trend.history[0].at).slice(0,10)+' → '+date(latest.at).slice(0,10)+' UTC','br-note'));
        const bars=node('div',undefined,'dash-bars');
        const series=[...trend.history,{at:latest.at,count:trend.count}];
        const max=Math.max(...series.map(p=>p.count||0));
        for(const p of series){
          const col=node('div');
          col.title=date(p.at).slice(0,10)+' · '+(p.count??p.reason);
          const bar=node('span');bar.style.height=(p.count?Math.round(p.count*44/max):0)+'px';
          col.append(node('b',p.count??'—'),bar,node('small',date(p.at).slice(8,10)));bars.append(col);
        }
        chart.append(bars,node('p','UTC day · cyan = selected brief · — = gap','br-note'));
        line(chart,'Comparable days',trend.used+' / 7');
        if(!trend.reason){
          line(chart,'Median / change',trend.base+' / '+(trend.delta>0?'+':'')+trend.delta);
          line(chart,'Flagged groups',flagged+' of '+comparable,flagged?'warn':'');
        }else chart.append(node('p','Unknown · '+trend.reason+' · at least 5 comparable days required.'));
      }else chart.append(node('p','Insufficient data · no eligible records in the latest brief.'));
      chart.append(node('p','Counts reflect report selection and coverage. No threat assessment.','br-note'),
        button('Review evidence →',()=>insights(latest)));
      const grid=node('div',undefined,'dash-grid');grid.append(history,chart);panel.append(grid);
    }else{
      const empty=section('History & coverage · insufficient data');
      empty.append(node('p','Open Morning Brief or Evening Brief to start a local history. Seven-day trends need at least five comparable earlier UTC dates.'));
      panel.append(empty);
    }
    const recent=section('Recent briefs · local archive');
    for(const report of reports.slice(0,3)){
      const entry=button('',()=>view(report,true));entry.className='br-entry';
      entry.append(node('b',name(report.kind)),node('span',date(report.at)),node('span','Open →'));recent.append(entry);
    }
    if(!reports.length)recent.append(node('p','No readable briefs in this browser.'));
    recent.append(storageNote());panel.append(recent);
    content.append(panel);diagnostics();
    return diagnostics;
  }
  root.NWDashboard={mount};
})(globalThis);
