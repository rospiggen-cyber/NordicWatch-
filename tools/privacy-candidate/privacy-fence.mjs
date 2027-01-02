// PDQ-03B: isolated Node SQLite candidate. No runtime bindings, provider APIs or live data.
import {randomUUID} from 'node:crypto';
const ENV='synthetic', ISSUER='https://identity.example.test/';
const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const id=x=>typeof x==='string'&&ID.test(x);
const time=x=>Number.isSafeInteger(x)&&x>=0;
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const targetKeys=['environment','issuer','subject','accountId'];
const targetOk=x=>exact(x,targetKeys)&&x.environment===ENV&&x.issuer===ISSUER&&id(x.subject)&&(x.accountId===null||id(x.accountId));
const same=(a,b)=>targetOk(a)&&targetOk(b)&&targetKeys.every(k=>a[k]===b[k]);
const ops=new Set(['ACCOUNT','PRODUCT','PREFERENCE','ANALYTICS','FEEDBACK','SURVEY','EXPORT','JOB','ENTITLEMENT']);
const fail=code=>{throw Object.assign(new Error(code),{code})};
const q=(db,sql,...p)=>db.prepare(sql).get(...p);
const run=(db,sql,...p)=>db.prepare(sql).run(...p);
const tx=(db,fn)=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}};
const tables=db=>db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(r=>r.name).join(',');
const empty=db=>tables(db)===''&&q(db,"SELECT COUNT(*) AS n FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'").n===0;
const A='fence_authority,fence_commands,fence_meta';
const L='fence_local,fence_local_meta,fence_sessions,fence_work';
const authorityDDL=`CREATE TABLE fence_meta(id TEXT PRIMARY KEY,marker TEXT NOT NULL,cap INTEGER NOT NULL);
CREATE TABLE fence_authority(subject TEXT PRIMARY KEY,account_id TEXT UNIQUE,role TEXT NOT NULL,generation INTEGER NOT NULL CHECK(generation>=1),fenced INTEGER NOT NULL CHECK(fenced IN(0,1)),case_id TEXT,last_at INTEGER NOT NULL);
CREATE TABLE fence_commands(command_id TEXT PRIMARY KEY,subject TEXT NOT NULL,case_id TEXT NOT NULL,case_version INTEGER NOT NULL,actor_id TEXT NOT NULL,generation INTEGER NOT NULL,at INTEGER NOT NULL);
CREATE TRIGGER fence_commands_append_only_update BEFORE UPDATE ON fence_commands BEGIN SELECT RAISE(ABORT,'immutable'); END;
CREATE TRIGGER fence_commands_append_only_delete BEFORE DELETE ON fence_commands BEGIN SELECT RAISE(ABORT,'immutable'); END;`;
const localDDL=`CREATE TABLE fence_local_meta(authority_id TEXT PRIMARY KEY,marker TEXT NOT NULL);
CREATE TABLE fence_local(subject TEXT PRIMARY KEY,account_id TEXT UNIQUE,generation INTEGER NOT NULL,fenced INTEGER NOT NULL,entitled INTEGER NOT NULL);
CREATE TABLE fence_sessions(session_id TEXT PRIMARY KEY,subject TEXT NOT NULL,generation INTEGER NOT NULL,issued_at INTEGER NOT NULL,expires_at INTEGER NOT NULL);
CREATE TABLE fence_work(work_id TEXT PRIMARY KEY,subject TEXT NOT NULL,generation INTEGER NOT NULL,operation TEXT NOT NULL);`;
// Initialize only explicitly supplied empty databases and synthetic fixtures. A partial init is not recoverable by automatic reuse.
export function initializeFence({authority,local,environment,subjects,cap}){
 if(environment!==ENV||!authority||!local||authority===local||!Array.isArray(subjects)||!Number.isSafeInteger(cap)||cap<subjects.filter(s=>s.entitled===true).length||cap<0||!empty(authority)||!empty(local))fail('SYNTHETIC_CONFIGURATION_REQUIRED');
 for(const s of subjects)if(!exact(s,['target','role','entitled'])||!targetOk(s.target)||!['BETA_USER','PROVIDER_ONLY','OWNER_ADMIN'].includes(s.role)||typeof s.entitled!=='boolean'||(s.role==='PROVIDER_ONLY')!==(s.target.accountId===null)||(s.entitled&&s.target.accountId===null))fail('INVALID_FIXTURE');
 const authorityId=randomUUID();
 tx(authority,()=>{authority.exec(authorityDDL);run(authority,'INSERT INTO fence_meta VALUES(?,?,?)',authorityId,'PDQ-03B-A',cap);for(const s of subjects)run(authority,'INSERT INTO fence_authority VALUES(?,?,?,1,0,NULL,0)',s.target.subject,s.target.accountId,s.role)});
 tx(local,()=>{local.exec(localDDL);run(local,'INSERT INTO fence_local_meta VALUES(?,?)',authorityId,'PDQ-03B-L');for(const s of subjects)run(local,'INSERT INTO fence_local VALUES(?,?,1,0,?)',s.target.subject,s.target.accountId,Number(s.entitled))});
 return authorityId;
}
export function openFence({authority,local,environment,authorityId,clock,resolvePrincipal,resolveApproval,authorityAvailable=()=>true}){
 if(environment!==ENV||!authority||!local||authority===local||!id(authorityId)||[clock,resolvePrincipal,resolveApproval,authorityAvailable].some(f=>typeof f!=='function'))fail('SYNTHETIC_CONFIGURATION_REQUIRED');
 const checkA=()=>{if(authorityAvailable()!==true||tables(authority)!==A||q(authority,'SELECT * FROM fence_meta')?.id!==authorityId||q(authority,'SELECT * FROM fence_meta')?.marker!=='PDQ-03B-A')fail('AUTHORITY_UNAVAILABLE')};
 const checkL=()=>{if(tables(local)!==L||q(local,'SELECT * FROM fence_local_meta')?.authority_id!==authorityId||q(local,'SELECT * FROM fence_local_meta')?.marker!=='PDQ-03B-L')fail('LOCAL_UNAVAILABLE')};
 const now=()=>{const t=clock();if(!time(t))fail('CLOCK_INVALID');return t};
 // All access/mutation holds the same authority write lock until local commit. No await/callback or network in the critical section except trusted synchronous fixture resolvers.
 const locked=fn=>{if(authorityAvailable()!==true)fail('AUTHORITY_UNAVAILABLE');return tx(authority,()=>{checkA();return fn(now())})};
 const row=target=>{if(!targetOk(target))fail('NOT_FOUND_OR_FORBIDDEN');const a=q(authority,'SELECT * FROM fence_authority WHERE subject=?',target.subject);if(!a||a.account_id!==target.accountId||!Number.isSafeInteger(a.generation)||a.generation<1||![0,1].includes(a.fenced))fail('NOT_FOUND_OR_FORBIDDEN');return a};
 const principal=(handle,role)=>{const p=resolvePrincipal(handle);if(!p||p.role!==role||!id(p.id)||!targetOk(p.target))fail('NOT_FOUND_OR_FORBIDDEN');return p};
 const operator=(handle,target,at)=>{const p=principal(handle,'OWNER_ADMIN');const own=row(p.target);if(own.role!=='OWNER_ADMIN'||own.fenced||!Array.isArray(p.scope)||!p.scope.some(x=>same(x,target))||p.freshMfa!==true||!time(p.mfaAt)||p.mfaAt>at||at-p.mfaAt>300000)fail('NOT_FOUND_OR_FORBIDDEN');return p};
 const active=(target,at)=>{const a=row(target);if(at<a.last_at)fail('CLOCK_ROLLBACK');if(a.fenced)fail('PRIVACY_FENCED');return a};
 const localActive=(target,a)=>{checkL();const l=q(local,'SELECT * FROM fence_local WHERE subject=?',target.subject);if(!l||l.account_id!==target.accountId||l.generation!==a.generation||l.fenced!==0)fail('LOCAL_NOT_RECONCILED');return l};
 const subject=(handle)=>principal(handle,'SUBJECT').target;
 const inputOk=x=>exact(x,['commandId','caseId','caseVersion','target'])&&id(x.commandId)&&id(x.caseId)&&Number.isSafeInteger(x.caseVersion)&&x.caseVersion>0&&targetOk(x.target);
 const install=(handle,input)=>{
   if(!inputOk(input))fail('INVALID_INPUT');
   // Durable authority intent is committed first. A local failure cannot reopen access.
   const receipt=locked(at=>{const a=row(input.target),p=operator(handle,input.target,at);if(a.role==='OWNER_ADMIN')fail('PRIVILEGED_MANUAL_REVIEW_REQUIRED');if(at<a.last_at)fail('CLOCK_ROLLBACK');
     const prior=q(authority,'SELECT * FROM fence_commands WHERE command_id=?',input.commandId);
     if(prior){if(prior.subject!==input.target.subject||prior.case_id!==input.caseId||prior.case_version!==input.caseVersion||prior.actor_id!==p.id)fail('COMMAND_CONFLICT');if(a.fenced!==1||a.generation!==prior.generation||a.case_id!==prior.case_id)fail('AUTHORITY_INCONSISTENT');return {generation:prior.generation,caseId:prior.case_id};}
     const decision=resolveApproval(input.caseId);
     if(!decision||decision.state!=='APPROVED'||decision.version!==input.caseVersion||!same(decision.target,input.target)||!['ERASURE','RESTRICTION'].includes(decision.requestType)||decision.scope!=='FULL_PROCESSING_FENCE')fail('APPROVAL_REQUIRED');
     if(a.fenced||a.generation>=Number.MAX_SAFE_INTEGER)fail('VERSION_CONFLICT');const generation=a.generation+1;
     if(run(authority,'UPDATE fence_authority SET fenced=1,generation=?,case_id=?,last_at=? WHERE subject=? AND generation=? AND fenced=0',generation,input.caseId,at,a.subject,a.generation).changes!==1)fail('VERSION_CONFLICT');
     run(authority,'INSERT INTO fence_commands VALUES(?,?,?,?,?,?,?)',input.commandId,a.subject,input.caseId,input.caseVersion,p.id,generation,at);return {generation,caseId:input.caseId};
   });
   return locked(at=>{operator(handle,input.target,at);const a=row(input.target);if(a.fenced!==1||a.generation!==receipt.generation||a.case_id!==receipt.caseId||at<a.last_at)fail('AUTHORITY_INCONSISTENT');
     return tx(local,()=>{checkL();const l=q(local,'SELECT * FROM fence_local WHERE subject=?',a.subject);if(!l||l.account_id!==a.account_id||l.generation>a.generation)fail('LOCAL_NOT_RECONCILED');
       run(local,'UPDATE fence_local SET generation=?,fenced=1,entitled=0 WHERE subject=?',a.generation,a.subject);
       const revoked=run(local,'DELETE FROM fence_sessions WHERE subject=?',a.subject).changes;
       return {...receipt,state:'FENCED',revokedSessions:revoked};});
   });
 };
 // A callback must resolve a fresh verified principal after provider exchange. No subject inferred from a pending flow.
 const issueSession=(handle)=>locked(at=>{const target=subject(handle),a=active(target,at);return tx(local,()=>{localActive(target,a);if(!Number.isSafeInteger(at+1800000))fail('CLOCK_INVALID');const sessionId=randomUUID();run(local,'INSERT INTO fence_sessions VALUES(?,?,?,?,?)',sessionId,a.subject,a.generation,at,at+1800000);return sessionId})});
 const session=(target,a,sessionId,at)=>{if(!id(sessionId))fail('SIGN_IN_REQUIRED');const s=q(local,'SELECT * FROM fence_sessions WHERE session_id=?',sessionId);if(!s||s.subject!==target.subject||s.generation!==a.generation||at<s.issued_at||s.expires_at<=at)fail('SIGN_IN_REQUIRED')};
 const use=(handle,sessionId,operation)=>locked(at=>{if(!ops.has(operation))fail('INVALID_INPUT');const target=subject(handle),a=active(target,at);return tx(local,()=>{const l=localActive(target,a);session(target,a,sessionId,at);if(!l.entitled)fail('ACTIVATION_REQUIRED');const workId=randomUUID();run(local,'INSERT INTO fence_work VALUES(?,?,?,?)',workId,a.subject,a.generation,operation);return {workId,generation:a.generation}})});
 const resume=(handle,sessionId,workId)=>locked(at=>{if(!id(workId))fail('INVALID_INPUT');const target=subject(handle),a=active(target,at);return tx(local,()=>{const l=localActive(target,a);session(target,a,sessionId,at);const w=q(local,'SELECT * FROM fence_work WHERE work_id=?',workId);if(!l.entitled||!w||w.subject!==a.subject||w.generation!==a.generation)fail('STALE_WORK');return {allowed:true,generation:a.generation}})});
 // No automatic provisioning or entitlement regrant in this phase, even when an unknown/new provider subject appears.
 const activate=(handle,sessionId)=>locked(at=>{const target=subject(handle),a=active(target,at);return tx(local,()=>{const l=localActive(target,a);session(target,a,sessionId,at);if(!l.entitled)fail('REGISTRATION_CLOSED');return {alreadyEntitled:true,generation:a.generation}})});
 const status=(handle,target)=>locked(at=>{operator(handle,target,at);const a=row(target);checkL();const l=q(local,'SELECT * FROM fence_local WHERE subject=?',a.subject);return {generation:a.generation,fenced:a.fenced===1,reconciled:!!l&&l.account_id===a.account_id&&l.generation===a.generation&&l.fenced===a.fenced&&(!a.fenced||l.entitled===0)&&(!a.fenced||!q(local,'SELECT 1 FROM fence_sessions WHERE subject=?',a.subject)),cap:q(authority,'SELECT cap FROM fence_meta').cap}});
 locked(()=>{checkL()});return Object.freeze({install,issueSession,use,resume,activate,status});
}
