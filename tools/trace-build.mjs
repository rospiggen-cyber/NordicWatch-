import {readFileSync} from 'node:fs';

// Staging-only adapters for the legacy renderers. Fail the build on anchor drift.
export function addTrace(file,text){
  function edit(anchor,replacement,expected=1){
    const parts=text.split(anchor);
    if(parts.length!==expected+1)throw Error('Review trace integration in '+file+' at '+anchor);
    text=parts.join(replacement);
  }
  function before(anchor,extra){edit(anchor,extra+anchor);}
  if(file==='collector-swarm.js'){
    before('if(!e||e.timestamp<now-collector.windowMs)','globalThis.NWTrace?.inherit(raw,e);');
    return text;
  }
  if(file==='maritime-core.js'){
    before('return {record:errors.length?null:record,errors}', 'if(globalThis.NWTrace?.testData(raw))record.traceTest=true;');
    return text;
  }
  if(file==='situation-ui.js'){
    before('body.append(item)}',"NWTrace.append(item,'record',o);");
    before("explanationText(body,'EventScore'", "NWTrace.append(body,event.startTime?'event':event.articlePublishedAt?'news':'record',event);");
    // Keep the existing evidence selection, replacing the legacy presentation
    // which reported zero air activity even with missing cache coverage.
    const start=text.indexOf('  generateBriefLiveDetails(kind);');
    const end=text.indexOf('  }finally{briefPending=false}',start);
    if(start<0||end<=start)throw Error('Review staging brief integration');
    text=text.slice(0,start)+`  NWBrief.present(brief,{
      build:document.getElementById('brandVersion').textContent,
      sample:window.NWLicense?.permits('adsb','cache')?NWTrace.latestSample():null,
      aisChecked:!!window.NWLicense?.permits('ais','cache')&&!!window.NWAIS?.available(),
      maritime:maritimeRecords,events:activeEvents
    });
    NordicWatchStorage.setItem('NORDICWATCH_BRIEF_V2',JSON.stringify(brief.snapshot));
`+text.slice(end);
    return text;
  }
  if(file==='infrastructure-watch.js'){
    before('if(item.scope==="CROSS_BORDER_CONTEXT")box.append','NWTrace.append(box,"index",item);');
    return text;
  }
  if(file!=='index.html')return text;
  before('<script src="adsb-staging-panel.js">','<script src="staging-trace.js"></script>');
  before('<div class="card" id="adsbStagingCard"',readFileSync('tools/brief-region.html','utf8')+readFileSync('tools/trace-layout.html','utf8'));
  // Collector normalization strips provenance. Carry it in a WeakMap, without
  // changing membership, sorting, timestamps or the original data structure.
  for(const [prefix,kind,obj,end] of [
    ['air','air','a',"score:x.confidence==='CONFIRMED'?65:35})"],
    ['maritime','maritime','x.record','confidence:x.behavior?.confidence||x.risk?.confidence})'],
    ['news','news','a','score:a.risk?.score,confidence:a.risk?.confidence})'],
    ['uav','fixture','x','score:UI.riskScore(x).score,confidence:x.confidence})'],
    ['event','event','x','score:x.escalation?.escalationScore||0,confidence:x.confidence})']
  ]){
    before("collectorRecord('"+prefix+"-'",'NWTrace.link(');
    edit(end,end+',"'+kind+'",'+obj+')');
  }
  before('rawAircraft=aircraft.filter(nordic);','NWTrace.capture(j);NWTrace.snapshot(j);');
  before('adsbStagingPanel?.failure(lastErr);','NWTrace.snapshot(null);');
  before('G.events.clearLayers();activeEvents=','NWTrace.rememberExamples(allEvents);');
  // Keep the staging pilot isolated from the legacy gateway, imports and alerts.
  edit('<script src="fintraffic-ais.js?v=2"></script>','');
  const start=text.indexOf('async function syncFintraffic(){');
  const end=text.indexOf('function quarantineImport(',start);
  if(start<0||end<=start)throw Error('Review staging AIS binding');
  text=text.slice(0,start)+text.slice(end);
  edit('const FT=window.NordicWatchFintraffic;\nif(!FT)throw new Error("NordicWatch Fintraffic adapter unavailable");','');
  edit('document.getElementById("syncFintrafficBtn").onclick=syncFintraffic;','');
  edit('G.vessels.clearLayers();','G.vessels.clearLayers();window.NWAIS?.attach();');
  edit('!isFintraffic(r)||Date.now()-r.timestamp<6*3600000','!isFintraffic(r)');
  edit('function mergeMaritime(records){','function mergeMaritime(records){records=records.filter(r=>!isFintraffic(r));');
  edit('document.getElementById("aisUpdated").textContent=fintrafficError||','if(!window.NWAIS)document.getElementById("aisUpdated").textContent=fintrafficError||');
  edit('Sync Fintraffic AIS','Refresh AIS cache view');
  edit('mixed / pilot','imports + civil AIS');
  edit('maritimeRecords.length+" validated records"','maritimeRecords.length+" local records"');
  edit('.bindPopup(p).addTo(G[g])','.bindPopup(p+NWTrace.html(g==="gps"?"demo":"context",{})).addTo(G[g])');
  edit(').addTo(G.infra));','+NWTrace.html("context",{})).addTo(G.infra));',4);
  for(const [group,kind,obj,count] of [
    ['military','air','a',1],['events','event','event',2],['vessels','maritime','e',2],
    ['behavior','record','observation',1],['uav','fixture','pattern',1]
  ])edit('.bindPopup(popup).addTo(G.'+group+')',
    '.bindPopup(NWTrace.html("'+kind+'",'+obj+')+popup).addTo(G.'+group+')',count);
  edit('.bindPopup(uavPopup(incident))','.bindPopup(NWTrace.html("fixture",incident)+uavPopup(incident))');
  edit('.bindPopup(esc(p.explanation))','.bindPopup(NWTrace.html("record",p)+esc(p.explanation))');
  edit('h._layer.setPopupContent(hotspotPopup(h,score))',
    'h._layer.setPopupContent(hotspotPopup(h,score)+(details.length?details.slice(0,8).map(d=>NWTrace.html("match",d)).join(""):NWTrace.html("empty",{})))');
  before('<p>${esc(d.reason)}</p>','${NWTrace.html("match",d)}');
  edit('rawPublishedAt:raw.rawPublishedAt??dates.rawPublishedAt','traceTest:NWTrace.testData(raw),rawPublishedAt:raw.rawPublishedAt??dates.rawPublishedAt');
  before('row.append(top,meta,why,tags);','NWTrace.append(row,"news",a);');
  before('if(e.sourceUrl){const a=document.createElement(\'a\');','NWTrace.append(row,"record",e);');
  before("p.textContent=card.health.message",'NWTrace.append(content,"empty",{});');
  // Bundled reports and synthetic fixtures must not inherit a verification label.
  edit('OBSERVED · ${esc(incident.findingConfidence)} CONFIDENCE','EXAMPLE REPORT · ${esc(incident.findingConfidence)} SOURCE CONFIDENCE',2);
  edit('OBSERVED physical recovery','EXAMPLE · reported recovery');
  edit('OFFICIAL SEED SNAPSHOT":event.externalReport?"TRUSTED EXTERNAL SOURCE','BUNDLED EXAMPLE":event.externalReport?"BUNDLED EXTERNAL REPORT');
  edit('evidenceTitle=event.confidence===','evidenceTitle=event.seed||event.externalReport?"EXAMPLE":event.confidence===');
  before('el.append(meta,title,desc);box.prepend(el)','NWTrace.append(el,"air",row.a);');
  edit('esc(evidenceLabel(e.evidence))','esc(NWTrace.testData(e)?"TEST DATA":evidenceLabel(e.evidence))');
  edit('Open verified source','Open supplied source');
  edit('CONFIRMED EVENT · ${event.seed?"OFFICIAL SEED SNAPSHOT":"LIVE FEED"}','${event.seed||event.externalReport?"EXAMPLE REPORT":"EVENT REPORT"}');
  before('box.prepend(row)}for(const pattern of uavPatterns)','NWTrace.append(row,"fixture",incident);');
  edit('meta.textContent="OBSERVED DATA · "+event.behavior.region','meta.textContent="MARITIME RECORD · "+event.behavior.region');
  for(const [end,kind,obj] of [
    ['${event.description}`;', 'event','event'],
    ['${correlation?.signals.length?" INFERRED: "+correlation.signals.join(" "):""}`;','fixture','report'],
    ['${event.behavior.statement}`;','maritime','event.record']
  ]){
    const anchor=end+'row.append(meta,title,desc);';
    edit(anchor,anchor+'NWTrace.append(row,"'+kind+'",'+obj+');');
  }
  return text;
}
