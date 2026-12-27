-- Additive, isolated beta database migration. No collection enabled by migration.
ALTER TABLE accounts ADD COLUMN account_type TEXT NOT NULL DEFAULT 'EXTERNAL' CHECK(account_type IN ('EXTERNAL','TEST'));
CREATE TABLE account_login_events(id TEXT PRIMARY KEY,account_id TEXT NOT NULL REFERENCES accounts(id),occurred_at INTEGER NOT NULL,environment TEXT NOT NULL CHECK(environment IN ('staging','production')));
CREATE INDEX login_account_time ON account_login_events(account_id,occurred_at);
CREATE TABLE account_denials(account_id TEXT NOT NULL REFERENCES accounts(id),day INTEGER NOT NULL,reason TEXT NOT NULL,environment TEXT NOT NULL,occurred_at INTEGER NOT NULL,PRIMARY KEY(account_id,day,reason,environment));
CREATE TABLE analytics_preferences(account_id TEXT PRIMARY KEY REFERENCES accounts(id),subject_id TEXT NOT NULL UNIQUE,enabled INTEGER NOT NULL CHECK(enabled IN(0,1)),policy_version TEXT NOT NULL,enabled_since INTEGER NOT NULL,updated_at INTEGER NOT NULL);
CREATE TABLE analytics_sessions(subject_id TEXT PRIMARY KEY REFERENCES analytics_preferences(subject_id),session_id TEXT NOT NULL,last_at INTEGER NOT NULL);
CREATE TABLE analytics_events(subject_id TEXT NOT NULL REFERENCES analytics_preferences(subject_id),event_id TEXT NOT NULL,session_id TEXT NOT NULL,feature_key TEXT NOT NULL CHECK(feature_key IN ('DASHBOARD','AIR_ACTIVITY','MARITIME','EVENTS','BRIEFINGS','WHAT_CHANGED','SOURCE_HEALTH','REGIONAL_DELTA','ARCHIVE','ANALYSIS')),occurred_at INTEGER NOT NULL,environment TEXT NOT NULL CHECK(environment IN('staging','production')),schema_version INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(subject_id,event_id));
CREATE INDEX analytics_subject_time ON analytics_events(subject_id,occurred_at);
CREATE TRIGGER analytics_session_update AFTER INSERT ON analytics_events BEGIN
 INSERT INTO analytics_sessions VALUES(NEW.subject_id,NEW.session_id,NEW.occurred_at) ON CONFLICT(subject_id) DO UPDATE SET session_id=excluded.session_id,last_at=excluded.last_at;
END;
CREATE TRIGGER analytics_withdraw AFTER UPDATE OF enabled,policy_version ON analytics_preferences WHEN NEW.enabled=0 OR NEW.policy_version<>OLD.policy_version BEGIN
 DELETE FROM analytics_events WHERE subject_id=OLD.subject_id;
 DELETE FROM analytics_sessions WHERE subject_id=OLD.subject_id;
END;
CREATE TABLE analytics_health(stream TEXT NOT NULL,environment TEXT NOT NULL,last_success INTEGER,last_failure INTEGER,PRIMARY KEY(stream,environment));
