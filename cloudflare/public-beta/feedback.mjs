import {DAY,FEATURES,uuid,environment,primary} from './analytics.mjs';
export const categories=['BUG','FEATURE','DATA_QUALITY','GENERAL'];
export const triageStates=['NEW','REVIEWED','PLANNED','RESOLVED','CLOSED'];
export const feedbackEnabled=env=>env.BETA_FEEDBACK_ENABLED==='1'&&!!environment(env)&&/^[1-9][0-9]{0,3}$/.test(env.BETA_FEEDBACK_MAX_LENGTH||'')&&Number(env.BETA_FEEDBACK_MAX_LENGTH)<=2000;
export const feedbackAllowed=(account,decision)=>account?.role==='BETA_USER'&&account.status==='ACTIVE'&&['active','trial_inactive'].includes(decision.code)&&account.entitlement_status==='ACTIVE';
export const surveyWave=(account,now)=>!Number.isSafeInteger(account?.start_at)?null:now>=account.start_at+13*DAY&&now<account.start_at+21*DAY?'D14':now>=account.start_at+7*DAY&&now<account.start_at+13*DAY?'D7':null;
export async function offer(env,account,now){
  if(!feedbackEnabled(env))return null;
  const wave=surveyWave(account,now);if(!wave)return null;
  const existing=await primary(env).prepare('SELECT disposition FROM beta_surveys WHERE account_id=? AND wave=? AND environment=?').bind(account.id,wave,environment(env)).first();
  return existing?null:wave;
}
const validText=(s,max,required=false)=>typeof s==='string'&&s.length<=max&&(!required||s.trim().length>0)&&!/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(s);
const allowedFeature=s=>s===''||FEATURES.includes(s);
const exact=(d,keys)=>Object.keys(d).length===keys.length&&keys.every(k=>Object.hasOwn(d,k));
export async function submitFeedback(env,account,d,now){
  if(!exact(d,['requestId','category','message','feature'])||!uuid(d.requestId)||!categories.includes(d.category)||!validText(d.message,Number(env.BETA_FEEDBACK_MAX_LENGTH),true)||!allowedFeature(d.feature))return 'invalid';
  const db=primary(env),eid=environment(env);
  // One statement enforces account ownership and a rolling ten submissions per day.
  const result=await db.prepare(`INSERT OR IGNORE INTO beta_feedback(id,account_id,request_id,environment,category,message,feature,created_at,updated_at)
    SELECT ?,?,?,?,?,?,?,?,? FROM accounts a JOIN entitlements e ON e.account_id=a.id
    WHERE a.id=? AND a.role='BETA_USER' AND a.status='ACTIVE' AND e.status='ACTIVE'
    AND (SELECT count(*) FROM beta_feedback WHERE account_id=a.id AND created_at>=?)<10`).bind(crypto.randomUUID(),account.id,d.requestId,eid,d.category,d.message.trim(),d.feature||null,now,now,account.id,now-DAY).run();
  if(result.meta.changes)return 'accepted';
  const existing=await db.prepare('SELECT id FROM beta_feedback WHERE account_id=? AND request_id=? AND environment=?').bind(account.id,d.requestId,eid).first();
  return existing?'accepted':'limited';
}
export async function submitSurvey(env,account,d,now){
  if(!exact(d,['wave','choice','usefulness','continuation','feature','comments'])||!['D7','D14'].includes(d.wave)||!['submit','dismiss'].includes(d.choice)||!validText(d.comments,Number(env.BETA_FEEDBACK_MAX_LENGTH))||!allowedFeature(d.feature))return 'invalid';
  const db=primary(env),eid=environment(env);
  if(d.choice==='submit'&&(!/^[1-5]$/.test(d.usefulness)||!['YES','MAYBE','NO'].includes(d.continuation)))return 'invalid';
  const existing=await db.prepare('SELECT disposition FROM beta_surveys WHERE account_id=? AND wave=? AND environment=?').bind(account.id,d.wave,eid).first();
  if(existing)return 'accepted';
  if(d.wave!==surveyWave(account,now))return 'unavailable';
  const dismissed=d.choice==='dismiss';
  // Recheck account/entitlement status and invitation window atomically; unique key prevents double processing.
  const result=await db.prepare(`INSERT OR IGNORE INTO beta_surveys(account_id,wave,environment,disposition,usefulness,continuation,feature,comments,occurred_at)
    SELECT ?,?,?,?,?,?,?,?,? FROM accounts a JOIN entitlements e ON a.id=e.account_id WHERE a.id=? AND a.role='BETA_USER' AND a.status='ACTIVE' AND e.status='ACTIVE' AND e.start_at+?<=? AND e.start_at+?>?`).bind(account.id,d.wave,eid,dismissed?'DISMISSED':'SUBMITTED',dismissed?null:Number(d.usefulness),dismissed?null:d.continuation,dismissed?null:d.feature||null,dismissed?null:d.comments.trim()||null,now,account.id,(d.wave==='D7'?7:13)*DAY,now,(d.wave==='D7'?13:21)*DAY,now).run();
  return result.meta.changes||await db.prepare('SELECT disposition FROM beta_surveys WHERE account_id=? AND wave=? AND environment=?').bind(account.id,d.wave,eid).first()?'accepted':'unavailable';
}
export async function triage(env,actor,d,now){
  if(!exact(d,['id','status','version'])||!uuid(d.id)||!triageStates.includes(d.status)||!Number.isSafeInteger(d.version)||d.version<0)return 'invalid';
  const r=await primary(env).prepare('UPDATE beta_feedback SET status=?,version=version+1,actor_id=?,updated_at=? WHERE id=? AND version=? AND status<>? AND environment=?').bind(d.status,actor,now,d.id,d.version,d.status,environment(env)).run();
  return r.meta.changes?'updated':'conflict';
}
// Explicit staging-only cleanup. Deployment must separately approve retention and enable a scheduler.
export async function purgeFeedback(env,now){
  const days=Number(env.BETA_FEEDBACK_RETENTION_DAYS);
  if(env.BETA_FEEDBACK_PURGE_ENABLED!=='1'||environment(env)!=='staging'||!Number.isSafeInteger(days)||days<30||days>365)return {enabled:false};
  const db=primary(env),cutoff=now-days*DAY;
  const result=await db.batch([db.prepare('DELETE FROM beta_feedback WHERE environment=? AND created_at<?').bind('staging',cutoff),db.prepare('DELETE FROM beta_surveys WHERE environment=? AND occurred_at<?').bind('staging',cutoff)]);
  return {enabled:true,feedback:result[0].meta.changes,surveys:result[1].meta.changes};
}
