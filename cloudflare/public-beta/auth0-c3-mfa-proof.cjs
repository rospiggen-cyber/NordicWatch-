// Auth0 Post Login Action candidate — staging only. Place AFTER owner TOTP challenge Action.
// Configure the SAME NW_CLIENT_ID and NW_OWNER_SUBJECT secrets on both Actions.
// Auth0 signed token claims, never user metadata or email, authorize the downstream MFA condition.
exports.onExecutePostLogin = async (event, api) => {
  const client = event.secrets?.NW_CLIENT_ID;
  if (!client || event.client?.client_id !== client) return;
  const owner = event.secrets?.NW_OWNER_SUBJECT;
  if (!owner) { api.access.deny('Authentication configuration unavailable'); return; }
  if (event.user?.user_id !== owner) return;
  const now = Date.now();
  const valid = event.connection?.strategy === 'email' && event.user.email_verified === true &&
    event.transaction?.protocol !== 'oauth2-refresh-token' &&
    Array.isArray(event.user.enrolledFactors) && event.user.enrolledFactors.some(f => f?.type === 'otp') &&
    Array.isArray(event.authentication?.methods) && event.authentication.methods.some(method => {
      const t = Date.parse(method?.timestamp);
      return method?.name === 'mfa' && method.type === 'otp' &&
        Number.isFinite(t) && t <= now + 10_000 && t >= now - 300_000;
    });
  if (!valid) { api.access.deny('Owner authenticator verification required'); return; }
  api.idToken.setCustomClaim('https://nordicwatch.eu/claims/mfa', true);
};
