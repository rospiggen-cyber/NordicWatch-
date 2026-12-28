// Auth0 Post Login Action candidate — staging only. Deploy only after owner TOTP enrollment is verified.
// Configure NW_CLIENT_ID and NW_OWNER_SUBJECT as Action secrets. Place before the MFA claim Action.
// Never add an alternate factor or trust email, metadata or enrollment alone.
exports.onExecutePostLogin = async (event, api) => {
  const client = event.secrets?.NW_CLIENT_ID;
  if (!client || event.client?.client_id !== client) return;
  const owner = event.secrets?.NW_OWNER_SUBJECT;
  if (!owner) { api.access.deny('Authentication configuration unavailable'); return; }
  if (event.user?.user_id !== owner) return;
  if (event.connection?.strategy !== 'email' || event.user.email_verified !== true ||
      event.transaction?.protocol === 'oauth2-refresh-token') {
    api.access.deny('Owner authentication required'); return;
  }
  if (!Array.isArray(event.user.enrolledFactors) ||
      !event.user.enrolledFactors.some(f => f?.type === 'otp')) {
    api.access.deny('Owner authenticator enrollment required'); return;
  }
  api.authentication.challengeWith({type: 'otp'});
};
