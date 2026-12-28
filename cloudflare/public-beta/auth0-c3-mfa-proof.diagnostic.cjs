// TEMPORARY RCA logging only; app name is a logging filter, NEVER an authorization input.
// Remove these diagnostics after the controlled test. Only fixed labels/booleans are emitted.
function diag(event, data) {
  try {
    if (event.client?.name === 'NordicWatch Public Beta — Staging')
      console.log('NW-C3-DIAG ' + JSON.stringify(data));
  } catch { /* diagnostic output must not affect authorization */ }
}
// Auth0 Post Login Action candidate — staging only. Place AFTER owner TOTP challenge Action.
// Configure the SAME NW_CLIENT_ID and NW_OWNER_SUBJECT secrets on both Actions.
// Auth0 signed token claims, never user metadata or email, authorize the downstream MFA condition.
exports.onExecutePostLogin = async (event, api) => {
  const client = event.secrets?.NW_CLIENT_ID;
  if (!client || event.client?.client_id !== client) {
    diag(event, {stage:'proof', outcome:'client_scope_skip', clientConfigured:!!client, clientMatch:!!client && event.client?.client_id===client}); return;
  }
  const owner = event.secrets?.NW_OWNER_SUBJECT;
  if (!owner) { diag(event,{stage:'proof',outcome:'owner_config_missing'}); api.access.deny('Authentication configuration unavailable'); return; }
  if (event.user?.user_id !== owner) { diag(event,{stage:'proof',outcome:'subject_scope_skip'}); return; }
  const now = Date.now();
  const valid = event.connection?.strategy === 'email' && event.user.email_verified === true &&
    event.transaction?.protocol !== 'oauth2-refresh-token' &&
    Array.isArray(event.user.enrolledFactors) && event.user.enrolledFactors.some(f => f?.type === 'otp') &&
    Array.isArray(event.authentication?.methods) && event.authentication.methods.some(method => {
      const t = Date.parse(method?.timestamp);
      return method?.name === 'mfa' && method.type === 'otp' &&
        Number.isFinite(t) && t <= now + 10_000 && t >= now - 300_000;
    });
  try {
    const methods = Array.isArray(event.authentication?.methods) ? event.authentication.methods : [];
    const otp = methods.filter(m => m?.name==='mfa' && m.type==='otp');
    diag(event,{
      stage:'proof', outcome:valid?'proof_accepted':'proof_denied',
      emailStrategy:event.connection?.strategy==='email',emailVerified:event.user.email_verified===true,
      notRefresh:event.transaction?.protocol!=='oauth2-refresh-token',
      otpEnrolled:Array.isArray(event.user.enrolledFactors) && event.user.enrolledFactors.some(f=>f?.type==='otp'),
      methodsPresent:Array.isArray(event.authentication?.methods),
      anyMfa:methods.some(m=>m?.name==='mfa'),otpMfa:otp.length>0,
      validTimestamp:otp.some(m=>Number.isFinite(Date.parse(m.timestamp))),
      freshOtp:otp.some(m=>{const t=Date.parse(m.timestamp);return Number.isFinite(t)&&t<=now+10000&&t>=now-300000;}),
      staleOtp:otp.some(m=>{const t=Date.parse(m.timestamp);return Number.isFinite(t)&&t<now-300000;}),
      futureOtp:otp.some(m=>{const t=Date.parse(m.timestamp);return Number.isFinite(t)&&t>now+10000;})
    });
  } catch { /* diagnostic output must not affect authorization */ }
  if (!valid) { api.access.deny('Owner authenticator verification required'); return; }
  api.idToken.setCustomClaim('https://nordicwatch.eu/claims/mfa', true);
};
