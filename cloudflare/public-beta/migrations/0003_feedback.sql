-- Additive beta feedback and voluntary survey schema. No collection enabled.
CREATE TABLE beta_feedback(
 id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id),
 request_id TEXT NOT NULL, environment TEXT NOT NULL CHECK(environment IN('staging','production')),
 category TEXT NOT NULL CHECK(category IN('BUG','FEATURE','DATA_QUALITY','GENERAL')),
 message TEXT NOT NULL CHECK(length(trim(message)) BETWEEN 1 AND 2000),
 feature TEXT CHECK(feature IN('DASHBOARD','AIR_ACTIVITY','MARITIME','EVENTS','BRIEFINGS','WHAT_CHANGED','SOURCE_HEALTH','REGIONAL_DELTA','ARCHIVE','ANALYSIS')),
 status TEXT NOT NULL DEFAULT 'NEW' CHECK(status IN('NEW','REVIEWED','PLANNED','RESOLVED','CLOSED')),
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, version INTEGER NOT NULL DEFAULT 0,
 actor_id TEXT REFERENCES accounts(id), UNIQUE(account_id,request_id)
);
CREATE INDEX feedback_account_time ON beta_feedback(account_id,created_at);
CREATE INDEX feedback_environment_time ON beta_feedback(environment,created_at);
CREATE TRIGGER feedback_triage_guard BEFORE UPDATE ON beta_feedback
WHEN NEW.id<>OLD.id OR NEW.account_id<>OLD.account_id OR NEW.request_id<>OLD.request_id OR NEW.environment<>OLD.environment OR NEW.category<>OLD.category OR NEW.message<>OLD.message OR NEW.feature IS NOT OLD.feature OR NEW.created_at<>OLD.created_at OR NEW.version<>OLD.version+1 OR NEW.status=OLD.status OR NOT EXISTS(SELECT 1 FROM accounts WHERE id=NEW.actor_id AND role='OWNER_ADMIN' AND status='ACTIVE')
BEGIN SELECT RAISE(ABORT,'invalid_feedback_change'); END;
CREATE TRIGGER feedback_triage_audit AFTER UPDATE ON beta_feedback BEGIN
 INSERT INTO admin_audit(actor_id,target_id,action,previous_value,new_value,reason,occurred_at)
 VALUES(NEW.actor_id,NEW.id,'FEEDBACK_TRIAGE',OLD.status,NEW.status,'Owner changed feedback status',NEW.updated_at);
END;
CREATE TABLE beta_surveys(
 account_id TEXT NOT NULL REFERENCES accounts(id), wave TEXT NOT NULL CHECK(wave IN('D7','D14')),
 environment TEXT NOT NULL CHECK(environment IN('staging','production')),
 disposition TEXT NOT NULL CHECK(disposition IN('SUBMITTED','DISMISSED')),
 usefulness INTEGER CHECK(usefulness BETWEEN 1 AND 5),
 continuation TEXT CHECK(continuation IN('YES','MAYBE','NO')),
 feature TEXT CHECK(feature IN('DASHBOARD','AIR_ACTIVITY','MARITIME','EVENTS','BRIEFINGS','WHAT_CHANGED','SOURCE_HEALTH','REGIONAL_DELTA','ARCHIVE','ANALYSIS')),
 comments TEXT CHECK(length(comments)<=2000), occurred_at INTEGER NOT NULL,
 PRIMARY KEY(account_id,wave,environment),
 CHECK((disposition='DISMISSED' AND usefulness IS NULL AND continuation IS NULL AND feature IS NULL AND comments IS NULL) OR (disposition='SUBMITTED' AND usefulness IS NOT NULL AND continuation IS NOT NULL))
);
CREATE INDEX surveys_environment_time ON beta_surveys(environment,occurred_at);
