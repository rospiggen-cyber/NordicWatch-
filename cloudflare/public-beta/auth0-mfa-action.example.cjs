// Auth0 Post Login Action example; owner MUST configure and test in staging.
// This records the actual authentication method, never user-editable metadata.
// Enforce MFA for the pre-provisioned owner independently via provider-side policy.
exports.onExecutePostLogin = async (event, api) => {
  const mfa = Array.isArray(event.authentication?.methods) && event.authentication.methods.some(method => {const t=Date.parse(method.timestamp);return method.name === 'mfa' && Number.isFinite(t) && t<=Date.now()+60_000 && t>=Date.now()-600_000;});
  api.idToken.setCustomClaim('https://nordicwatch.eu/claims/mfa',mfa === true);
};
