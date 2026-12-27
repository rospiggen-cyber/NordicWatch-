import {feedbackSummary,feedbackList as listFeedback,retention} from './evaluation.mjs';
import {DAY,primary,environment,accountMetrics,productMetrics} from './analytics.mjs';
const dateStr=t=>new Date(t).toISOString().slice(0,10);
const rows=async(db,sql,args=[]) => (await db.prepare(sql).bind(...args).all()).results;
const first=(db,sql,args=[])=>db.prepare(sql).bind(...args).first();
const states=['all','active','expired','suspended','revoked'],types=['external','test','owner','all'];
const parseDate=s=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(s||''))throw Error('invalid_filter');const d=Date.parse(s+'T00:00:00Z');if(!Number.isFinite(d)||dateStr(d)!==s)throw Error('invalid_filter');return d};
export function filters(params,now){
  if([...params.keys()].some(k=>!['from','to','cohortFrom','cohortTo','state','type','q','sort','page'].includes(k))||new Set(params.keys()).size!==[...params.keys()].length)throw Error('invalid_filter');
  const end=Math.floor(now/DAY)*DAY+DAY;
  const from=params.has('from')?parseDate(params.get('from')):end-14*DAY,to=params.has('to')?parseDate(params.get('to')):end;
  const cohortFrom=params.has('cohortFrom')?parseDate(params.get('cohortFrom')):0,cohortTo=params.has('cohortTo')?parseDate(params.get('cohortTo')):end;
  const state=params.get('state')||'all',type=params.get('type')||'external',q=params.get('q')||'',sort=params.get('sort')||'newest',page=Number(params.get('page')||1);
  if(to<=from||to-from>90*DAY||to>end||cohortTo<=cohortFrom||!states.includes(state)||!types.includes(type)||q.length>150||!['newest','oldest','email','expiry'].includes(sort)||!Number.isInteger(page)||page<1||page>10000)throw Error('invalid_filter');
  return {from,to,cohortFrom,cohortTo,state,type,q,sort,page};
}
const statusSQL=`CASE WHEN a.status='REVOKED' OR e.status='REVOKED' THEN 'revoked' WHEN a.status='SUSPENDED' OR e.status='SUSPENDED' THEN 'suspended' WHEN a.role='OWNER_ADMIN' THEN 'owner' WHEN e.start_at<=? AND e.end_at>? THEN 'active' ELSE 'expired' END`;
function scope(f,now){
  const conditions=['verified_at>=?','verified_at<?'],args=[now,now,f.cohortFrom,f.cohortTo];
  if(f.type==='owner')conditions.push("role='OWNER_ADMIN'");
  else if(f.type!=='all'){conditions.push("role='BETA_USER'","account_type=?");args.push(f.type.toUpperCase())}
  if(f.state!=='all'){conditions.push('trial_state=?');args.push(f.state)}
  return {cte:`WITH base AS (SELECT a.id,a.email,a.role,a.account_type,a.verified_at,a.created_at,e.start_at,e.end_at,e.version,${statusSQL} AS trial_state FROM accounts a LEFT JOIN entitlements e ON e.account_id=a.id), scoped AS (SELECT * FROM base WHERE ${conditions.join(' AND ')})`,args};
}
export async function overview(env,f,now){
  const db=primary(env),{cte,args}=scope(f,now),envName=environment(env),period=[f.from,f.to];
  const a=await first(db,cte+` SELECT count(*) AS verified, count(CASE WHEN verified_at>=? AND verified_at<? AND role='BETA_USER' THEN 1 END) AS registrations,count(CASE WHEN trial_state='active' THEN 1 END) AS active,count(CASE WHEN trial_state='expired' THEN 1 END) AS expired,count(CASE WHEN trial_state='suspended' THEN 1 END) AS suspended,count(CASE WHEN trial_state='revoked' THEN 1 END) AS revoked FROM scoped`,[...args,...period]);
  const health=envName?await rows(db,'SELECT * FROM analytics_health WHERE environment=?',[envName]):[];
  const status=(stream,enabled)=>{const h=health.find(x=>x.stream===stream);return {state:!enabled?'disabled':!h?.last_success?'unverified':h.last_failure>=h.last_success?'partial':'observed',lastSuccess:h?.last_success??null,lastFailure:h?.last_failure??null}};
  const login=accountMetrics(env)?await first(db,cte+' SELECT count(*) AS logins,count(DISTINCT l.account_id) AS uniqueLogins FROM scoped s JOIN account_login_events l ON s.id=l.account_id WHERE l.environment=? AND l.occurred_at>=? AND l.occurred_at<?',[...args,envName,...period]):null;
  const product=productMetrics(env)?await first(db,cte+`, v AS (SELECT v.* FROM scoped s JOIN analytics_preferences p ON p.account_id=s.id JOIN analytics_events v ON v.subject_id=p.subject_id WHERE p.enabled=1 AND p.policy_version=? AND v.environment=? AND v.occurred_at>=? AND v.occurred_at<?) SELECT count(DISTINCT subject_id) AS users,count(DISTINCT session_id) AS sessions,count(*) AS views,count(DISTINCT CASE WHEN occurred_at>=? THEN subject_id END) AS dau,count(DISTINCT CASE WHEN occurred_at>=? THEN subject_id END) AS wau,(SELECT count(*) FROM (SELECT subject_id FROM v GROUP BY subject_id HAVING count(DISTINCT CAST(occurred_at/86400000 AS INTEGER))>=2)) AS returning_users FROM v`,[...args,env.BETA_ANALYTICS_POLICY_VERSION,envName,...period,f.to-DAY,f.to-7*DAY]):null;
  const coverage=productMetrics(env)?await first(db,cte+" SELECT count(CASE WHEN s.role='BETA_USER' THEN 1 END) AS eligible,count(CASE WHEN p.enabled=1 AND p.policy_version=? THEN 1 END) AS optedIn FROM scoped s LEFT JOIN analytics_preferences p ON p.account_id=s.id",[...args,env.BETA_ANALYTICS_POLICY_VERSION]):null;
  const features=productMetrics(env)?await rows(db,cte+` SELECT v.feature_key AS feature,count(*) AS views,count(DISTINCT v.subject_id) AS users FROM scoped s JOIN analytics_preferences p ON p.account_id=s.id JOIN analytics_events v ON v.subject_id=p.subject_id WHERE p.enabled=1 AND p.policy_version=? AND v.environment=? AND v.occurred_at>=? AND v.occurred_at<? GROUP BY v.feature_key ORDER BY views DESC,feature`,[...args,env.BETA_ANALYTICS_POLICY_VERSION,envName,...period]):[];
  const registrations=await rows(db,cte+" SELECT CAST(verified_at/86400000 AS INTEGER)*86400000 AS day,count(*) AS registrations FROM scoped WHERE role='BETA_USER' AND verified_at>=? AND verified_at<? GROUP BY day ORDER BY day",[...args,...period]);
  const healthStatus={login:status('LOGIN',accountMetrics(env)),product:status('PRODUCT',productMetrics(env))};
  const feedback=await feedbackSummary(env,f,scope,now);
  const cohorts=await retention(env,f,scope,now,healthStatus.product);
  return {environment:envName,generatedAt:now,filters:f,accounts:a,login,product,coverage,features,registrations,health:healthStatus,feedback,retention:cohorts};
}
export async function feedbackList(env,f,now){return listFeedback(env,f,scope,now)}
export async function users(env,f,now,limit=25,offset=(f.page-1)*25){
  const db=primary(env),{cte,args}=scope(f,now),orders={newest:'created_at DESC,id',oldest:'created_at ASC,id',email:'email ASC,id',expiry:'end_at ASC,id'};
  const where=' WHERE instr(lower(email),lower(?))>0 OR ?=\'\'';
  const total=await first(db,cte+' SELECT count(*) AS total FROM scoped'+where,[...args,f.q,f.q]);
  const list=await rows(db,cte+` SELECT s.*,${accountMetrics(env)?"(SELECT max(occurred_at) FROM account_login_events l WHERE l.account_id=s.id AND l.environment=?)":"NULL"} AS last_login FROM scoped s`+where+` ORDER BY ${orders[f.sort]} LIMIT ? OFFSET ?`,[...args,...(accountMetrics(env)?[environment(env)]:[]),f.q,f.q,limit,offset]);
  return {total:total.total,users:list,page:f.page};
}
export async function audit(env,f){return rows(primary(env),'SELECT id,actor_id,target_id,action,previous_value,new_value,reason,occurred_at FROM admin_audit WHERE occurred_at>=? AND occurred_at<? ORDER BY occurred_at DESC,id DESC LIMIT 100',[f.from,f.to])}
export async function classify(env,actor,data,now){
  const db=primary(env);
  // D1 batch is atomic; only changed rows generate an audit entry.
  const statements=[db.prepare("INSERT INTO admin_audit(actor_id,target_id,action,previous_value,new_value,reason,occurred_at) SELECT ?,id,'ACCOUNT_CLASSIFICATION',account_type,?,?,? FROM accounts WHERE id=? AND role='BETA_USER' AND account_type=? AND account_type<>?").bind(actor,data.type,data.reason,now,data.accountId,data.previous,data.type),db.prepare("UPDATE accounts SET account_type=? WHERE id=? AND role='BETA_USER' AND account_type=? AND account_type<>?").bind(data.type,data.accountId,data.previous,data.type)];
  const result=await db.batch(statements);return result[1].meta.changes===1;
}
const csvCell=v=>{let s=String(v??'');if(/^[\s\u0000-\u001f]*[=+@-]|^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};
const csv=lines=>lines.map(line=>line.map(csvCell).join(',')).join('\r\n')+'\r\n';
export async function exportCSV(env,actor,f,kind,now){
  let lines=[['NordicWatch beta export',kind],['environment',environment(env)||'unconfigured'],['generated_at',new Date(now).toISOString()],['period_from_utc',dateStr(f.from)],['period_to_exclusive_utc',dateStr(f.to)],['cohort_from',dateStr(f.cohortFrom)],['cohort_to_exclusive',dateStr(f.cohortTo)],['account_type',f.type],['trial_state_now',f.state]];
  if(kind==='accounts'){
    const result=await users(env,f,now,1000,0);if(result.total>1000)return null;
    const fields=['id','email','role','account_type','verified_at','created_at','last_login','start_at','end_at','trial_state'];
    lines.push(['timestamps','UTC ISO 8601; empty means not measured'],fields,...result.users.map(u=>fields.map(k=>k.endsWith('_at')||['last_login','start_at','end_at'].includes(k)?u[k]==null?'':new Date(u[k]).toISOString():u[k])));
  }else if(kind==='themes'){
    const r=await feedbackSummary(env,f,scope,now);if(!r)return null;
    // Minimized aggregate only. No raw text, contact details, account/feedback identifiers.
    lines.push(['category','count'],...r.categories.map(x=>[x.category,x.total]),['feature_context','count'],...r.features.map(x=>[x.feature,x.total]),['survey_wave','responses','dismissed','mean_usefulness','yes','maybe','no'],...r.surveys.map(x=>[x.wave,x.responses,x.dismissed,x.mean_usefulness,x.yes,x.maybe,x.no]));
  }else{
    const r=await overview(env,f,now);lines.push(['metric','observed_value','definition'],['registrations',r.accounts.registrations,'verified beta accounts in period'],['verified',r.accounts.verified,'all verified accounts in selected cohort'],['active_trials',r.accounts.active,'valid entitlement at report time'],['expired_trials',r.accounts.expired,'expired at report time'],['login_health',r.health.login.state,'observed coverage only'],['successful_logins',r.login?.logins,'new successful authentications'],['unique_logins',r.login?.uniqueLogins,'distinct accounts'],['product_health',r.health.product.state,'optional measurement only'],['measured_users',r.product?.users,'distinct opted-in subjects with qualified views'],['sessions',r.product?.sessions,'30 minute inactivity window'],['views',r.product?.views,'deduplicated qualified feature views'],['dau',r.product?.dau,'last selected UTC day'],['wau',r.product?.wau,'last seven selected UTC days'],['returning',r.product?.returning_users,'two or more separate UTC days'],['opted_in',r.coverage?.optedIn,'current opt-in'],['eligible',r.coverage?.eligible,'beta accounts in scope'],['feature','views','unique measured users'],...r.features.map(x=>[x.feature,x.views,x.users]),['feedback_submissions',r.feedback?.total],['feedback_contributors',r.feedback?.contributors],['retention_state',r.retention.state],['retention_day','mature','measured','returned','observed_rate'],...r.retention.windows.map(x=>[x.day,x.mature,x.measured,x.returned,x.rate]));
  }
  await primary(env).prepare("INSERT INTO admin_audit(actor_id,target_id,action,previous_value,new_value,reason,occurred_at) VALUES(?,NULL,?,'{}',?,'Owner requested CSV export',?)").bind(actor,kind==='accounts'?'EXPORT_ACCOUNTS':kind==='themes'?'EXPORT_FEEDBACK_THEMES':'EXPORT_KPI',JSON.stringify({from:f.from,to:f.to,type:f.type,state:f.state}),now).run();
  return csv(lines);
}
