// Display-only staging reports. Store bounded text snapshots, never raw feeds or DOM.
(function(root){
  'use strict';
  const trace=typeof module==='object'?require('./staging-trace.js'):root.NWTrace;
  const KEY='nw.staging.briefs.v1',LIMIT=30,MAX=24;
  const modes=['Observed','Assessed','Unknown'];
  const date=t=>new Date(t).toISOString().slice(0,19).replace('T',' ')+' UTC';
  const name=k=>k==='morning'?'Morning Brief':'Evening Brief';
  const validTime=t=>Number.isSafeInteger(t)&&t>=1e12&&t<1e14;
  function clean(value){
    return String(value??'').replace(/https?:\/\/\S+|(?:bearer|(?:x-)?api[-_ ]?key|token|password|secret|authorization)\s*[:= ]\s*(?:(?:bearer|basic)\s+)?\S+/gi,'[redacted]')
      .replace(/[\x00-\x1f\x7f]+/g,' ').trim().slice(0,240).trimEnd();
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
  function build(brief,inputs={},previous=null){
    const at=brief.snapshot.t;
    const rows=[],seen=new Set(),gaps=[];
    let truncated=false;
    function add(kind,r,title,identity){
      if(!r)return;
      const key=fingerprint(kind+'|'+(identity||r.eventId||r.signalId||r.id||r.url||title));
      if(seen.has(key))return;
      seen.add(key);
      if(rows.length>=MAX){truncated=true;return;}
      const evidence=trace.model(kind,r,at);
      const row={key,title:clean(title)||'Untitled record'};
      for(const field of ['mode','scope','flag','timestamp','source','quality','uncertainty','basis','gaps'])row[field]=clean(evidence[field]);
      row.signature=fingerprint(JSON.stringify(row));
      rows.push(row);
    }
    if(inputs.sample){
      add('snapshot',inputs.sample,'ADS-B cache sample','cache');
      if(rows[0].mode!=='Observed')gaps.push('ADS-B · no current verified snapshot.');
      else gaps.push('ADS-B · partial receiver coverage. A sample cannot establish complete traffic.');
    }else gaps.push('ADS-B · no current verified snapshot.');
    if(brief.newsCoverage?.status!=='SUFFICIENT')gaps.push('News · coverage incomplete or no relevant reports available.');
    if(!brief.externalEventCoverage?.checked)gaps.push('External events · collection not confirmed.');
    if(!inputs.aisChecked)gaps.push('Maritime · current feed coverage unverified.');
    else gaps.push('Maritime · limited pilot area. Coverage outside it is unknown.');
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
    return {at,kind:brief.snapshot.kind,build:clean(inputs.build),news:brief.news?.articles?.length||0,rows,gaps,comparison};
  }
  const safeText=x=>typeof x==='string'&&x.length<=240&&clean(x)===x;
  function valid(report){
    if(!report||!validTime(report.at)||!['morning','evening'].includes(report.kind)||
      !safeText(report.build)||!Number.isSafeInteger(report.news)||report.news<0||
      !Array.isArray(report.gaps)||report.gaps.length>10||!report.gaps.every(safeText)||
      !Array.isArray(report.rows)||report.rows.length>MAX)return false;
    const c=report.comparison;
    if(c!==null&&(!c||!validTime(c.at)||!['morning','evening'].includes(c.kind)||
      ![c.added,c.updated,c.missing].every(n=>Number.isInteger(n)&&n>=0&&n<=MAX)))return false;
    return report.rows.every(r=>r&&modes.includes(r.mode)&&['','TEST DATA','EXAMPLE'].includes(r.flag)&&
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
  if(typeof module==='object'&&module.exports){module.exports={build,valid,read,KEY,LIMIT,MAX};return;}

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
  function open(title,sub){
    if(!drawer.classList.contains('show'))opener=document.activeElement;
    get('briefTitle').textContent=title;
    drawer.querySelector('.eye').textContent=sub;
    content.replaceChildren();drawer.classList.add('show');
    sheet.scrollTop=0;get('briefClose').focus({preventScroll:true});
  }
  function bar(){
    const nav=node('div',undefined,'br-actions');
    nav.append(button('Report archive · '+history().length,archive),
      button('Print / Save PDF',()=>window.print()));
    return nav;
  }
  function storageNote(){
    return node('p',temporary?'Storage unavailable or unreadable. New reports are kept in this tab only.':
      'Saved in this browser · latest '+LIMIT+' briefs. Choose Save as PDF in the print dialog for a permanent copy.','br-note br-screen');
  }
  function view(report,archived=false){
    open(name(report.kind),'NordicWatch · '+report.build+(archived?' · Archive':''));
    const heading=node('div',undefined,'br-head');
    heading.append(node('span',date(report.at)),bar());
    content.append(heading,node('p',archived?'Historical snapshot · conditions may have changed.':'Staging snapshot · partial coverage. Test data may be present.','br-notice'));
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
    gaps.append(node('h3','Coverage & data gaps'));
    const list=node('ul');
    for(const gap of report.gaps)list.append(node('li',gap));
    gaps.append(list,node('p','Relevant stored news evaluated: '+report.news));
    content.append(gaps);
    for(const mode of [...modes,'Examples']){
      const rows=report.rows.filter(r=>mode==='Examples'?r.flag:!r.flag&&r.mode===mode);
      if(!rows.length)continue;
      const group=node('section',undefined,'br-group');group.dataset.mode=mode;
      group.append(node('h3',mode==='Examples'?'Examples & test data':mode));
      for(const r of rows){
        const item=node('article');
        item.append(node('small',[r.flag||r.scope,r.change].filter(Boolean).join(' · ')),
          node('h4',r.title),node('p',r.source+' · '+r.timestamp,'br-source'));
        if(r.basis)item.append(node('p','Evidence · '+r.basis));
        item.append(node('p','Data quality · '+r.quality+'  /  Uncertainty · '+r.uncertainty),node('p','Data gaps · '+r.gaps));
        group.append(item);
      }
      content.append(group);
    }
    if(!report.rows.some(r=>!r.flag))content.append(node('h3','Unknown'),node('p','Insufficient evidence to assess change. No current source records qualify for this report.'));
    content.append(node('p','Observed is limited to the stated measurement. Assessed is an interpretation with supporting evidence. Neither establishes a threat.','br-note'),storageNote());
  }
  function archive(){
    open('Report archive','NordicWatch · v1.6 STAGING');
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
    session=[report,...reports].slice(0,LIMIT);
    temporary=stored===null||!storage.setItem(KEY,JSON.stringify(session));
    view(report);
  }
  get('reportArchive').onclick=archive;
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&drawer.classList.contains('show')&&!get('explanationDrawer').classList.contains('show'))get('briefClose').click();
  });
  get('briefClose').addEventListener('click',()=>opener?.focus?.({preventScroll:true}));
  root.NWBrief={present,archive};
})(globalThis);
