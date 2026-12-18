// A frozen briefing built from existing aggregate projections. No network or storage.
(function(root){
  'use strict';
  const stamp=t=>new Date(t).toISOString().slice(0,19).replace('T',' ')+' UTC';
  const signed=n=>n>0?'+'+n:String(n);
  const title='NordicWatch v5.1 · STAGING · Intelligence Briefing';
  const credit='© Fintraffic / Digitraffic · https://www.digitraffic.fi/en/marine-traffic/ · CC BY 4.0 https://creativecommons.org/licenses/by/4.0/ · filtered, rounded and aggregated civil AIS.';
  const limits='Partial reception. No independent confirmation. Missing data or zero matches cannot establish inactivity. Selection changes do not establish intent or threats.';
  const clean=x=>x&&!x.test&&!x.demo&&!x.fixture&&!x.traceTest&&!x.mock&&!x.synthetic;
  const fresh=(x,now,ttl)=>clean(x)&&Number.isSafeInteger(x.at)&&x.at>0&&x.at<=now&&now-x.at<=ttl;
  const number=n=>Number.isSafeInteger(n)&&n>=0&&n<=10000000;
  const confidence=typeof module==='object'?require('./staging-command.js').confidence:root.NWConfidence;
  function build(now,sea,air,areas=[]){
    const ais=fresh(sea,now,1200000)&&number(sea.total)&&sea.total>0&&sea.selected===Math.min(sea.total,300)?sea:null;
    const plane=fresh(air,now,600000)&&number(air.count)?air:null;
    const regions=ais?.regions||[];
    const complete=regions.length===7&&regions.every(r=>clean(r)&&number(r.current))&&
      regions.reduce((s,r)=>s+r.current,0)===ais.total;
    function finding(r,local,index){
      const point=local?r.point:null;
      const n=local?(ais&&clean(point)&&point.at===ais.at&&number(point.n)&&point.n<=ais.selected?point.n:null):r.current;
      const prior=r.history||[],required=local?1:3;
      let next=ais?.at;
      const valid=prior.length>=required&&prior.length<=(local?1:6)&&[...prior].reverse().every(p=>{
        const gap=next-p?.at;next=p?.at;
        return clean(p)&&!p.capped&&number(p.n)&&p.n>0&&Number.isSafeInteger(p.at)&&gap>=300000&&gap<=900000;
      });
      const usable=n>0&&valid&&!r.reason&&Number.isFinite(r.delta)&&
        (local?!point.capped&&ais.total<=300&&r.delta===n-prior[0].n:
          Number.isFinite(r.base)&&r.delta===n-r.base&&number(r.threshold)&&r.threshold>=5);
      const flag=usable&&!local&&Math.abs(r.delta)>=r.threshold;
      const score=confidence(now,{feed:'ais',at:ais?.at,usable});
      const detail=usable?(local?'Previous '+prior[0].n:'Median '+r.base+' · threshold ±'+r.threshold)+' · change '+signed(r.delta):
        n==null?'No validated current count.':n===0?'Activity unknown.':r.reason||'No comparable reference.';
      const evidence=n==null?[]:['Current · '+stamp(ais.at)+' · '+n];
      if(usable)for(const p of prior)evidence.push('Prior · '+stamp(p.at)+' · '+p.n);
      return {name:local?'Area '+(index+1):r.name,localName:local?r.name:null,flag,usable,
        kind:usable?'Assessed':n!=null?'Observed':'Unknown',
        text:(n!=null?n+' matches · ':'')+detail,
        status:flag?'For review':usable?(local?'Comparable':'Below threshold'):'Comparison unavailable',
        evidence:[...evidence,'Comparison confidence · '+score.level+(usable?' · '+score.why:'')]};
    }
    const rows=complete?regions.map(r=>finding(r,false,0)):[];
    rows.sort((a,b)=>Number(b.flag)-Number(a.flag)||Number(b.usable)-Number(a.usable));
    const watches=areas.filter(clean).slice(0,8).map((a,i)=>finding(a,true,i));
    const comparable=rows.filter(r=>r.usable).length;
    const flags=rows.filter(r=>r.flag);
    const headline=!comparable?'Regional assessment unavailable':flags.length?
      'Review selection changes in '+flags.map(r=>r.name).join(', '):'Below threshold in '+comparable+' comparable regions';
    const summary=comparable+' of 7 regions comparable · '+(7-comparable)+' without sufficient evidence.';
    const seaLine=ais?'Observed · '+ais.total+' eligible civil AIS positions · '+ais.selected+' in map sample · '+stamp(ais.at):
      'Unknown · no current validated civil AIS sample.';
    const airLine=plane?'Observed · '+plane.count+' aircraft in delayed Nordic selection · '+stamp(plane.at):
      'Unknown · no current validated air sample.';
    return {at:now,headline,summary,seaLine,airLine,rows,watches};
  }
  const method='Regional change compares the eligible count before map selection with the median of 3–6 preceding positive counts, 5–15 minutes apart. Review threshold is the largest of 5, 25% of the median or 3 median absolute deviations, rounded up.';
  const watchMethod='Circles use the map sample and can overlap. Change requires two positive uncapped counts 5–15 minutes apart.';
  function sections(r,include){
    const out=[['Situation',[r.headline,r.summary,r.seaLine,limits]],['Regional changes',[method,...r.rows]]];
    if(include&&r.watches.length)out.push(['Watch areas',[watchMethod,...r.watches]]);
    out.push(['Source & limits',[credit,'Test layers excluded. No traffic or threat assessment.']]);
    return out;
  }
  function plain(r,include=false){
    const lines=[title,'Snapshot · '+stamp(r.at)];
    for(const [heading,items] of sections(r,include)){
      lines.push('',heading.toUpperCase());
      for(const row of items){
        if(typeof row==='string')lines.push(row);
        else lines.push('',row.name+' · '+row.kind+' · '+row.status,row.text,...row.evidence);
      }
    }
    return lines.join('\n');
  }
  if(typeof module==='object'&&module.exports){module.exports={build,plain};return;}
  const get=id=>document.getElementById('ib'+id),desk=get('Desk');
  if(!desk)return;
  const el=(tag,text='')=>{const n=document.createElement(tag);n.textContent=text;return n;};
  const paper=el('section');paper.id='ibPaper';document.body.append(desk,paper);
  let snapshot;
  function printable(){
    paper.replaceChildren(el('h1',title),el('p','Snapshot · '+stamp(snapshot.at)));
    for(const [heading,items] of sections(snapshot,get('Include').checked)){
      paper.append(el('h2',heading));
      for(const item of items){
        if(typeof item==='string'){paper.append(el('p',item));continue;}
        const block=el('article');
        block.append(el('strong',item.name+' · '+item.kind+' · '+item.status),el('p',item.text),
          el('small',item.evidence.slice(0,-1).join(' / ')),el('small',item.evidence.at(-1)));
        paper.append(block);
      }
    }
  }
  function refresh(){
    const now=Date.now(),sea=root.NWAIS?.briefing(now);
    const air=root.NWLicense?.permits('adsb','cache')&&root.NWHealth?.snapshot()?.d?.tone==='ok'?root.NWAirSummary:null;
    const r=snapshot=build(now,sea,air,root.NWWatch?.briefing(now,sea?.at));
    get('Time').textContent='v5.1 STAGING · Snapshot · '+stamp(now)+' · Test layers excluded';
    get('Headline').textContent=r.headline;get('Summary').textContent=r.summary+(r.watches.length?' Watch areas with a comparison · '+r.watches.filter(w=>w.usable).length+' of '+r.watches.length+'.':'');
    get('Include').disabled=!r.watches.length;
    if(!r.watches.length)get('Include').checked=false;
    const body=get('Content');
    body.replaceChildren(el('h3','Observations & gaps'),el('p',r.seaLine),el('p','ADSB.lol · '+r.airLine),el('small',limits));
    function group(name,description,entries){
      body.append(el('h3',name),el('small',description));
      for(const item of entries){
        const row=el('article'),head=el('div'),proof=el('details');
        row.dataset.warn=item.flag||!item.usable;
        head.append(el('strong',item.name+(item.localName?' · '+item.localName:'')),el('b',item.kind+' · '+item.status));
        proof.append(el('summary','Evidence & confidence'),...item.evidence.map(line=>el('p',line)));
        row.append(head,el('p',item.text),proof);body.append(row);
      }
    }
    group('Regional changes',r.rows.length?method:'Regional counts unavailable.',r.rows);
    group('Personal watch areas',r.watches.length?watchMethod:'No areas available in this browser.',r.watches);
    get('Credit').textContent=credit;
    printable();
  }
  get('Open').onclick=()=>{get('Include').checked=false;refresh();desk.showModal();desk.scrollTop=0;};
  get('Refresh').onclick=refresh;
  get('Include').onchange=printable;
  get('Print').onclick=()=>window.print();
  get('Text').onclick=()=>{
    const blob=new Blob([plain(snapshot,get('Include').checked)],{type:'text/plain;charset=utf-8'});
    const url=URL.createObjectURL(blob),a=el('a');
    a.href=url;a.download='NordicWatch-staging-'+new Date(snapshot.at).toISOString().replaceAll(':','-')+'.txt';
    a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  };
  get('Close').onclick=()=>desk.close();
  desk.addEventListener('keydown',e=>{if(e.key==='Escape')e.stopPropagation();});
  desk.onclose=()=>{snapshot=null;paper.replaceChildren();get('Content').replaceChildren();};
})(globalThis);
