// TEMPORARY RCA logging only; app name is a logging filter, NEVER an authorization input.
// Remove these diagnostics after the controlled test. Only fixed labels/booleans are emitted.
function diag(event, data) {
  try {
    if (event.client?.name === 'NordicWatch Public Beta — Staging')
      console.log('NW-C3-DIAG ' + JSON.stringify(data));
  } catch { /* diagnostic output must not affect authorization */ }
}
// Auth0 Post Login Action candidate — staging only. Deploy only after owner TOTP enrollment is verified.
// Configure NW_CLIENT_ID and NW_OWNER_SUBJECT as Action secrets. Place before the MFA claim Action.
// Never add an alternate factor or trust email, metadata or enrollment alone.
exports.onExecutePostLogin = async (event, api) => {
  const client = event.secrets?.NW_CLIENT_ID;
  if (!client || event.client?.client_id !== client) {
    diag(event, {stage:'challenge', outcome:'client_scope_skip', clientConfigured:!!client, clientMatch:!!client && event.client?.client_id===client}); return;
  }
  const owner = event.secrets?.NW_OWNER_SUBJECT;
  if (!owner) { diag(event,{stage:'challenge',outcome:'owner_config_missing'}); api.access.deny('Authentication configuration unavailable'); return; }
  if (event.user?.user_id !== owner) { diag(event,{stage:'challenge',outcome:'subject_scope_skip'}); return; }
  if (event.connection?.strategy !== 'email' || event.user.email_verified !== true ||
      event.transaction?.protocol === 'oauth2-refresh-token') {
    diag(event,{stage:'challenge',outcome:'identity_denied',emailStrategy:event.connection?.strategy==='email',emailVerified:event.user.email_verified===true,notRefresh:event.transaction?.protocol!=='oauth2-refresh-token'});
    api.access.deny('Owner authentication required'); return;
  }
  if (!Array.isArray(event.user.enrolledFactors) ||
      !event.user.enrolledFactors.some(f => f?.type === 'otp')) {
    diag(event,{stage:'challenge',outcome:'enrollment_denied'});
    api.access.deny('Owner authenticator enrollment required'); return;
  }
  diag(event,{stage:'challenge',outcome:'challenge_requested',otpEnrolled:true});
  api.authentication.challengeWith({type: 'otp'});
};
