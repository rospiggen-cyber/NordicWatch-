import {DAY,primary,environment,productMetrics} from './analytics.mjs';
import {feedbackEnabled} from './feedback.mjs';
const first=(db,q,args)=>db.prepare(q).bind(...args).first();
const rows=async(db,q,args)=>(await db.prepare(q).bind(...args).all()).results;
// Shared scope from owner filters; period applies to submissions, cohort applies to users.
export async function feedbackSummary(env,f,scope,now){
  if(!feedbackEnabled(env))return null;
  const db=primary(env),{cte,args}=scope(f,now),range=[environment(env),f.from,f.to];
  const base=cte+' SELECT ';
  const where=' FROM beta_feedback b JOIN scoped s ON s.id=b.account_id WHERE b.environment=? AND b.created_at>=? AND b.created_at<?';
  const counts=await first(db,base+"count(*) AS total,count(CASE WHEN b.status='NEW' THEN 1 END) AS new_count,count(DISTINCT b.account_id) AS contributors"+where,[...args,...range]);
  const categories=await rows(db,base+'b.category,count(*) AS total'+where+' GROUP BY b.category ORDER BY b.category',[...args,...range]);
  const features=await rows(db,base+'b.feature,count(*) AS total'+where+' AND b.feature IS NOT NULL GROUP BY b.feature ORDER BY b.feature',[...args,...range]);
  const statuses=await rows(db,base+'b.status,count(*) AS total'+where+' GROUP BY b.status ORDER BY b.status',[...args,...range]);
  const surveys=await rows(db,base+"v.wave,count(CASE WHEN v.disposition='SUBMITTED' THEN 1 END) AS responses,count(CASE WHEN v.disposition='DISMISSED' THEN 1 END) AS dismissed,avg(v.usefulness) AS mean_usefulness,count(CASE WHEN v.continuation='YES' THEN 1 END) AS yes,count(CASE WHEN v.continuation='MAYBE' THEN 1 END) AS maybe,count(CASE WHEN v.continuation='NO' THEN 1 END) AS no FROM beta_surveys v JOIN scoped s ON s.id=v.account_id WHERE v.environment=? AND v.occurred_at>=? AND v.occurred_at<? GROUP BY v.wave ORDER BY v.wave",[...args,...range]);
  return {...counts,categories,features,statuses,surveys};
}
export async function feedbackList(env,f,scope,now){
  const db=primary(env),{cte,args}=scope(f,now);
  const a=[...args,environment(env),f.from,f.to,f.category,f.category,f.triage,f.triage,f.q,f.q];
  const where=" FROM beta_feedback b JOIN scoped s ON s.id=b.account_id WHERE b.environment=? AND b.created_at>=? AND b.created_at<? AND (?='all' OR b.category=?) AND (?='all' OR b.status=?) AND (?='' OR instr(lower(b.message),lower(?))>0)";
  const total=await first(db,cte+' SELECT count(*) AS total'+where,a);
  const feedback=await rows(db,cte+' SELECT b.id,b.category,b.message,b.feature,b.status,b.created_at,b.updated_at,b.version,s.email'+where+' ORDER BY b.created_at DESC,b.id LIMIT 25 OFFSET ?',[...a,(f.page-1)*25]);
  const surveyWhere=" FROM beta_surveys v JOIN scoped s ON s.id=v.account_id WHERE v.environment=? AND v.occurred_at>=? AND v.occurred_at<? AND v.disposition='SUBMITTED' AND (?='' OR instr(lower(coalesce(v.comments,'')),lower(?))>0)";
  const surveyArgs=[...args,environment(env),f.from,f.to,f.q,f.q];
  const surveyTotal=await first(db,cte+' SELECT count(*) AS total'+surveyWhere,surveyArgs);
  const surveys=await rows(db,cte+' SELECT v.wave,v.usefulness,v.continuation,v.feature,v.comments,v.occurred_at'+surveyWhere+' ORDER BY v.occurred_at DESC,v.account_id LIMIT 25 OFFSET ?',[...surveyArgs,(f.page-1)*25]);
  return {total:total.total,surveyTotal:surveyTotal.total,page:f.page,feedback,surveys};
}
// Window-relative retention, excluding immature, changed-entitlement and
// unmeasured accounts. Never infer absence of activity before collection.
export async function retention(env,f,scope,now,health){
  const raw=env.BETA_RETENTION_MEASUREMENT_START||'',start=Date.parse(raw);
  if(!productMetrics(env)||!Number.isFinite(start)||new Date(start).toISOString()!==raw||start>now||health.state!=='observed'||(health.lastFailure!=null&&health.lastFailure>=start))return {state:'unavailable',windows:[]};
  const db=primary(env),{cte,args}=scope(f,now),asOf=Math.min(now,f.to),out=[];
  for(const d of [1,7,13]){
    const lo=d*DAY,hi=(d+1)*DAY;
    const base=cte+', mature AS (SELECT s.id,s.start_at FROM scoped s JOIN accounts a ON a.id=s.id WHERE s.role=\'BETA_USER\' AND a.status=\'ACTIVE\' AND s.version=0 AND s.start_at>=? AND s.start_at<? AND s.start_at+?<=? AND s.end_at>=s.start_at+?), measurable AS (SELECT m.*,p.subject_id FROM mature m JOIN analytics_preferences p ON p.account_id=m.id WHERE p.enabled=1 AND p.policy_version=? AND p.enabled_since<=m.start_at+? AND m.start_at+?>=?)';
    const result=await first(db,base+' SELECT (SELECT count(*) FROM mature) AS mature,count(*) AS measured,count(CASE WHEN EXISTS(SELECT 1 FROM analytics_events v WHERE v.subject_id=measurable.subject_id AND v.environment=? AND v.occurred_at>=measurable.start_at+? AND v.occurred_at<measurable.start_at+?) THEN 1 END) AS returned FROM measurable',[...args,f.from,f.to,hi,asOf,hi,env.BETA_ANALYTICS_POLICY_VERSION,lo,lo,start,environment(env),lo,hi]);
    out.push({day:d,...result,rate:result.measured?result.returned/result.measured:null});
  }
  return {state:'observed_subset',measurementStart:start,windows:out};
}
