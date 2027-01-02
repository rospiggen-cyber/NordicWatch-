// PDQ-03C LOCAL SYNTHETIC ONLY. No Gateway imports, live bindings, real data or provider network.
import {randomUUID,randomBytes,createCipheriv,createDecipheriv,createHash} from 'node:crypto';
const ENV='synthetic',ISS='https://identity.example.test/';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const id=x=>typeof x==='string'&&UUID.test(x),num=x=>Number.isSafeInteger(x)&&x>=0;
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const fail=code=>{throw Object.assign(new Error(code),{code})};
const keys=['environment','issuer','subject','accountId'];
const targetOk=x=>exact(x,keys)&&x.environment===ENV&&x.issuer===ISS&&id(x.subject)&&(x.accountId===null||id(x.accountId));
const same=(a,b)=>targetOk(a)&&targetOk(b)&&keys.every(k=>a[k]===b[k]);
const labels=new Set(['ALPHA','BRAVO','CHARLIE','DELTA']);
const scopes=['identity','beta','provider','copies','recipients','audit','backups'];
const immutable=new Set(['audit','backups']);
const stepsFor=type=>type==='ERASURE'?scopes:type==='CORRECTION'?['provider','beta']:['export'];
const q=(db,s,...p)=>db.prepare(s).get(...p),all=(db,s,...p)=>db.prepare(s).all(...p),run=(db,s,...p)=>db.prepare(s).run(...p);
const tx=(db,fn)=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}};
const tables=db=>all(db,"SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").map(x=>x.name).join(',');
const empty=db=>q(db,"SELECT COUNT(*) AS n FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'").n===0;
const json=x=>JSON.stringify(x),hash=x=>createHash('sha256').update(json(x)).digest('hex');
const normalizedTarget=x=>Object.fromEntries(keys.map(k=>[k,x[k]]));
const C='rights_commands,rights_exports,rights_jobs,rights_meta,rights_receipts,rights_steps';
const B='fixture_accounts,fixture_events,fixture_feedback,fixture_meta,fixture_preferences';
const S='fixture_meta,fixture_records';
const ddlControl=`CREATE TABLE rights_meta(id TEXT PRIMARY KEY,marker TEXT NOT NULL);
CREATE TABLE rights_jobs(job_id TEXT PRIMARY KEY,case_id TEXT UNIQUE NOT NULL,version INTEGER NOT NULL,target TEXT NOT NULL,type TEXT NOT NULL,plan TEXT NOT NULL,plan_hash TEXT NOT NULL,state TEXT NOT NULL,created_at INTEGER NOT NULL);
CREATE TABLE rights_commands(command_id TEXT PRIMARY KEY,job_id TEXT NOT NULL,actor_id TEXT NOT NULL);
CREATE TABLE rights_steps(job_id TEXT NOT NULL,scope TEXT NOT NULL,state TEXT NOT NULL,attempts INTEGER NOT NULL,PRIMARY KEY(job_id,scope));
CREATE TABLE rights_receipts(job_id TEXT NOT NULL,scope TEXT NOT NULL,receipt_id TEXT NOT NULL UNIQUE,outcome TEXT NOT NULL,observed_count INTEGER NOT NULL,evidence_ref TEXT,review_at INTEGER,at INTEGER NOT NULL,PRIMARY KEY(job_id,scope));
CREATE TRIGGER receipts_immutable_update BEFORE UPDATE ON rights_receipts BEGIN SELECT RAISE(ABORT,'immutable'); END;
CREATE TRIGGER receipts_immutable_delete BEFORE DELETE ON rights_receipts BEGIN SELECT RAISE(ABORT,'immutable'); END;
CREATE TABLE rights_exports(job_id TEXT PRIMARY KEY,expires_at INTEGER NOT NULL,iv BLOB,tag BLOB,ciphertext BLOB,consumed INTEGER NOT NULL);`;
const ddlBeta=`CREATE TABLE fixture_meta(id TEXT PRIMARY KEY,marker TEXT NOT NULL);
CREATE TABLE fixture_accounts(account_id TEXT PRIMARY KEY,subject TEXT UNIQUE NOT NULL,label TEXT NOT NULL,internal_secret TEXT NOT NULL);
CREATE TABLE fixture_preferences(account_id TEXT PRIMARY KEY REFERENCES fixture_accounts(account_id),choice INTEGER NOT NULL);
CREATE TABLE fixture_events(event_id TEXT PRIMARY KEY,account_id TEXT NOT NULL REFERENCES fixture_preferences(account_id),category TEXT NOT NULL);
CREATE TABLE fixture_feedback(feedback_id TEXT PRIMARY KEY,account_id TEXT NOT NULL REFERENCES fixture_accounts(account_id),category TEXT NOT NULL);`;
const ddlOther=`CREATE TABLE fixture_meta(id TEXT PRIMARY KEY,marker TEXT NOT NULL);
CREATE TABLE fixture_records(scope TEXT NOT NULL,subject TEXT NOT NULL,account_id TEXT,label TEXT NOT NULL,internal_secret TEXT NOT NULL,restricted INTEGER NOT NULL CHECK(restricted IN(0,1)),PRIMARY KEY(scope,subject));
CREATE TRIGGER no_immutable_delete BEFORE DELETE ON fixture_records WHEN OLD.scope IN ('audit','backups') BEGIN SELECT RAISE(ABORT,'immutable'); END;
CREATE TRIGGER no_immutable_update BEFORE UPDATE ON fixture_records WHEN OLD.scope IN ('audit','backups') BEGIN SELECT RAISE(ABORT,'immutable'); END;`;
// Separate fixture stores; not a migration of existing D1 tables.
export function initializeRights({control,beta,other,environment,subjects}){
 if(environment!==ENV||new Set([control,beta,other]).size!==3||![control,beta,other].every(x=>x&&empty(x))||!Array.isArray(subjects))fail('SYNTHETIC_CONFIGURATION_REQUIRED');
 for(const x of subjects)if(!exact(x,['target','label','restrictedResidual'])||!targetOk(x.target)||!labels.has(x.label)||(x.restrictedResidual!==null&&typeof x.restrictedResidual!=='boolean'))fail('INVALID_FIXTURE');
 const authorityId=randomUUID();beta.exec('PRAGMA foreign_keys=ON');
 tx(control,()=>{control.exec(ddlControl);run(control,'INSERT INTO rights_meta VALUES(?,?)',authorityId,'PDQ-03C-C')});
 tx(beta,()=>{beta.exec(ddlBeta);run(beta,'INSERT INTO fixture_meta VALUES(?,?)',authorityId,'PDQ-03C-B');for(const {target:t,label} of subjects){if(t.accountId===null)continue;run(beta,'INSERT INTO fixture_accounts VALUES(?,?,?,?)',t.accountId,t.subject,label,'FIXTURE_SECRET');run(beta,'INSERT INTO fixture_preferences VALUES(?,?)',t.accountId,1);run(beta,'INSERT INTO fixture_events VALUES(?,?,?)',randomUUID(),t.accountId,'VIEW');run(beta,'INSERT INTO fixture_feedback VALUES(?,?,?)',randomUUID(),t.accountId,'DATA_QUALITY')}});
 tx(other,()=>{other.exec(ddlOther);run(other,'INSERT INTO fixture_meta VALUES(?,?)',authorityId,'PDQ-03C-S');for(const {target:t,label,restrictedResidual} of subjects)for(const scope of scopes.filter(s=>s!=='beta'&&!(restrictedResidual===null&&immutable.has(s))))run(other,'INSERT INTO fixture_records VALUES(?,?,?,?,?,?)',scope,t.subject,t.accountId,label,'FIXTURE_SECRET',Number(immutable.has(scope)&&restrictedResidual))});
 return authorityId;
}
export function openRights({control,beta,other,environment,authorityId,clock,resolvePrincipal,resolveTarget,resolveApproval,resolveBarrier,exportKey,fault=()=>{}}){
 if(environment!==ENV||!id(authorityId)||new Set([control,beta,other]).size!==3||![control,beta,other].every(Boolean)||![clock,resolvePrincipal,resolveTarget,resolveApproval,resolveBarrier,fault].every(x=>typeof x==='function')||!Buffer.isBuffer(exportKey)||exportKey.length!==32)fail('SYNTHETIC_CONFIGURATION_REQUIRED');
 const key=Buffer.from(exportKey);beta.exec('PRAGMA foreign_keys=ON');
 const check=()=>{for(const [db,expected,table,marker] of [[control,C,'rights_meta','PDQ-03C-C'],[beta,B,'fixture_meta','PDQ-03C-B'],[other,S,'fixture_meta','PDQ-03C-S']])if(tables(db)!==expected||q(db,'SELECT * FROM '+table)?.id!==authorityId||q(db,'SELECT * FROM '+table)?.marker!==marker)fail('STORE_UNAVAILABLE')};
 const now=()=>{const t=clock();if(!num(t))fail('CLOCK_INVALID');return t};
 const target=(t)=>{if(!targetOk(t))fail('NOT_FOUND_OR_FORBIDDEN');const x=resolveTarget(t.subject);if(!x||!same(x.target,t)||!['BETA_USER','PROVIDER_ONLY'].includes(x.role)||(x.role==='PROVIDER_ONLY')!==(t.accountId===null))fail('NOT_FOUND_OR_FORBIDDEN');return normalizedTarget(t)};
 const principal=(handle,t,role,at)=>{const p=resolvePrincipal(handle);if(!p||p.role!==role||!id(p.id)||!num(p.verifiedAt)||p.verifiedAt>at||at-p.verifiedAt>300000)fail('NOT_FOUND_OR_FORBIDDEN');if(role==='OPERATOR'&&(p.freshMfa!==true||!Array.isArray(p.scope)||!p.scope.some(x=>same(x,t))))fail('NOT_FOUND_OR_FORBIDDEN');if(role==='SUBJECT'&&!same(p.target,t))fail('NOT_FOUND_OR_FORBIDDEN');return p};
 const approval=(caseId,version,t,at)=>{const a=resolveApproval(caseId);if(!a||a.state!=='APPROVED'||a.version!==version||!same(a.target,t)||!['ACCESS','PORTABILITY','CORRECTION','ERASURE'].includes(a.requestType)||!id(a.policyRef))fail('APPROVAL_REQUIRED');
   const plan={type:a.requestType,policyRef:a.policyRef};
   if(a.requestType==='PORTABILITY'&&a.portabilityEligible!==true)fail('APPROVAL_REQUIRED');
   if(a.requestType==='CORRECTION'){if(t.accountId===null||!labels.has(a.oldLabel)||!labels.has(a.newLabel)||a.oldLabel===a.newLabel)fail('APPROVAL_REQUIRED');plan.oldLabel=a.oldLabel;plan.newLabel=a.newLabel;}
   if(a.requestType==='ERASURE'){if(a.scope!=='FULL_PROCESSING_FENCE'||!Array.isArray(a.exceptions))fail('APPROVAL_REQUIRED');const seen=new Set();plan.exceptions=a.exceptions.map(e=>{if(!exact(e,['scope','basis','reviewAt','evidenceRef'])||!immutable.has(e.scope)||seen.has(e.scope)||!['REVIEWED_RETENTION','REVIEWED_LEGAL_HOLD'].includes(e.basis)||!num(e.reviewAt)||e.reviewAt<=at||!id(e.evidenceRef))fail('APPROVAL_REQUIRED');seen.add(e.scope);return {scope:e.scope,basis:e.basis,reviewAt:e.reviewAt,evidenceRef:e.evidenceRef}}).sort((a,b)=>a.scope.localeCompare(b.scope));}
   if(['ERASURE','CORRECTION'].includes(a.requestType)){const b=resolveBarrier(caseId,t);if(!b||!same(b.target,t)||b.caseId!==caseId||b.fenced!==true||b.reconciled!==true||!Number.isSafeInteger(b.generation)||b.generation<2||b.kind!==(a.requestType==='ERASURE'?'FULL_PROCESSING_FENCE':'CORRECTION_HOLD'))fail('BARRIER_REQUIRED');plan.generation=b.generation;}
   return plan;
 };
 const getJob=jobId=>{if(!id(jobId))fail('INVALID_INPUT');const j=q(control,'SELECT * FROM rights_jobs WHERE job_id=?',jobId);if(!j)fail('NOT_FOUND_OR_FORBIDDEN');return j};
 const validate=(j,handle,at,role='OPERATOR')=>{if(at<j.created_at)fail('CLOCK_ROLLBACK');const t=target(JSON.parse(j.target)),p=principal(handle,t,role,at),plan=approval(j.case_id,j.version,t,at);if(hash(plan)!==j.plan_hash||json(plan)!==j.plan)fail('PLAN_CHANGED');return {t,p,plan}};
 const requireTargetRows=t=>{const b=q(beta,'SELECT * FROM fixture_accounts WHERE subject=?',t.subject);if(b&&b.account_id!==t.accountId)fail('TARGET_MISMATCH');if(t.accountId!==null){const x=q(beta,'SELECT * FROM fixture_accounts WHERE account_id=?',t.accountId);if(x&&x.subject!==t.subject)fail('TARGET_MISMATCH')}const mismatch=q(other,'SELECT 1 FROM fixture_records WHERE subject=? AND account_id IS NOT ?',t.subject,t.accountId);if(mismatch)fail('TARGET_MISMATCH');return b};
 const count=(scope,t)=>{const b=requireTargetRows(t);if(scope==='beta'){if(t.accountId===null)return 0;return Number(!!b)+['fixture_preferences','fixture_events','fixture_feedback'].reduce((n,table)=>n+q(beta,'SELECT COUNT(*) AS n FROM '+table+' WHERE account_id=?',t.accountId).n,0)}return q(other,'SELECT COUNT(*) AS n FROM fixture_records WHERE scope=? AND subject=? AND account_id IS ?',scope,t.subject,t.accountId).n};
 const prepare=(handle,input)=>tx(control,()=>{check();const at=now();if(!exact(input,['commandId','caseId','version','target'])||!id(input.commandId)||!id(input.caseId)||!Number.isSafeInteger(input.version)||input.version<1)fail('INVALID_INPUT');const t=target(input.target),p=principal(handle,t,'OPERATOR',at),plan=approval(input.caseId,input.version,t,at);requireTargetRows(t);
   const existing=q(control,'SELECT * FROM rights_commands WHERE command_id=?',input.commandId);
   if(existing){const j=getJob(existing.job_id);if(existing.actor_id!==p.id||j.case_id!==input.caseId||j.version!==input.version||!same(JSON.parse(j.target),t)||j.plan_hash!==hash(plan))fail('COMMAND_CONFLICT');return {jobId:j.job_id,steps:stepsFor(j.type)};}
   if(q(control,'SELECT 1 FROM rights_jobs WHERE case_id=?',input.caseId))fail('CASE_CONFLICT');const jobId=randomUUID();run(control,'INSERT INTO rights_jobs VALUES(?,?,?,?,?,?,?,?,?)',jobId,input.caseId,input.version,json(t),plan.type,json(plan),hash(plan),'PREPARED',at);run(control,'INSERT INTO rights_commands VALUES(?,?,?)',input.commandId,jobId,p.id);for(const scope of stepsFor(plan.type))run(control,'INSERT INTO rights_steps VALUES(?,?,?,0)',jobId,scope,'PENDING');return {jobId,steps:stepsFor(plan.type)};
 });
 const aad=(j,expiry)=>Buffer.from(json([authorityId,j.job_id,j.case_id,j.version,j.target,j.plan_hash,expiry]));
 const decrypt=(j,e)=>{const d=createDecipheriv('aes-256-gcm',key,Buffer.from(e.iv));d.setAAD(aad(j,e.expires_at));d.setAuthTag(Buffer.from(e.tag));return JSON.parse(Buffer.concat([d.update(Buffer.from(e.ciphertext)),d.final()]).toString('utf8'))};
 const exportPayload=(t,type)=>{const b=requireTargetRows(t);const supplied=b?{label:b.label,feedback:all(beta,'SELECT category FROM fixture_feedback WHERE account_id=? ORDER BY feedback_id',t.accountId).map(x=>x.category)}:null;const result={schema:'PDQ-03C-SYNTHETIC-v1',type,supplied};if(type==='ACCESS'){result.processing={purposes:['FIXTURE_PRODUCT','FIXTURE_SECURITY'],retention:'FIXTURE_POLICY_NOT_APPROVED',recipients:['FIXTURE_PROVIDER']};result.preferences=b?all(beta,'SELECT choice FROM fixture_preferences WHERE account_id=?',t.accountId):[];result.activities=b?all(beta,'SELECT category FROM fixture_events WHERE account_id=?',t.accountId):[];result.storeSummaries=all(other,'SELECT scope,label,restricted FROM fixture_records WHERE subject=? AND account_id IS ? ORDER BY scope',t.subject,t.accountId);result.omissions=['INTERNAL_SECRETS','THIRD_PARTY_DATA'];}if(supplied&&(!labels.has(supplied.label)||!supplied.feedback.every(x=>x==='DATA_QUALITY')))fail('EXPORT_REVIEW_REQUIRED');if(type==='ACCESS'&&(!result.preferences.every(x=>[0,1].includes(x.choice))||!result.activities.every(x=>x.category==='VIEW')||!result.storeSummaries.every(x=>scopes.includes(x.scope)&&x.scope!=='beta'&&labels.has(x.label)&&[0,1].includes(x.restricted))))fail('EXPORT_REVIEW_REQUIRED');return result;};
 const verifyEffect=(j,scope,t,plan,at)=>{
   if(j.type==='ERASURE'){const n=count(scope,t);if(n===0)return {outcome:'VERIFIED_REMOVED',n,evidence:null,review:null};const e=plan.exceptions.find(x=>x.scope===scope);if(e&&e.reviewAt>at&&q(other,'SELECT restricted FROM fixture_records WHERE scope=? AND subject=? AND account_id IS ?',scope,t.subject,t.accountId)?.restricted===1)return {outcome:'APPROVED_RESTRICTED_RESIDUAL',n,evidence:e.evidenceRef,review:e.reviewAt};return null;}
   if(j.type==='CORRECTION'){const b=requireTargetRows(t);const r=scope==='beta'?b:q(other,'SELECT label FROM fixture_records WHERE scope=? AND subject=? AND account_id IS ?',scope,t.subject,t.accountId);return r?.label===plan.newLabel?{outcome:'VERIFIED_CORRECTED',n:1,evidence:null,review:null}:null;}
   const e=q(control,'SELECT * FROM rights_exports WHERE job_id=?',j.job_id);if(!e||e.consumed||e.expires_at<=at||!e.ciphertext)return null;decrypt(j,e);return {outcome:'ENCRYPTED_EXPORT_PREPARED',n:1,evidence:null,review:null};
 };
 const effect=(j,scope,t,plan,at)=>{
   if(j.type==='ERASURE'){
     if(immutable.has(scope))fail('RESIDUAL_REVIEW_REQUIRED');
     if(scope==='beta')tx(beta,()=>{requireTargetRows(t);if(t.accountId===null)return;for(const table of ['fixture_events','fixture_feedback','fixture_preferences'])run(beta,'DELETE FROM '+table+' WHERE account_id=?',t.accountId);run(beta,'DELETE FROM fixture_accounts WHERE account_id=? AND subject=?',t.accountId,t.subject)});
     else tx(other,()=>{requireTargetRows(t);run(other,'DELETE FROM fixture_records WHERE scope=? AND subject=? AND account_id IS ?',scope,t.subject,t.accountId)});
   }else if(j.type==='CORRECTION'){
     if(scope==='beta')tx(beta,()=>{requireTargetRows(t);if(run(beta,'UPDATE fixture_accounts SET label=? WHERE subject=? AND account_id=? AND label=?',plan.newLabel,t.subject,t.accountId,plan.oldLabel).changes!==1)fail('CORRECTION_CONFLICT')});
     else tx(other,()=>{requireTargetRows(t);if(run(other,'UPDATE fixture_records SET label=? WHERE scope=? AND subject=? AND account_id IS ? AND label=?',plan.newLabel,scope,t.subject,t.accountId,plan.oldLabel).changes!==1)fail('CORRECTION_CONFLICT')});
   }else tx(control,()=>{if(q(control,'SELECT 1 FROM rights_exports WHERE job_id=?',j.job_id))fail('EXPORT_EXPIRED_OR_CONSUMED');const expiry=at+300000;if(!num(expiry))fail('CLOCK_INVALID');const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(aad(j,expiry));const payload=json(exportPayload(t,j.type));if(Buffer.byteLength(payload)>65536)fail('EXPORT_TOO_LARGE');const ciphertext=Buffer.concat([cipher.update(payload,'utf8'),cipher.final()]);run(control,'INSERT INTO rights_exports VALUES(?,?,?,?,?,0)',j.job_id,expiry,iv,cipher.getAuthTag(),ciphertext)});
 };
 const step=(handle,jobId,scope)=>{
   const prepared=tx(control,()=>{check();const j=getJob(jobId),at=now(),v=validate(j,handle,at);const list=stepsFor(j.type);if(!list.includes(scope)||!['PREPARED','EXECUTING','RETRY_REQUIRED'].includes(j.state))fail('INVALID_STEP');const before=list.slice(0,list.indexOf(scope));if(before.some(s=>!q(control,'SELECT 1 FROM rights_receipts WHERE job_id=? AND scope=?',jobId,s)))fail('STEP_ORDER');const receipt=q(control,'SELECT * FROM rights_receipts WHERE job_id=? AND scope=?',jobId,scope);if(receipt){const observed=verifyEffect(j,scope,v.t,v.plan,at);if(!observed||observed.outcome!==receipt.outcome||observed.n!==receipt.observed_count||observed.evidence!==receipt.evidence_ref||observed.review!==receipt.review_at)fail('RECEIPT_MISMATCH');return {receipt};}run(control,"UPDATE rights_steps SET state='INTENT',attempts=attempts+1 WHERE job_id=? AND scope=?",jobId,scope);run(control,"UPDATE rights_jobs SET state='EXECUTING' WHERE job_id=?",jobId);return {j,...v};});
   if(prepared.receipt)return prepared.receipt;
   try{const j=prepared.j;check();const at=now(),{t,plan}=validate(j,handle,at);let result=verifyEffect(j,scope,t,plan,at);if(!result){fault(scope,'before');const fresh=validate(getJob(jobId),handle,now());effect(j,scope,fresh.t,fresh.plan,now());fault(scope,'after');result=verifyEffect(j,scope,t,plan,now());}if(!result)fail('EFFECT_NOT_VERIFIED');
     return tx(control,()=>{const current=getJob(jobId),at=now(),fresh=validate(current,handle,at);const readback=verifyEffect(current,scope,fresh.t,fresh.plan,at);if(!readback)fail('EFFECT_NOT_VERIFIED');const prior=q(control,'SELECT * FROM rights_receipts WHERE job_id=? AND scope=?',jobId,scope);if(prior)return prior;run(control,'INSERT INTO rights_receipts VALUES(?,?,?,?,?,?,?,?)',jobId,scope,randomUUID(),readback.outcome,readback.n,readback.evidence,readback.review,at);run(control,"UPDATE rights_steps SET state='VERIFIED' WHERE job_id=? AND scope=?",jobId,scope);return q(control,'SELECT * FROM rights_receipts WHERE job_id=? AND scope=?',jobId,scope)});
   }catch(e){tx(control,()=>{run(control,"UPDATE rights_steps SET state='RETRY_REQUIRED' WHERE job_id=? AND scope=? AND state<>'VERIFIED'",jobId,scope);run(control,"UPDATE rights_jobs SET state='RETRY_REQUIRED' WHERE job_id=? AND state='EXECUTING'",jobId)});throw e;}
 };
 const finish=(handle,jobId)=>tx(control,()=>{check();const j=getJob(jobId),at=now(),{t,plan}=validate(j,handle,at);let residual=false;for(const scope of stepsFor(j.type)){const r=q(control,'SELECT * FROM rights_receipts WHERE job_id=? AND scope=?',jobId,scope),v=verifyEffect(j,scope,t,plan,at);if(!r||!v||r.outcome!==v.outcome||r.observed_count!==v.n||r.evidence_ref!==v.evidence||r.review_at!==v.review)fail('COMPLETION_BLOCKED');if(v.outcome==='APPROVED_RESTRICTED_RESIDUAL')residual=true;}
   const state=['ACCESS','PORTABILITY'].includes(j.type)?'EXPORT_READY':residual?'VERIFIED_WITH_RESTRICTIONS':'VERIFIED_EFFECTS';run(control,'UPDATE rights_jobs SET state=? WHERE job_id=?',state,jobId);return {state,responsePending:true};});
 const redeem=(handle,jobId)=>tx(control,()=>{check();const j=getJob(jobId),at=now();validate(j,handle,at,'SUBJECT');const e=q(control,'SELECT * FROM rights_exports WHERE job_id=?',jobId);if(j.state!=='EXPORT_READY'||!e||e.consumed||e.expires_at<=at||!e.ciphertext)fail('EXPORT_UNAVAILABLE');const result=decrypt(j,e);run(control,'UPDATE rights_exports SET consumed=1,iv=NULL,tag=NULL,ciphertext=NULL WHERE job_id=?',jobId);run(control,"UPDATE rights_jobs SET state='EXPORT_CONSUMED' WHERE job_id=?",jobId);return result});
 const status=(handle,jobId)=>tx(control,()=>{check();const j=getJob(jobId);const t=target(JSON.parse(j.target));principal(handle,t,'OPERATOR',now());return {state:j.state,responsePending:true,steps:all(control,'SELECT scope,state,attempts FROM rights_steps WHERE job_id=? ORDER BY scope',jobId),receipts:all(control,'SELECT scope,receipt_id,outcome,observed_count,evidence_ref,review_at,at FROM rights_receipts WHERE job_id=? ORDER BY scope',jobId)}});
 check();return Object.freeze({prepare,step,finish,redeem,status});
}
