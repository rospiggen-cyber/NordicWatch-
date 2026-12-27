-- Phase 1 development schema. Apply only to an isolated staging database.
CREATE TABLE beta_settings (
  singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
  signup_open INTEGER NOT NULL DEFAULT 0 CHECK (signup_open IN (0,1)),
  signup_cap INTEGER NOT NULL DEFAULT 100 CHECK (signup_cap >= 0),
  enrolled INTEGER NOT NULL DEFAULT 0 CHECK (enrolled >= 0),
  version INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0,
  actor_id TEXT,
  reason TEXT
);
INSERT INTO beta_settings (singleton) VALUES (1);
CREATE TABLE accounts (
  id TEXT PRIMARY KEY NOT NULL,
  issuer TEXT NOT NULL,
  subject TEXT NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('BETA_USER','OWNER_ADMIN')),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED','REVOKED')),
  verified_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (issuer,subject)
);
CREATE TABLE entitlements (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id),
  start_at INTEGER NOT NULL,
  end_at INTEGER NOT NULL CHECK (end_at > start_at),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED','REVOKED')),
  version INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  actor_id TEXT REFERENCES accounts(id),
  reason TEXT
);
CREATE TABLE lifecycle_events (
  id TEXT PRIMARY KEY NOT NULL,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  kind TEXT NOT NULL CHECK (kind IN ('VERIFIED_REGISTRATION','TRIAL_GRANTED')),
  occurred_at INTEGER NOT NULL,
  UNIQUE (account_id, kind)
);
CREATE TABLE admin_audit (
  id INTEGER PRIMARY KEY,
  actor_id TEXT NOT NULL REFERENCES accounts(id),
  target_id TEXT,
  action TEXT NOT NULL,
  previous_value TEXT NOT NULL,
  new_value TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 500),
  occurred_at INTEGER NOT NULL
);
-- An individual INSERT and its triggers are atomic. No separate cap/read/grant sequence.
CREATE TRIGGER beta_enrollment_limit BEFORE INSERT ON accounts
WHEN NEW.role = 'BETA_USER' AND NOT EXISTS (
  SELECT 1 FROM beta_settings WHERE singleton=1 AND signup_open=1 AND enrolled < signup_cap
)
BEGIN SELECT RAISE(ABORT, 'beta_enrollment_closed'); END;
CREATE TRIGGER beta_initial_grant AFTER INSERT ON accounts WHEN NEW.role='BETA_USER'
BEGIN
  UPDATE beta_settings SET enrolled=enrolled+1 WHERE singleton=1;
  INSERT INTO entitlements(account_id,start_at,end_at,updated_at)
    VALUES (NEW.id,NEW.verified_at,NEW.verified_at+1209600000,NEW.verified_at);
  INSERT INTO lifecycle_events VALUES (NEW.id||':verified',NEW.id,'VERIFIED_REGISTRATION',NEW.verified_at);
  INSERT INTO lifecycle_events VALUES (NEW.id||':grant',NEW.id,'TRIAL_GRANTED',NEW.verified_at);
END;
CREATE TRIGGER entitlement_admin_guard BEFORE UPDATE ON entitlements
WHEN NEW.account_id<>OLD.account_id OR NEW.start_at<>OLD.start_at OR NEW.version<>OLD.version+1
 OR NEW.actor_id IS NULL OR NEW.reason IS NULL OR length(trim(NEW.reason)) NOT BETWEEN 1 AND 500
 OR NOT EXISTS (SELECT 1 FROM accounts WHERE id=NEW.actor_id AND role='OWNER_ADMIN' AND status='ACTIVE')
BEGIN SELECT RAISE(ABORT, 'invalid_entitlement_change'); END;
CREATE TRIGGER entitlement_audit AFTER UPDATE ON entitlements
BEGIN
  INSERT INTO admin_audit(actor_id,target_id,action,previous_value,new_value,reason,occurred_at)
    VALUES(NEW.actor_id,NEW.account_id,'ENTITLEMENT_CHANGE',
      json_object('status',OLD.status,'end_at',OLD.end_at,'version',OLD.version),
      json_object('status',NEW.status,'end_at',NEW.end_at,'version',NEW.version),NEW.reason,NEW.updated_at);
END;
CREATE TRIGGER signup_admin_guard BEFORE UPDATE OF signup_open,signup_cap ON beta_settings
WHEN NEW.version<>OLD.version+1 OR NEW.actor_id IS NULL OR NEW.reason IS NULL
 OR length(trim(NEW.reason)) NOT BETWEEN 1 AND 500
 OR NOT EXISTS (SELECT 1 FROM accounts WHERE id=NEW.actor_id AND role='OWNER_ADMIN' AND status='ACTIVE')
BEGIN SELECT RAISE(ABORT, 'invalid_settings_change'); END;
CREATE TRIGGER signup_audit AFTER UPDATE OF signup_open,signup_cap ON beta_settings
BEGIN
  INSERT INTO admin_audit(actor_id,target_id,action,previous_value,new_value,reason,occurred_at)
    VALUES(NEW.actor_id,NULL,'SIGNUP_SETTINGS',
      json_object('open',OLD.signup_open,'cap',OLD.signup_cap,'version',OLD.version),
      json_object('open',NEW.signup_open,'cap',NEW.signup_cap,'version',NEW.version),NEW.reason,NEW.updated_at);
END;
CREATE TRIGGER audit_no_update BEFORE UPDATE ON admin_audit BEGIN SELECT RAISE(ABORT, 'audit_immutable'); END;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON admin_audit BEGIN SELECT RAISE(ABORT, 'audit_immutable'); END;
