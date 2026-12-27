export const DAY=86400000;
export const FEATURES=['DASHBOARD','AIR_ACTIVITY','MARITIME','EVENTS','BRIEFINGS','WHAT_CHANGED','SOURCE_HEALTH','REGIONAL_DELTA','ARCHIVE','ANALYSIS'];
export const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
export const environment=env=>['staging','production'].includes(env.BETA_DATA_ENVIRONMENT)?env.BETA_DATA_ENVIRONMENT:null;
export const accountMetrics=env=>env.BETA_ACCOUNT_METRICS_ENABLED==='1'&&!!environment(env);
export const productMetrics=env=>env.BETA_PRODUCT_ANALYTICS_ENABLED==='1'&&!!environment(env)&&/^[A-Za-z0-9._-]{1,40}$/.test(env.BETA_ANALYTICS_POLICY_VERSION||'');
export const primary=env=>env.BETA_DB.withSession('first-primary');
async function health(env,stream,now,ok){
  const column=ok?'last_success':'last_failure';
  try{await primary(env).prepare(`INSERT INTO analytics_health(stream,environment,${column}) VALUES(?,?,?) ON CONFLICT(stream,environment) DO UPDATE SET ${column}=max(coalesce(${column},0),excluded.${column})`).bind(stream,environment(env),now).run()}catch{}
}
export async function recordLogin(env,account,eventId,now){
  if(!accountMetrics(env)||!account||!uuid(eventId))return;
  try{await primary(env).prepare('INSERT OR IGNORE INTO account_login_events VALUES(?,?,?,?)').bind(eventId,account.id,now,environment(env)).run();await health(env,'LOGIN',now,true)}catch{await health(env,'LOGIN',now,false)}
}
export async function recordDenial(env,account,code,now){
  if(!accountMetrics(env)||!account||!['trial_inactive','account_unavailable','entitlement_unavailable'].includes(code))return;
  try{await primary(env).prepare('INSERT OR IGNORE INTO account_denials VALUES(?,?,?,?,?)').bind(account.id,Math.floor(now/DAY),code,environment(env),now).run()}catch{await health(env,'LOGIN',now,false)}
}
export async function preference(env,account){
  if(account.role!=='BETA_USER')return {available:false,enabled:false};
  const available=productMetrics(env),policy=env.BETA_ANALYTICS_POLICY_VERSION||'';
  try{const p=await primary(env).prepare('SELECT enabled,policy_version FROM analytics_preferences WHERE account_id=?').bind(account.id).first();
    return {available,enabled:available&&p?.enabled===1&&p.policy_version===policy,canWithdraw:p?.enabled===1,policy:available?policy:''};
  }catch{return {available:false,enabled:false}}
}
export async function setPreference(env,account,enabled,policy,now){
  if(account.role!=='BETA_USER'||typeof enabled!=='boolean')return false;
  if(!enabled){await primary(env).prepare('UPDATE analytics_preferences SET enabled=0,updated_at=? WHERE account_id=?').bind(now,account.id).run();return true}
  if(!productMetrics(env)||policy!==env.BETA_ANALYTICS_POLICY_VERSION)return false;
  await primary(env).prepare(`INSERT INTO analytics_preferences VALUES(?,?,1,?,?,?) ON CONFLICT(account_id) DO UPDATE SET enabled=1,policy_version=excluded.policy_version,enabled_since=CASE WHEN enabled=1 AND policy_version=excluded.policy_version THEN enabled_since ELSE excluded.enabled_since END,updated_at=excluded.updated_at`).bind(account.id,crypto.randomUUID(),policy,now,now).run();return true;
}
export async function recordView(env,account,data,now){
  if(!productMetrics(env)||account.role!=='BETA_USER')return 'disabled';
  if(Object.keys(data).length!==2||!uuid(data.eventId)||!FEATURES.includes(data.feature))return 'invalid';
  try{
    const r=await primary(env).prepare(`INSERT OR IGNORE INTO analytics_events(subject_id,event_id,session_id,feature_key,occurred_at,environment)
      SELECT p.subject_id,?,CASE WHEN s.last_at BETWEEN ? AND ? THEN s.session_id ELSE ? END,?,?,?
      FROM analytics_preferences p JOIN accounts a ON a.id=p.account_id JOIN entitlements e ON e.account_id=a.id LEFT JOIN analytics_sessions s ON s.subject_id=p.subject_id
      WHERE p.account_id=? AND p.enabled=1 AND p.policy_version=? AND a.status='ACTIVE' AND e.status='ACTIVE' AND e.start_at<=? AND e.end_at>?
      AND (SELECT count(*) FROM analytics_events v WHERE v.subject_id=p.subject_id AND v.occurred_at>=?)<30`).bind(data.eventId,now-1800000,now,crypto.randomUUID(),data.feature,now,environment(env),account.id,env.BETA_ANALYTICS_POLICY_VERSION,now,now,now-60000).run();
    if(r.meta.changes)await health(env,'PRODUCT',now,true);return r.meta.changes?'recorded':'ignored';
  }catch{await health(env,'PRODUCT',now,false);return 'unavailable'}
}
