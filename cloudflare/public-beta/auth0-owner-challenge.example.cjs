// Auth0 Post Login Action EXAMPLE, placed BEFORE auth0-mfa-action.example.cjs.
// Configure trusted Action secrets NW_OWNER_SUBJECT and NW_CLIENT_ID in Auth0;
// do not identify owner by email or user-editable metadata. Verify enrollment and recovery first.
exports.onExecutePostLogin = async (event, api) => {
  if (!event.secrets.NW_OWNER_SUBJECT || !event.secrets.NW_CLIENT_ID) {
    api.access.deny('Authentication configuration unavailable'); return;
  }
  if (event.client.client_id === event.secrets.NW_CLIENT_ID && event.user.user_id === event.secrets.NW_OWNER_SUBJECT) {
    // Challenge within this action; a following action can observe completed MFA.
    // Confirm supported factors and first-login/enrollment behavior in actual staging tenant.
    api.authentication.challengeWith({type:'otp'});
  }
};
