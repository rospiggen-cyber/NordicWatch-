// Display-only Baltic civil AIS totals. No raw reports or coordinates in this store.
(function(root){
  'use strict';
  const day=86400000,hour=3600000,slot=t=>Math.floor(t/hour);
  const number=n=>Number.isSafeInteger(n)&&n>=0;
  function clean(x,now){
    if(!x||!number(x.at)||x.at>now||x.at<(Math.floor(now/day)-90)*day||
      !number(x.total)||!x.total||x.total>10000000||
      ['test','demo','mock','synthetic','traceTest','fixture'].some(k=>x[k]))return null;
    if(x.total>300&&x.regionalVersion!==1)return {at:x.at,total:x.total,bins:null};
    if(!Array.isArray(x.bins)||x.bins.length!==7||!x.bins.every(number)||
      x.bins.reduce((sum,n)=>sum+n,0)!==x.total)return null;
    return {at:x.at,total:x.total,bins:[...x.bins],...(x.total>300?{regionalVersion:1}:{})};
  }
  function merge(saved,current,now){
    const map=new Map();
    for(const raw of [...(Array.isArray(saved)?saved.slice(-2184):[]),current]){
      const x=clean(raw,now);
      if(!x)continue;
      const key=slot(x.at);
      if(!map.has(key)||x.at>map.get(key).at)map.set(key,x);
    }
    return [...map.values()].sort((a,b)=>a.at-b.at);
  }
  function integrate(local,current,remote,now){
    const fallback={rows:local,hours:null};
    if(!current||remote?.scope!=='baltic-v1'||!number(remote.hours)||remote.hours>2184||
      !Array.isArray(remote.points)||remote.points.length>91||remote.points.length>remote.hours||
      ['test','demo','mock','synthetic','traceTest','fixture'].some(k=>remote[k]))return fallback;
    const central=new Map();
    for(const p of remote.points){
      if(!Array.isArray(p?.bins)||p.bins.length!==7||!p.bins.every(number))return fallback;
      const row=clean({...p,total:p.bins.reduce((a,b)=>a+b,0),regionalVersion:1},now);
      if(!row||row.at>current.at||slot(row.at)%24!==slot(current.at)%24||central.has(slot(row.at)))return fallback;
      central.set(slot(row.at),row);
    }
    const last=central.get(slot(current.at));
    if(last?.at!==current.at||last.total!==current.total||!current.bins?.every((n,i)=>n===last.bins[i]))return fallback;
    const byHour=new Map(local.map(p=>[slot(p.at),p]));
    for(const [key,row] of central)byHour.set(key,row);
    return {rows:[...byHour.values()].sort((a,b)=>a.at-b.at),hours:remote.hours};
  }
  const median=values=>{
    const sorted=[...values].sort((a,b)=>a-b),mid=Math.floor(values.length/2);
    return sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2;
  };
  function compare(saved,current,now,days,area=-1,weekday=false){
    if(![7,30,90].includes(days)||!Number.isInteger(area)||area< -1||area>6)return null;
    const x=clean(current,now),fresh=x&&now-x.at<=1200000;
    const ref=fresh?x.at:now;
    const pick=p=>area<0?p?.total:p?.bins?.[area]||null;
    const map=new Map(merge(saved,null,now).map(p=>[slot(p.at),p]));
    const history=[];
    for(let i=days;i>0;i--){
      if(weekday&&i%7)continue;
      const at=ref-day*i,p=map.get(slot(at)),n=pick(p);
      history.push({at:p?.at??at,n:n??null,reason:!p?'Missing':!n?!p.bins?'Capped':'No regional evidence':''});
    }
    const values=history.filter(h=>h.n!==null).map(h=>h.n);
    const required=weekday?Math.max(3,Math.ceil(history.length*.6)):{7:5,30:15,90:45}[days];
    const currentCount=fresh?pick(x):null;
    const result={history,required,used:values.length,ref,current:currentCount,reason:''};
    if(!fresh)return {...result,reason:'No fresh validated sample.'};
    if(!currentCount)return {...result,reason:!x.bins?'Regional comparison blocked · selection capped at 300.':'No current regional evidence.'};
    if(values.length<required)return {...result,reason:'Insufficient comparable dates.'};
    const base=median(values),mad=median(values.map(v=>Math.abs(v-base)));
    const threshold=Math.max(5,Math.ceil(.25*base),Math.ceil(3*mad)),delta=currentCount-base;
    return {...result,base,mad,threshold,delta,flag:Math.abs(delta)>=threshold};
  }
  if(typeof module==='object'&&module.exports){module.exports={merge,compare,integrate};return;}
  const get=id=>document.getElementById(id),dialog=get('baselineDialog');
  if(!dialog)return;
  document.body.append(dialog);
  const key='nw.staging.baseline.baltic.v1',store=root.NordicWatchStorage;
  let saved=[],current=null,temporary=false;
  const stamp=t=>new Date(t).toISOString().slice(0,16).replace('T',' ')+' UTC';
  function load(){
    try{return JSON.parse(store.getItem(key))||[];}catch{return [];}
  }
  let hours=null;
  function observe(entry,total,bins,remote){
    const now=Date.now();
    current=entry&&entry.n===Math.min(total,300)&&entry.capped===(total>300)?
      clean({at:entry.at,total,bins:bins||entry.bins,regionalVersion:bins?1:0},now):null;
    const raw=load();
    const local=merge(raw,current,now);
    if(JSON.stringify(local)!==JSON.stringify(raw))temporary=!store.setItem(key,JSON.stringify(local));
    const joined=integrate(local,current,remote,now);
    saved=joined.rows;hours=joined.hours;
    if(dialog.open)render();
  }
  function render(){
    const area=Number(get('baselineArea').value),days=Number(get('baselineDays').value);
    const same=get('baselineWeek').checked;
    const r=compare(saved,current,Date.now(),days,area,same);
    const text=(id,value)=>{get('baseline'+id).textContent=value;};
    text('Source',(area<0?'Eligible civil positions before the map cap':'Regional counts · before map limit')+
      ' · '+(r.current?'sample ':'reference ')+stamp(r.ref));
    text('Now',r.current??'—');text('Median',r.base??'—');text('Mad',r.mad??'—');
    text('Result',r.reason||(r.flag?'Selection change for review':'Below review threshold')+
      ' · difference '+(r.delta>0?'+':'')+r.delta+' · threshold ±'+r.threshold);
    text('Coverage',r.used+' / '+r.history.length+' prior dates comparable · minimum '+r.required+
      ' · '+(same?'same weekday · ':'')+new Date(r.ref).toISOString().slice(11,13)+':00–59 UTC');
    text('Local',hours===null?(temporary?'Session only':'Local fallback · central sample unavailable'):
      'Central history · '+hours+' hourly samples · Local history fills missing hours.');
    const evidence={scores:[{scope:'AIS baseline',feed:'ais',at:r.current?r.ref:null,usable:!r.reason,
      coverage:get('baselineCoverage').textContent,partial:r.used<r.history.length,reason:r.reason}],at:Date.now(),topic:'Historical baseline · '+get('baselineArea').selectedOptions[0].textContent,
      headline:get('baselineResult').textContent,detail:get('baselineCoverage').textContent,
      kind:r.reason?'Unknown':'Assessed',source:'Fintraffic / Digitraffic · CC BY 4.0 · civil AIS',
      quality:days+' days · '+(area<0?'eligible positions before map limit':'regional counts before map limit')+(hours===null?' · local history.':' · central with local fallback.'),
      uncertainty:r.reason?'Unknown · '+r.reason:'Changes in reception can affect the median.',
      gaps:(r.history.length-r.used)+' of '+r.history.length+' prior dates without comparable evidence.',
      lines:[get('baselineSource').textContent+' · count '+(r.current??'unknown'),
        'Median '+(r.base??'unknown')+' · median absolute deviation '+(r.mad??'unknown')+'.',
        'Threshold · largest of 5, 25% of median or 3 median absolute deviations, rounded up.',
        ...r.history.slice().reverse().map(h=>(h.n?stamp(h.at):stamp(h.at).slice(0,10))+' · '+(h.reason||h.n))]};
    get('baselineProof').onclick=()=>root.NWEvidence(evidence);
    const graph=get('baselineGraph'),list=get('baselineList');
    graph.replaceChildren();list.replaceChildren();
    const max=Math.max(1,...r.history.map(h=>h.n??0));
    for(const h of r.history){
      const label=(h.n?stamp(h.at):stamp(h.at).slice(0,10))+' · '+(h.reason||h.n);
      const bar=document.createElement('i');bar.title=label;
      bar.style.height=h.n?Math.max(3,100*h.n/max)+'%':'5px';
      bar.dataset.state=h.n?'observed':h.reason==='Capped'?'cap':'missing';
      graph.append(bar);
      const row=document.createElement('li');row.textContent=label;list.prepend(row);
    }
    text('Range',stamp(r.history[0].at).slice(0,10)+' — '+stamp(r.history.at(-1).at).slice(0,10));
  }
  get('baselineOpen').onclick=()=>{render();dialog.showModal();dialog.scrollTop=0;};
  get('baselineClose').onclick=()=>dialog.close();
  dialog.addEventListener('keydown',e=>{if(e.key==='Escape')e.stopPropagation();});
  for(const id of ['baselineArea','baselineWeek','baselineDays'])get(id).onchange=()=>{
    if(get('baselineWeek').checked&&get('baselineDays').value==='7'){
      if(id==='baselineDays')get('baselineWeek').checked=false;
      else get('baselineDays').value='30';
    }
    render();
  };
  setInterval(()=>{if(dialog.open&&!document.hidden)render();},30000);
  root.NWBaseline={observe,hours:()=>hours,regional(now,days,area){
    if(!root.NWLicense?.permits("ais","cache"))return null;
    return compare(saved,current,now,days,area);
  },selection(days=0){
    if(!current||!root.NWLicense?.permits('ais','cache'))return null;
    return days?saved.find(p=>slot(p.at)===slot(current.at)-days*24):current;
  },regions(names){
    names.forEach((name,i)=>get('baselineArea').add(new Option(name,String(i))));
  }};
})(globalThis);
