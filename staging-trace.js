// Display-only provenance. No network, persistence, alert or scoring hooks.
(function(root){
  'use strict';
  const air=new WeakMap(),ais=new WeakSet(),examples=new Set();
  const unknown='Unknown';
  // Only display factors emitted by the scoring model, never free-form payloads.
  const factors=/^(geographic relevance|military significance|actor significance|source confidence|novelty score|persistence score|baseline deviation|cross domain correlation|temporal relevance|infrastructure relevance) \((?:100|[0-9]{1,2})(?:\.[0-9]+)?\)$/;
  // Keep the originating object out of scores, exported data and local storage.
  const origins=new WeakMap();
  function link(row,kind,raw){
    origins.set(row,{kind,raw});
    return row;
  }
  function inherit(row,normalized){
    if(normalized&&origins.has(row))origins.set(normalized,origins.get(row));
  }
  function time(value){
    if(value instanceof Date)value=value.getTime();
    if(typeof value==='string'){
      if(!/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d))?$/.test(value))return null;
      const day=new Date(value.slice(0,10));
      if(!Number.isFinite(+day)||day.toISOString().slice(0,10)!==value.slice(0,10))return null;
      value=Date.parse(value);
    }
    return Number.isFinite(value)&&value>=1e12&&value<1e14?value:null;
  }
  function host(value){
    try{
      const u=new URL(value);
      if(u.protocol==='https:'&&!u.username&&!u.password)return u.hostname;
    }catch{}
    return '';
  }
  function testData(r){
    return !!(r.traceTest||r.test||r.demo||r.synthetic||r.mock||r.source?.quality==='mock'||(Array.isArray(r.tags)&&r.tags.includes('mock'))||
      /(?:^|[-_ ])(?:mock|synthetic|demo|test data|training)(?:$|[-_ :])/i.test([r.id,r.title,r.source?.name,r.source?.license,r.sourceName,typeof r.source==='string'?r.source:''].join(' ')));
  }
  // The cache already ages seen_pos at response time. Never subtract it twice.
  function capture(j){
    if(j.source!=='adsb.lol'||j.live!==false||j.observation!=='DELAYED_CACHED_PUBLIC_ADSB'||testData(j))return;
    const snapshot=time(j.snapshotAt);
    const served=Number.isFinite(j.now)?time(j.now*1000):null;
    if(!snapshot||!served||served<snapshot-1000||served-snapshot>601000)return;
    for(const a of j.ac||[]){
      if(a&&typeof a==='object'&&Number.isFinite(a.seen_pos)&&a.seen_pos>=0&&a.seen_pos<=600){
        const position=served-Math.round(1000*a.seen_pos);
        if(position<=snapshot+1000)air.set(a,position);
      }
    }
  }
  function rememberExamples(events){
    for(const e of events)if(e.seed||e.externalReport)examples.add('event-'+e.id);
  }
  function registerAIS(rows){for(const row of rows)ais.add(row);}
  function model(kind,r={},now=Date.now()){
    r=r||{};
    const origin=origins.get(r);
    if(origin){kind=origin.kind;r=origin.raw;}
    const url=r.sourceUrl||r.source?.url||r.url||r.link;
    let source=host(url);
    let at=r.timestamp,clock='Record',scope='Record',basis='',limit=0;
    let mode=unknown,quality='Incomplete',uncertainty=unknown;
    let gap='Direct observation not established';
    const test=kind==='demo'||testData(r)||!!(r.originalRecord&&testData(r.originalRecord));
    const sample=!!(r.seed||r.externalReport||examples.has(r.id)||r.originalRecord?.seed||r.originalRecord?.externalReport||kind==='fixture'||r.domain==='UAV'||/^uav-/.test(r.id||''));
    if(kind==='air'||kind==='snapshot'){
      source='ADSB.lol · staging cache';
      at=kind==='air'?air.get(r):r.snapshotAt;
      clock=kind==='air'?'Position estimate':'Snapshot';
      scope=kind==='air'?'Position only':'Cache sample';
      mode='Observed';limit=600000;
      gap='Partial sensor coverage. Identity, role and intent are not verified.';
      basis=kind==='air'?'Cached position with reported position age':'Dated ADS-B cache response';
      if(kind==='air'&&(!Number.isFinite(r.lat)||!Number.isFinite(r.lon)||Math.abs(r.lat)>90||Math.abs(r.lon)>180))at=null;
      if(kind==='snapshot'&&!(Array.isArray(r.ac)&&r.source==='adsb.lol'&&r.live===false&&r.observation==='DELAYED_CACHED_PUBLIC_ADSB'))at=null;
    }else if(kind==='maritime'){
      if(ais.has(r)&&r.type==='vessel_position'&&Number.isFinite(r.lat)&&Number.isFinite(r.lon)){
        source='Fintraffic / Digitraffic';scope='Position only';mode='Observed';
        clock='Position';basis='AIS position from the pilot feed';limit=1800000;
        gap='Partial AIS coverage. Vessel activity and intent are unverified.';
      }else{
        scope='Maritime import';gap='Imported record. Provider and completeness not independently verified.';
      }
    }else if(kind==='event'){
      at=r.startTime;clock='Scheduled start';scope='Event report';
      gap='A scheduled start does not confirm that the event took place.';
    }else if(kind==='news'||kind==='index'){
      const news=kind==='news';
      at=news?r.articlePublishedAt:r.seenAt;
      clock=!news||r.timestampSource==='seendate'?'Indexed':
        ['updatedAt','updated','lastUpdatedAt'].includes(r.timestampSource)?'Updated':
        ['publishedAt','articlePublishedAt','published','pubDate','dc:date'].includes(r.timestampSource)?'Publication':'Report';
      scope='Source report';
      gap='Report time is not event time. The underlying claim is unverified.';
      const why=Array.isArray(r.risk?.why)?r.risk.why.filter(x=>typeof x==='string'&&factors.test(x)):[];
      if(news&&r.timeStatus!=='TIME_UNCERTAIN'&&r.timestampStatus!=='UNKNOWN'&&why.length){
        mode='Assessed';scope='Relevance only';basis='Article ranking factors · '+why.slice(0,3).join(' · ');
      }
    }else if(kind==='match'){
      scope='Geographic match';
      if((r.reason==='Signal region matches '+r.linkedHotspot+'.'||r.reason==="Signal location is within the hotspot's 300 km radius.")&&r.linkedHotspot&&r.originalRecord&&!testData(r.originalRecord)&&!r.originalRecord.seed){
        mode='Assessed';
        basis=r.reason.startsWith('Signal region matches')?'Record matches the configured region.':
          'Record falls within the configured 300 km radius.';
      }
      gap='Geographic proximity does not establish a causal link.';
    }else if(kind==='context'||kind==='demo'){
      source='NordicWatch · configured layer';scope='Map context';gap='Reference geography only. No dated observation.';
    }else if(kind==='empty'){
      scope='Coverage';gap='No supporting records available. Activity remains unknown.';
    }else if(kind==='fixture'){
      scope='Example report';clock='Reported';
    }else if(r.domain==='AVIATION'){
      scope='Archived record';clock='Collector';
      gap='Original position time not established in this record.';
      if(r.source==='Public ADS-B')source='Public ADS-B · archive';
    }
    const t=time(at);
    const dayOnly=r.timePrecision==='DATE'||(typeof at==='string'&&at.length===10);
    const timestamp=t===null?unknown:clock+' · '+(dayOnly?new Date(t).toISOString().slice(0,10)+' (date only)':new Date(t).toISOString().slice(0,19).replace('T',' ')+' UTC');
    const gaps=[gap];
    if(r.degraded===true||r.coverage?.degraded===true)gaps.push('Source reports degraded coverage.');
    if(r.timeStatus==='TIME_UNCERTAIN'||r.timestampStatus==='UNKNOWN')gaps.push('Time precision unverified.');
    if(!source)gaps.push('Source unavailable.');
    if(t===null)gaps.push('Time unavailable.');
    if(dayOnly)gaps.push('Exact time unavailable.');
    const future=t!==null&&t>now;
    if(future)gaps.push('Future timestamp.');
    const expired=limit&&t!==null&&now-t>limit;
    if(expired)gaps.push('Outside the freshness window.');
    if(test||sample||!source||!t||future||expired||dayOnly||!basis)mode=unknown;
    if(test||sample){
      quality=test?'Test data':'Bundled example';
      gaps.unshift('Not a verified observation.');
      if(!source)source=test?'Test fixture':'Bundled dataset';
    }else if(expired){quality='Stale';uncertainty='High';}
    else if(mode==='Observed'){quality='Partial coverage';uncertainty='Not quantified';}
    else if(mode==='Assessed'){quality='Source and time available';uncertainty='Not quantified';}
    else if(source&&t&&!future){quality='Unverified';}
    if(!test&&!sample&&!expired){
      if(!source||!t||future||dayOnly||r.timeStatus==='TIME_UNCERTAIN'||r.timestampStatus==='UNKNOWN')uncertainty='High · incomplete timing or provenance';
      else if(['LOW','MEDIUM','HIGH'].includes(r.uncertainty))uncertainty=r.uncertainty+' · source reported';
      else if(mode==='Assessed')uncertainty='Elevated · indirect evidence';
    }
    if(['news','event','record','index'].includes(kind)){
      const text=[r.title,r.description,r.summary].join(' ');
      if(/\b(?:cyber\w*|IT[- ](?:incident|outage|disruption|störning)|ransomware)\b/i.test(text)){
        scope='IT incident report';
        gaps.unshift('Physical operations: impact unconfirmed. IT disruption alone cannot establish an outage.');
      }
      if(/\bGNSS\b/i.test(text)){
        const c=r.observationCoverage;
        if(!Number.isSafeInteger(c?.observed)||c.observed<=0||c.observed!==c.expected||c.complete!==true){
          mode=unknown;
          if(!test&&!sample&&!expired)quality='Incomplete';
          uncertainty='High · incomplete observations';
          gaps.unshift('GNSS coverage incomplete. Neither interference nor normal conditions can be established.');
        }
      }
    }
    return {recent:mode!==unknown&&kind!=='snapshot'&&kind!=='air'&&kind!=='maritime'&&
      r.timeStatus!=='TIME_UNCERTAIN'&&r.timestampStatus!=='UNKNOWN'&&r.timestampSource!=='seendate'&&now-t<=86400000,
      mode,scope,source:source||unknown,timestamp,quality,uncertainty,gaps:gaps.join(' '),
      basis:mode===unknown?'':basis,flag:test?'TEST DATA':sample?'EXAMPLE':''};
  }
  const escape=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  function html(kind,record){
    const m=model(kind,record);
    const fields=[['Source',m.source],['Timestamp',m.timestamp],['Data quality',m.quality],['Uncertainty',m.uncertainty],['Data gaps',m.gaps]];
    if(m.basis)fields.push(['Evidence',m.basis]);
    return '<details class="nw-trace" data-mode="'+m.mode+'"><summary><strong>'+m.mode+'</strong> '+escape(m.flag||m.scope)+'</summary><dl>'+
      fields.map(([k,v])=>'<dt>'+k+'</dt><dd>'+escape(v)+'</dd>').join('')+'</dl></details>';
  }
  function append(el,kind,record){
    el.insertAdjacentHTML('beforeend',html(kind,record));
  }
  let latest=null;
  function snapshot(j){
    // Retain only the validated sample metadata for local reports.
    latest=j&&!testData(j)&&Array.isArray(j.ac)?{source:j.source,snapshotAt:j.snapshotAt,
      observation:j.observation,live:j.live,ac:[]}:null;
    const box=document.getElementById('adsbStagingCard');
    box.querySelector('.nw-trace')?.remove();
    append(box,j?'snapshot':'empty',j||{});
  }
  const api={positionTime:a=>air.get(a),latestSample:()=>latest,model,link,inherit,capture,rememberExamples,registerAIS,html,append,snapshot,testData};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.NWTrace=api;
})(globalThis);
