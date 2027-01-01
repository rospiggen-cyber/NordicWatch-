(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;root.NordicWatchScanCards=api})(globalThis,function(){
  'use strict';
  const text=(el,value)=>{el.textContent=String(value??'');return el};
  const age=t=>{if(!t)return'No current evidence';const m=Math.max(0,Math.round((Date.now()-t)/60000));return m<60?m+' min ago':m<1440?Math.round(m/60)+' h ago':Math.round(m/1440)+' d ago'};
  function renderLegacy(container,cards,{onOpen}={}){if(!container)return;container.replaceChildren();for(const card of cards){const button=document.createElement('button');button.className='scan-card scan-'+card.priority.toLowerCase();button.type='button';button.dataset.collector=card.collectorId;button.setAttribute('aria-label',card.title+' scan details');const top=document.createElement('span');top.className='scan-card-top';top.append(text(document.createElement('b'),card.title),text(document.createElement('span'),card.status));const metric=document.createElement('span');metric.className='scan-card-metric';metric.append(text(document.createElement('strong'),card.score),text(document.createElement('small'),' / 100'));const meta=text(document.createElement('span'),card.observationCount+' observations · '+card.sourceCount+' sources · '+age(card.latestAt));meta.className='scan-card-meta';button.append(top,metric,meta);button.onclick=()=>onOpen?.(card);container.append(button)}}
  // A display model, not an additional scoring or threat engine.
  const ORDER=['air-activity','maritime','asw-maritime','isr-ew','infrastructure','drone-gnss','high-north','defence-posture','escalation','upstream-triggers'];
  const LABELS={
    'air-activity':['aircraft observed','Baseline not established'],
    'asw-maritime':['aircraft observed','Baseline not established'],
    'maritime':['maritime records','Baseline not established'],
    'infrastructure':['matching reports','Baseline not assessed'],
    'isr-ew':['aircraft observed','Baseline not established'],
    'drone-gnss':['records / reports','Baseline not established'],
    'high-north':['regional signals','Baseline not established'],
    'defence-posture':['posture reports','Baseline not assessed'],
    'escalation':['matching reports','Baseline not assessed'],
    'upstream-triggers':['external reports','Baseline not assessed']
  };
  const AIR=new Set(['air-activity','asw-maritime','isr-ew']);
  function describe(card){
    const id=card.collectorId,h=card.health||{},air=AIR.has(id),checked=h.checked===true,
      available=checked&&h.ok===true&&h.available===true,
      failed=h.ok===false||(checked&&h.available===false);
    const count=Number.isInteger(card.observationCount)&&card.observationCount>=0?card.observationCount:null;
    const [noun,baselineLabel]=LABELS[id]||['records','Baseline not assessed'];
    // Count retained evidence separately from current verified data. Mixed collectors
    // have only partial source diagnostics; never imply all sources are operational.
    const source=failed?'Degraded':!checked?'Not checked':available?(air?'Operational':'Partial sources'):'Not verified';
    const coverage=available?'Partial':failed?'Insufficient':'Unknown';
    let metric='No verified current count';
    if(available&&count!==null)metric=count+' '+noun;
    else if(!air&&count>0&&h.ok!==false)metric=count+' retained records';
    const baseline=available?baselineLabel:failed?'Insufficient coverage':'Baseline not established';
    return {metric,baseline,coverage,confidence:'Not assessed',source,threat:'Not assessed',
      tone:available&&count>0?'observed':'neutral',
      countIsCurrent:available&&count!==null,
      detail:air?'Count is limited to visible ADS-B aircraft matching this collector. Not total air activity or mission intent.':
        'Count is matching evidence in the collector window, not a count of verified real-world incidents. Source completeness is not established.'};
  }
  function render(container,cards,{onOpen,semantic=false}={}){
    if(!semantic)return renderLegacy(container,cards,{onOpen});
    if(!container)return;
    container.replaceChildren();
    const order=id=>{const n=ORDER.indexOf(id);return n<0?ORDER.length:n;};
    for(const card of [...cards].sort((a,b)=>order(a.collectorId)-order(b.collectorId)||a.title.localeCompare(b.title))){
      const model=describe(card),button=document.createElement('button');
      button.type='button';button.className='scan-card scan-semantic scan-semantic-'+model.tone;
      button.dataset.collector=card.collectorId;button.setAttribute('aria-label',card.title+' scan details');
      const span=(cls,value)=>{const el=text(document.createElement('span'),value);el.className=cls;return el;};
      const top=span('scan-card-top','');
      top.append(text(document.createElement('b'),card.title),span('scan-source'+(model.source==='Operational'?' scan-source-ok':''),model.source));
      const metric=span('scan-card-observed',model.metric);
      const baseline=span('scan-card-baseline',model.baseline);
      const meta=span('scan-card-meta','Coverage: '+model.coverage+' · Confidence: '+model.confidence);
      const bottom=span('scan-card-bottom','');
      const arrow=span('scan-card-chevron','›');arrow.setAttribute('aria-hidden','true');
      bottom.append(span('scan-card-threat','Threat: '+model.threat),arrow);
      button.append(top,metric,baseline,meta,bottom);button.onclick=()=>onOpen?.(card);container.append(button);
    }
  }
  return {render,describe};
});
