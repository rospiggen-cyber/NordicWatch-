// PDQ-03A LOCAL SYNTHETIC CANDIDATE. Node SQLite only; never bind to a live database.
// No Gateway route, provider adapter, privacy fence, retention purge or deletion executor.
import {createHmac,randomUUID,timingSafeEqual} from 'node:crypto';

const ENV='synthetic';
const TYPES=new Set(['ACCESS','PORTABILITY','CORRECTION','RESTRICTION','OBJECTION','ERASURE','WITHDRAWAL']);
const ROLES=new Set(['INTAKE','VERIFIER','REVIEWER','OWNER_ADMIN']);
const TARGET_ROLES=new Set(['BETA_USER','PROVIDER_ONLY','OWNER_ADMIN']);
const OPS={VERIFY:'VERIFIER',START_REVIEW:'REVIEWER',APPROVE:'OWNER_ADMIN',DENY:'OWNER_ADMIN',EXTEND:'OWNER_ADMIN',CANCEL:'OWNER_ADMIN',ACK_DENIAL:'OWNER_ADMIN'};
const CLOSED=new Set(['DENIED_NOTIFIED']);
const ZERO='0'.repeat(64);
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const HEX=/^[0-9a-f]{64}$/;
export class PrivacyCaseError extends Error{constructor(code){super(code);this.code=code;}}
const fail=code=>{throw new PrivacyCaseError(code)};
const validId=x=>typeof x==='string'&&UUID.test(x);
const ms=x=>Number.isSafeInteger(x)&&x>=0&&x<=8640000000000000;
const exact=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k));
const assertId=x=>{if(!validId(x))fail('INVALID_INPUT');return x};
const compare=(a,b)=>typeof a==='string'&&typeof b==='string'&&HEX.test(a)&&HEX.test(b)&&timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
const canonical=o=>JSON.stringify(o,Object.keys(o).sort());
const fields=['case_id','target_ref','request_type','state','version','received_at','initial_due_at','due_at','max_due_at','updated_at','verified_by','reviewed_by','decided_by','policy_ref','extended','notice_ref'];
const caseData=r=>Object.fromEntries(fields.map(k=>[k,r[k]]));
const receipt=r=>({sequence:r.seq,caseId:r.case_id,operation:r.operation,version:r.case_version,state:r.case_state,occurredAt:r.occurred_at,evidenceRef:r.evidence_ref,reasonCode:r.reason_code});
const tables=['privacy_candidate_meta','privacy_cases','privacy_journal'];
const ddl=`
CREATE TABLE privacy_candidate_meta(marker TEXT PRIMARY KEY CHECK(marker='PDQ-03A-SYNTHETIC-v1'));
INSERT INTO privacy_candidate_meta VALUES('PDQ-03A-SYNTHETIC-v1');
CREATE TABLE privacy_cases(
 case_id TEXT PRIMARY KEY, target_ref TEXT NOT NULL, request_type TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('RECEIVED','VERIFIED','REVIEW','APPROVED','DENIED','DENIED_NOTIFIED','CANCELLED')),
 version INTEGER NOT NULL CHECK(version>=1), received_at INTEGER NOT NULL,
 initial_due_at INTEGER NOT NULL, due_at INTEGER NOT NULL, max_due_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
 verified_by TEXT, reviewed_by TEXT, decided_by TEXT, policy_ref TEXT, extended INTEGER NOT NULL CHECK(extended IN(0,1)), notice_ref TEXT,
 CHECK(received_at<initial_due_at AND initial_due_at<=due_at AND due_at<=max_due_at AND updated_at>=received_at)
);
CREATE TABLE privacy_journal(
 seq INTEGER PRIMARY KEY CHECK(seq>=1), command_id TEXT NOT NULL UNIQUE,
 case_id TEXT NOT NULL REFERENCES privacy_cases(case_id), actor_ref TEXT NOT NULL,
 operation TEXT NOT NULL, case_version INTEGER NOT NULL, case_state TEXT NOT NULL,
 occurred_at INTEGER NOT NULL, evidence_ref TEXT, reason_code TEXT, request_mac TEXT NOT NULL, row_mac TEXT NOT NULL,
 prev_mac TEXT NOT NULL, mac TEXT NOT NULL, UNIQUE(case_id,case_version)
);
CREATE TRIGGER privacy_journal_no_update BEFORE UPDATE ON privacy_journal BEGIN SELECT RAISE(ABORT,'journal_immutable'); END;
CREATE TRIGGER privacy_journal_no_delete BEFORE DELETE ON privacy_journal BEGIN SELECT RAISE(ABORT,'journal_immutable'); END;
`;
export function openPrivacyCandidate({db,environment,clock,resolveActor,resolveTarget,journalKey,checkpoint=null}){
 if(environment!==ENV||!db||typeof clock!=='function'||typeof resolveActor!=='function'||typeof resolveTarget!=='function'||!Buffer.isBuffer(journalKey)||journalKey.length!==32)fail('SYNTHETIC_CONFIGURATION_REQUIRED');
 const key=Buffer.from(journalKey);
 const mac=(purpose,data)=>createHmac('sha256',key).update(purpose+'\n'+canonical(data)).digest('hex');
 const q=(sql,...params)=>db.prepare(sql).get(...params);
 const all=(sql,...params)=>db.prepare(sql).all(...params);
 const tx=work=>{db.exec('BEGIN IMMEDIATE');try{let result=work();db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}};
 const now=()=>{let t=clock();if(!ms(t))fail('CLOCK_INVALID');return t};
 const schema=()=>all("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").map(r=>r.name);
 // Only a new empty synthetic database or this exact candidate schema may be opened.
 tx(()=>{const existing=schema();if(existing.length===0){if(checkpoint!==null)fail('JOURNAL_INTEGRITY');db.exec(ddl)}else {if(JSON.stringify(existing)!==JSON.stringify(tables)||q('SELECT marker FROM privacy_candidate_meta')?.marker!=='PDQ-03A-SYNTHETIC-v1')fail('SYNTHETIC_CONFIGURATION_REQUIRED');if(checkpoint===null)fail('CHECKPOINT_REQUIRED')}});
 db.exec('PRAGMA foreign_keys=ON');
 const getRow=id=>q('SELECT * FROM privacy_cases WHERE case_id=?',id);
 const recordData=r=>({seq:r.seq,command_id:r.command_id,case_id:r.case_id,actor_ref:r.actor_ref,operation:r.operation,case_version:r.case_version,case_state:r.case_state,occurred_at:r.occurred_at,evidence_ref:r.evidence_ref,reason_code:r.reason_code,request_mac:r.request_mac,row_mac:r.row_mac,prev_mac:r.prev_mac});
 const checkJournal=(anchor=checkpoint)=>{
   let prev=ZERO,seq=0,lastAt=0;const latest=new Map();let anchored=anchor===null;
   if(anchor!==null&&(!exact(anchor,['sequence','mac'])||!Number.isSafeInteger(anchor.sequence)||anchor.sequence<0||!HEX.test(anchor.mac)))fail('JOURNAL_INTEGRITY');
   if(anchor?.sequence===0&&anchor.mac===ZERO)anchored=true;
   for(const r of all('SELECT * FROM privacy_journal ORDER BY seq')){
     const earlier=latest.get(r.case_id);
     if(r.seq!==seq+1||!ms(r.occurred_at)||r.occurred_at<lastAt||r.case_version!==(earlier?.case_version??0)+1||!compare(r.prev_mac,prev)||!compare(r.mac,mac('journal',recordData(r))))fail('JOURNAL_INTEGRITY');
     seq=r.seq;prev=r.mac;lastAt=r.occurred_at;latest.set(r.case_id,r);
     if(anchor?.sequence===seq&&compare(anchor.mac,prev))anchored=true;
   }
   const rows=all('SELECT * FROM privacy_cases');
   if(!anchored||rows.length!==latest.size||rows.some(r=>{const e=latest.get(r.case_id);return !e||e.case_version!==r.version||e.case_state!==r.state||!compare(e.row_mac,mac('case',caseData(r)))}))fail('JOURNAL_INTEGRITY');
   return {sequence:seq,mac:prev,lastAt};
 };
 tx(()=>checkJournal());
 const actor=(handle,targetRef,needed,at)=>{
   const a=resolveActor(handle),t=resolveTarget(targetRef);
   if(!a||a.environment!==ENV||!validId(a.id)||!ROLES.has(a.role)||!Array.isArray(a.targetRefs)||!a.targetRefs.includes(targetRef)||!t||t.environment!==ENV||t.ref!==targetRef||!TARGET_ROLES.has(t.role)||(needed&&a.role!==needed))fail('NOT_FOUND_OR_FORBIDDEN');
   if(needed==='OWNER_ADMIN'&&(a.freshMfa!==true||!ms(a.mfaAt)||a.mfaAt>at||at-a.mfaAt>300000))fail('FRESH_PROOF_REQUIRED');
   return {a,t};
 };
 const append=(head,commandId,actorId,op,input,row,at)=>{
   const r={seq:head.sequence+1,command_id:commandId,case_id:row.case_id,actor_ref:actorId,operation:op,case_version:row.version,case_state:row.state,occurred_at:at,evidence_ref:input.verificationRef??input.reviewRef??input.decisionRef??input.noticeRef??null,reason_code:input.reason??null,request_mac:mac('request',input),row_mac:mac('case',caseData(row)),prev_mac:head.mac};
   r.mac=mac('journal',recordData(r));db.prepare('INSERT INTO privacy_journal VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(...Object.values(r));return receipt(r);
 };
 const retry=(prior,a,op,input)=>{
   if(!prior)return null;
   if(prior.actor_ref!==a.id||prior.operation!==op||!compare(prior.request_mac,mac('request',input)))fail('COMMAND_CONFLICT');
   return receipt(prior);
 };
 const onboard=(handle,input)=>{
   if(!exact(input,['commandId','targetRef','requestType','dueAt','maxDueAt'])||!TYPES.has(input.requestType))fail('INVALID_INPUT');
   assertId(input.commandId);assertId(input.targetRef);
   return tx(()=>{
     const at=now(),head=checkJournal();if(at<head.lastAt)fail('CLOCK_ROLLBACK');
     const {a}=actor(handle,input.targetRef,'INTAKE',at);
     const previous=retry(q('SELECT * FROM privacy_journal WHERE command_id=?',input.commandId),a,'INTAKE',input);if(previous)return previous;
     if(!ms(input.dueAt)||!ms(input.maxDueAt)||input.dueAt<=at||input.maxDueAt<input.dueAt)fail('INVALID_DEADLINE');
     const row={case_id:randomUUID(),target_ref:input.targetRef,request_type:input.requestType,state:'RECEIVED',version:1,received_at:at,initial_due_at:input.dueAt,due_at:input.dueAt,max_due_at:input.maxDueAt,updated_at:at,verified_by:null,reviewed_by:null,decided_by:null,policy_ref:null,extended:0,notice_ref:null};
     db.prepare('INSERT INTO privacy_cases VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(...fields.map(k=>row[k]));return append(head,input.commandId,a.id,'INTAKE',input,row,at);
   });
 };
 const command=(handle,input)=>{
   const op=input?.operation;
   const extras=op==='EXTEND'?['newDueAt','reason','noticeRef']:op==='APPROVE'||op==='DENY'?['policyRef','decisionRef']:op==='ACK_DENIAL'?['noticeRef']:op==='VERIFY'?['verificationRef']:op==='START_REVIEW'?['reviewRef']:op==='CANCEL'?['reason']:[];
   if(!Object.hasOwn(OPS,op)||!exact(input,['commandId','caseId','expectedVersion','operation',...extras])||!Number.isSafeInteger(input.expectedVersion)||input.expectedVersion<1)fail('INVALID_INPUT');
   assertId(input.commandId);assertId(input.caseId);
   if(extras.includes('policyRef'))assertId(input.policyRef);
   if(extras.includes('noticeRef'))assertId(input.noticeRef);
   for(const k of ['verificationRef','reviewRef','decisionRef'])if(extras.includes(k))assertId(input[k]);
   if(op==='CANCEL'&&!['REQUEST_WITHDRAWN','DUPLICATE_CASE','ADMINISTRATIVE_ERROR'].includes(input.reason))fail('INVALID_INPUT');
   return tx(()=>{
     const at=now(),head=checkJournal();if(at<head.lastAt)fail('CLOCK_ROLLBACK');
     const old=getRow(input.caseId);if(!old)fail('NOT_FOUND_OR_FORBIDDEN');
     const {a,t}=actor(handle,old.target_ref,OPS[op],at);
     const previous=retry(q('SELECT * FROM privacy_journal WHERE command_id=?',input.commandId),a,op,input);if(previous)return previous;
     if(old.version!==input.expectedVersion)fail('VERSION_CONFLICT');
     const row={...old,updated_at:at,version:old.version+1};
     if(op==='VERIFY'&&old.state==='RECEIVED'){row.state='VERIFIED';row.verified_by=a.id}
     else if(op==='START_REVIEW'&&old.state==='VERIFIED'&&a.id!==old.verified_by){row.state='REVIEW';row.reviewed_by=a.id}
     else if(['APPROVE','DENY'].includes(op)&&old.state==='REVIEW'&&a.id!==old.verified_by&&a.id!==old.reviewed_by){
       if(t.role==='OWNER_ADMIN')fail('PRIVILEGED_MANUAL_REVIEW_REQUIRED');
       row.state=op==='APPROVE'?'APPROVED':'DENIED';row.decided_by=a.id;row.policy_ref=input.policyRef;
     }else if(op==='EXTEND'&&['RECEIVED','VERIFIED','REVIEW','APPROVED'].includes(old.state)){
       if(old.extended||at>=old.initial_due_at||!ms(input.newDueAt)||input.newDueAt<=old.due_at||input.newDueAt>old.max_due_at||!['COMPLEXITY','REQUEST_VOLUME'].includes(input.reason))fail('INVALID_DEADLINE');
       row.due_at=input.newDueAt;row.extended=1;row.notice_ref=input.noticeRef;
     }else if(op==='CANCEL'&&['RECEIVED','VERIFIED','REVIEW','APPROVED'].includes(old.state)){row.state='CANCELLED'}
     else if(op==='ACK_DENIAL'&&old.state==='DENIED'){row.state='DENIED_NOTIFIED';row.notice_ref=input.noticeRef}
     else fail('INVALID_TRANSITION');
     const change=db.prepare('UPDATE privacy_cases SET '+fields.slice(1).map(k=>k+'=?').join(',')+' WHERE case_id=? AND version=?').run(...fields.slice(1).map(k=>row[k]),old.case_id,input.expectedVersion);
     if(Number(change.changes)!==1)fail('VERSION_CONFLICT');
     return append(head,input.commandId,a.id,op,input,row,at);
   });
 };
 const read=(handle,id)=>tx(()=>{
   assertId(id);const at=now();if(at<checkJournal().lastAt)fail('CLOCK_ROLLBACK');const r=getRow(id);if(!r)fail('NOT_FOUND_OR_FORBIDDEN');actor(handle,r.target_ref,null,at);
   // No target/actor refs or evidence payload in the returned case status.
   return {caseId:r.case_id,requestType:r.request_type,state:r.state,version:r.version,receivedAt:r.received_at,dueAt:r.due_at,extended:r.extended===1,responsePending:!CLOSED.has(r.state),dueReached:!CLOSED.has(r.state)&&at>=r.due_at};
 });
 const history=(handle,id)=>tx(()=>{assertId(id);const at=now();checkJournal();const r=getRow(id);if(!r)fail('NOT_FOUND_OR_FORBIDDEN');actor(handle,r.target_ref,'OWNER_ADMIN',at);return all('SELECT * FROM privacy_journal WHERE case_id=? ORDER BY seq',id).map(receipt)});
 return Object.freeze({onboard,command,read,history,verifyCheckpoint:anchor=>tx(()=>{const h=checkJournal();if(anchor!==undefined&&anchor!==null)checkJournal(anchor);return {sequence:h.sequence,mac:h.mac}})});
}
