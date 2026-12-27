-- Separate staging-only identity database. Never share credentials with production.
CREATE TABLE auth_flows (
  browser_hash TEXT PRIMARY KEY NOT NULL,
  state TEXT NOT NULL UNIQUE,
  verifier TEXT NOT NULL,
  nonce TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX auth_flow_expiry ON auth_flows(expires_at);
CREATE TABLE identity_sessions (
  session_hash TEXT PRIMARY KEY NOT NULL,
  issuer TEXT NOT NULL,
  subject TEXT NOT NULL,
  email TEXT NOT NULL,
  mfa INTEGER NOT NULL CHECK(mfa IN (0,1)),
  expires_at INTEGER NOT NULL
);
CREATE INDEX identity_session_expiry ON identity_sessions(expires_at);
