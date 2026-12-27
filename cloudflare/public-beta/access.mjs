export const TRIAL_MS = 14 * 24 * 60 * 60 * 1000;
export const validMs = x => Number.isSafeInteger(x) && x >= 0 && x <= 8_640_000_000_000_000;
export function accessDecision(account, identity, now) {
  if (!identity || identity.verified !== true) return {status:401, code:'sign_in_required'};
  if (!account) return {status:403, code:'activation_required'};
  if (!validMs(now) || account.status !== 'ACTIVE') return {status:403, code:'account_unavailable'};
  if (account.role === 'OWNER_ADMIN') return identity.mfa === true ? {status:200, code:'owner'} : {status:403, code:'mfa_required'};
  if (account.role !== 'BETA_USER' || account.entitlement_status !== 'ACTIVE') return {status:403, code:'entitlement_unavailable'};
  if (!validMs(account.start_at) || !validMs(account.end_at) || now < account.start_at || now >= account.end_at) return {status:403, code:'trial_inactive'};
  return {status:200, code:'active'};
}
export function validIdentity(value, issuer) {
  return value && typeof issuer === 'string' && issuer.length>0 && value.issuer===issuer &&
    typeof value.subject==='string' && value.subject.length>0 && value.subject.length<=255 &&
    typeof value.email==='string' && value.email.length<=254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email) &&
    value.verified===true && typeof value.mfa==='boolean';
}
export function publicAccount(row, decision) {
  return {role:row.role,status:row.status,access:decision.code,
    trialStart:row.start_at??null,trialEnd:row.end_at??null,entitlementStatus:row.entitlement_status??null};
}
