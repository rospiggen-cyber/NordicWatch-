// A new primary-first session for each security-sensitive operation. No KV fallback.
function primary(db) {
  if (!db || typeof db.withSession !== 'function') throw Error('database_not_configured');
  return db.withSession('first-primary');
}
const ACCOUNT = `SELECT a.id,a.role,a.status,a.email,e.start_at,e.end_at,e.status AS entitlement_status,e.version AS entitlement_version
 FROM accounts a LEFT JOIN entitlements e ON e.account_id=a.id WHERE a.issuer=? AND a.subject=?`;
export async function accountFor(db, identity) {
  return primary(db).prepare(ACCOUNT).bind(identity.issuer,identity.subject).first();
}
export async function settings(db) {
  return primary(db).prepare('SELECT signup_open,signup_cap,enrolled,version FROM beta_settings WHERE singleton=1').first();
}
export async function activate(db, identity, now, id) {
  // Conditional INSERT is serialized with the cap trigger. A duplicate provider subject or
  // email produces no new grant; SELECT by exact issuer+subject, never link by email alone.
  await primary(db).prepare(`INSERT INTO accounts(id,issuer,subject,email,role,verified_at,created_at)
    SELECT ?,?,?,?,'BETA_USER',?,? FROM beta_settings
    WHERE singleton=1 AND signup_open=1 AND enrolled<signup_cap
    AND NOT EXISTS(SELECT 1 FROM accounts WHERE issuer=? AND subject=?)
    ON CONFLICT DO NOTHING`).bind(id,identity.issuer,identity.subject,identity.email.trim().toLowerCase(),now,now,identity.issuer,identity.subject).run();
  return accountFor(db,identity);
}
export async function changeEntitlement(db, actor, target, request, now) {
  const {action,version,reason,endAt}=request;
  let sql, values;
  if(action==='EXTEND') {
    sql=`end_at=?,status='ACTIVE'`; values=[endAt];
  } else if(action==='SUSPEND') {sql=`status='SUSPENDED'`; values=[]}
  else if(action==='REVOKE') {sql=`status='REVOKED'`;values=[]}
  else if(action==='REINSTATE') {sql=`status='ACTIVE'`;values=[]}
  else throw Error('unsupported_action');
  // Extension must move expiry forward, never implicitly reinstate a suspended or revoked account.
  const stateGuard=action==='EXTEND' ? `status='ACTIVE' AND end_at<?` : action==='SUSPEND' ? `status='ACTIVE'` : action==='REINSTATE' ? `status='SUSPENDED' AND end_at>?` : `status<>'REVOKED'`;
  const guardValues=action==='EXTEND'?[endAt]:action==='REINSTATE'?[now]:[];
  const result=await primary(db).prepare(`UPDATE entitlements SET ${sql},version=version+1,updated_at=?,actor_id=?,reason=?
    WHERE account_id=? AND version=? AND ${stateGuard}
    AND EXISTS(SELECT 1 FROM accounts WHERE id=? AND role='OWNER_ADMIN' AND status='ACTIVE')`)
    .bind(...values,now,actor,reason,target,version,...guardValues,actor).run();
  return result.meta.changes===1;
}
export async function changeSettings(db, actor, request, now) {
  const result=await primary(db).prepare(`UPDATE beta_settings SET signup_open=?,signup_cap=?,version=version+1,updated_at=?,actor_id=?,reason=?
    WHERE singleton=1 AND version=? AND EXISTS(SELECT 1 FROM accounts WHERE id=? AND role='OWNER_ADMIN' AND status='ACTIVE')`)
    .bind(request.open?1:0,request.cap,now,actor,request.reason,request.version,actor).run();
  return result.meta.changes===1;
}
