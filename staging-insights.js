// Local, read-only comparisons of report selections. Never infer activity from omissions.
(function(root){
  'use strict';
  const DAY=86400000;
  const minimum={1:1,7:5,30:15};
  const day=r=>Math.floor(r.at/DAY);
  function median(values){
    const sorted=[...values].sort((a,b)=>a-b),mid=Math.floor(values.length/2);
    return (sorted[mid]+sorted[sorted.length-1-mid])/2;
  }
  function groups(report){
    const map=new Map();
    const capped=report.gaps.some(g=>g.startsWith('Selection capped'));
    for(const row of report.rows){
      if(row.flag||row.mode==='Unknown'||!row.source||!row.basis||!row.timestamp)continue;
      const key=JSON.stringify([row.mode,row.source,row.scope]);
      if(!map.has(key))map.set(key,{row,ids:new Set(),blocked:capped?'Selection capped':''});
      const g=map.get(key);
      g.ids.add(row.key);
      if(/degraded coverage|precision unverified/i.test(row.gaps))g.blocked='Coverage or time uncertain';
      if(row.scope==='Relevance only'&&report.gaps.some(x=>x.startsWith('News ·')))g.blocked='Incomplete news coverage';
    }
    return map;
  }
  function compare(reports,current,days){
    if(!current||![1,7,30].includes(days))return [];
    const dates=new Map();
    for(const r of reports){
      const offset=day(current)-day(r);
      if(r.kind!==current.kind||offset<1||offset>days)continue;
      if(!dates.has(offset)||dates.get(offset).report.at<r.at)dates.set(offset,{report:r,groups:groups(r)});
    }
    const results=[];
    for(const [key,g] of groups(current)){
      const history=Array.from({length:days},(_,i)=>{
        const entry=dates.get(days-i),past=entry?.groups.get(key);
        return {at:(day(current)-days+i)*DAY,report:entry?.report,
          reason:!entry?'No brief':!past?'No comparable records':past.blocked,
          count:past&&!past.blocked?past.ids.size:null};
      });
      const values=history.map(h=>h.count).filter(n=>n!==null);
      const item={row:g.row,count:g.ids.size,history,used:values.length,required:minimum[days],
        reason:g.blocked||(values.length<minimum[days]?'Insufficient data':''),flag:false};
      if(!item.reason){
        item.base=median(values);
        item.delta=item.count-item.base;
        if(days!==1){
          item.mad=median(values.map(v=>Math.abs(v-item.base)));
          item.threshold=Math.max(2,3*1.4826*item.mad);
          item.flag=Math.abs(item.delta)>=item.threshold;
        }
      }
      results.push(item);
    }
    return results.sort((a,b)=>Number(b.flag)-Number(a.flag));
  }
  if(typeof module==='object'&&module.exports)module.exports={compare};
  else root.NWInsights={compare};
})(globalThis);
