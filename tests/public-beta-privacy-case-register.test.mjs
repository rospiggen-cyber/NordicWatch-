// Synthetic isolated candidate tests; no network or deployed environment.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID,randomBytes} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openPrivacyCandidate} from '../tools/privacy-candidate/case-register.mjs';

const base=Date.parse('2027-01-01T10:00:00Z'),day=86400000;
const id=()=>randomUUID();
const has=code=>e=>e?.code===code;
function fixture(t,db=new DatabaseSync(':memory:'),autoClose=true){
 if(autoClose)t.after(()=>db.close());
 const a=id(),b=id(),owner=id(),provider=id(),scopes=[a,b,owner,provider];
 let at=base;
 const actors=new Map(['INTAKE','VERIFIER','REVIEWER','OWNER_ADMIN'].map(role=>[role,{id:id(),role,environment:'synthetic',targetRefs:[...scopes],freshMfa:true,mfaAt:base}]));
 actors.set('outsider',{id:id(),role:'INTAKE',environment:'synthetic',targetRefs:[]});
 const targets=new Map(scopes.map(ref=>[ref,{ref,environment:'synthetic',role:ref===owner?'OWNER_ADMIN':ref===provider?'PROVIDER_ONLY':'BETA_USER'}]));
 const config={db,environment:'synthetic',clock:()=>at,resolveActor:x=>actors.get(x),resolveTarget:x=>targets.get(x),journalKey:randomBytes(32)};
 const register=openPrivacyCandidate(config);
 const intake=(targetRef=a,requestType='ERASURE')=>({commandId:id(),targetRef,requestType,dueAt:base+31*day,maxDueAt:base+90*day});
 const create=(targetRef=a,requestType='ERASURE')=>register.onboard('INTAKE',intake(targetRef,requestType));
 const cmd=(c,operation,extra={})=>({caseId:c.caseId,expectedVersion:c.version,operation,commandId:id(),...extra});
 const verify=c=>register.command('VERIFIER',cmd(c,'VERIFY',{verificationRef:id()}));
 const review=c=>register.command('REVIEWER',cmd(c,'START_REVIEW',{reviewRef:id()}));
 const approve=c=>register.command('OWNER_ADMIN',cmd(c,'APPROVE',{decisionRef:id(),policyRef:id()}));
 return {db,a,b,owner,provider,actors,targets,config,register,intake,create,cmd,verify,review,approve,at:x=>at=x};
}
test('PDQ-A01 isolated schema guard rejects production scope and unrelated database',t=>{
 const f=fixture(t);
 assert.throws(()=>openPrivacyCandidate({...f.config,environment:'production'}),has('SYNTHETIC_CONFIGURATION_REQUIRED'));
 const foreign=new DatabaseSync(':memory:');t.after(()=>foreign.close());foreign.exec('CREATE TABLE accounts(id TEXT)');
 assert.throws(()=>openPrivacyCandidate({...f.config,db:foreign}),has('SYNTHETIC_CONFIGURATION_REQUIRED'));
 assert.deepEqual(foreign.prepare("SELECT name FROM sqlite_schema WHERE type='table'").all().map(r=>r.name),['accounts']);
});
test('PDQ-A02 unique cases, supported rights types, explicit manually supplied deadlines and no raw data',t=>{
 const f=fixture(t);
 const types=['ACCESS','PORTABILITY','CORRECTION','RESTRICTION','OBJECTION','ERASURE','WITHDRAWAL'];
 const receipts=types.map(type=>f.create(f.a,type));assert.equal(new Set(receipts.map(r=>r.caseId)).size,7);
 const r=f.register.read('INTAKE',receipts[0].caseId);
 assert.equal(r.state,'RECEIVED');assert.equal(r.dueAt,base+31*day);assert.equal(r.responsePending,true);
 assert.equal(Object.hasOwn(r,'targetRef'),false);
 assert.throws(()=>f.register.onboard('INTAKE',{...f.intake(),email:'synthetic@example.test'}),has('INVALID_INPUT'));
 assert.throws(()=>f.register.onboard('INTAKE',{...f.intake(),dueAt:base}),has('INVALID_DEADLINE'));
 assert.throws(()=>f.register.onboard('INTAKE',{...f.intake(),maxDueAt:base}),has('INVALID_DEADLINE'));
 assert.throws(()=>f.register.onboard('INTAKE',{...f.intake(),targetRef:'synthetic@example.test'}),has('INVALID_INPUT'));
});
test('PDQ-A03 valid receipt -> verified -> review -> approved records scoped evidence, no execution',t=>{
 const f=fixture(t);const c=f.approve(f.review(f.verify(f.create())));
 assert.equal(c.state,'APPROVED');assert.equal(c.version,4);
 assert.equal(f.register.read('INTAKE',c.caseId).responsePending,true);
 assert.deepEqual(f.register.history('OWNER_ADMIN',c.caseId).map(r=>[r.operation,r.version]),[['INTAKE',1],['VERIFY',2],['START_REVIEW',3],['APPROVE',4]]);
 assert.ok(f.register.history('OWNER_ADMIN',c.caseId).slice(1).every(r=>typeof r.evidenceRef==='string'));
 assert.throws(()=>f.register.command('OWNER_ADMIN',f.cmd(c,'EXECUTE')),has('INVALID_INPUT'));
 assert.throws(()=>f.register.command('OWNER_ADMIN',f.cmd(c,'COMPLETE')),has('INVALID_INPUT'));
});
test('PDQ-A04 scope and roles resolved from trusted fixture, wrong subject/environment/role denied',t=>{
 const f=fixture(t);const c=f.create();
 assert.throws(()=>f.register.read('outsider',c.caseId),has('NOT_FOUND_OR_FORBIDDEN'));
 assert.throws(()=>f.register.onboard('outsider',f.intake(f.b)),has('NOT_FOUND_OR_FORBIDDEN'));
 assert.throws(()=>f.register.command('INTAKE',f.cmd(c,'VERIFY',{verificationRef:id()})),has('NOT_FOUND_OR_FORBIDDEN'));
 assert.throws(()=>f.register.command('VERIFIER',f.cmd(c,'VERIFY',{verificationRef:id(),role:'OWNER_ADMIN'})),has('INVALID_INPUT'));
 f.actors.get('VERIFIER').environment='production';
 assert.throws(()=>f.verify(c),has('NOT_FOUND_OR_FORBIDDEN'));
 f.actors.get('VERIFIER').environment='synthetic';f.targets.get(f.a).environment='production';
 assert.throws(()=>f.verify(c),has('NOT_FOUND_OR_FORBIDDEN'));
 assert.equal(f.register.verifyCheckpoint().sequence,1);
});
test('PDQ-A05 no skipped/invalid transitions; separation between verifier, reviewer and approver',t=>{
 const f=fixture(t);const c=f.create();
 assert.throws(()=>f.approve(c),has('INVALID_TRANSITION'));
 const v=f.verify(c);f.actors.get('REVIEWER').id=f.actors.get('VERIFIER').id;
 assert.throws(()=>f.review(v),has('INVALID_TRANSITION'));
 f.actors.get('REVIEWER').id=id();const r=f.review(v);f.actors.get('OWNER_ADMIN').id=f.actors.get('REVIEWER').id;
 assert.throws(()=>f.approve(r),has('INVALID_TRANSITION'));
 assert.equal(f.register.verifyCheckpoint().sequence,3);
});
test('PDQ-A06 stale/future/missing MFA assertion denied, exact five-minute boundary accepted in stub',t=>{
 const f=fixture(t);const r=f.review(f.verify(f.create())),owner=f.actors.get('OWNER_ADMIN');
 owner.freshMfa=false;assert.throws(()=>f.approve(r),has('FRESH_PROOF_REQUIRED'));owner.freshMfa=true;
 owner.mfaAt=base+1;assert.throws(()=>f.approve(r),has('FRESH_PROOF_REQUIRED'));
 owner.mfaAt=base-300001;assert.throws(()=>f.approve(r),has('FRESH_PROOF_REQUIRED'));
 owner.mfaAt=base-300000;assert.equal(f.approve(r).state,'APPROVED');
});
test('PDQ-A07 owner-target manual review, provider-only verified target supported without app account',t=>{
 const f=fixture(t);let r=f.review(f.verify(f.create(f.owner)));
 assert.throws(()=>f.approve(r),has('PRIVILEGED_MANUAL_REVIEW_REQUIRED'));
 r=f.review(f.verify(f.create(f.provider,'ACCESS')));
 assert.equal(f.approve(r).state,'APPROVED');
});
test('PDQ-A08 optimistic version and retry idempotency, conflict on reused command with different data',t=>{
 const f=fixture(t),input=f.intake(),c=f.register.onboard('INTAKE',input);
 assert.deepEqual(f.register.onboard('INTAKE',input),c);
 assert.throws(()=>f.register.onboard('INTAKE',{...input,targetRef:f.b}),has('COMMAND_CONFLICT'));
 const cmd=f.cmd(c,'VERIFY',{verificationRef:id()}),v=f.register.command('VERIFIER',cmd);
 assert.deepEqual(f.register.command('VERIFIER',cmd),v);
 assert.throws(()=>f.register.command('VERIFIER',{...cmd,verificationRef:id()}),has('COMMAND_CONFLICT'));
 assert.throws(()=>f.verify(c),has('VERSION_CONFLICT'));
 assert.equal(f.register.verifyCheckpoint().sequence,2);
});
test('PDQ-A09 retry re-checks authorization; prior approved receipt is not a new command',t=>{
 const f=fixture(t),r=f.review(f.verify(f.create())),command=f.cmd(r,'APPROVE',{policyRef:id(),decisionRef:id()});
 const a=f.register.command('OWNER_ADMIN',command);f.actors.get('OWNER_ADMIN').freshMfa=false;
 assert.throws(()=>f.register.command('OWNER_ADMIN',command),has('FRESH_PROOF_REQUIRED'));
 f.actors.get('OWNER_ADMIN').freshMfa=true;assert.deepEqual(f.register.command('OWNER_ADMIN',command),a);
 f.actors.get('OWNER_ADMIN').targetRefs=[];
 assert.throws(()=>f.register.command('OWNER_ADMIN',command),has('NOT_FOUND_OR_FORBIDDEN'));
});
test('PDQ-A10 extension only before initial deadline, within reviewed limit, one extension and evidence',t=>{
 const f=fixture(t),c=f.create(),noticeRef=id();
 const valid={newDueAt:base+60*day,reason:'COMPLEXITY',noticeRef};
 assert.throws(()=>f.register.command('OWNER_ADMIN',f.cmd(c,'EXTEND',{...valid,newDueAt:base+91*day})),has('INVALID_DEADLINE'));
 assert.throws(()=>f.register.command('OWNER_ADMIN',f.cmd(c,'EXTEND',{...valid,reason:'OTHER'})),has('INVALID_DEADLINE'));
 const e=f.register.command('OWNER_ADMIN',f.cmd(c,'EXTEND',valid));assert.equal(f.register.read('INTAKE',e.caseId).dueAt,valid.newDueAt);
 assert.throws(()=>f.register.command('OWNER_ADMIN',f.cmd(e,'EXTEND',{...valid,newDueAt:base+70*day})),has('INVALID_DEADLINE'));
 assert.equal(f.register.history('OWNER_ADMIN',e.caseId).at(-1).evidenceRef,noticeRef);
 assert.equal(f.register.history('OWNER_ADMIN',e.caseId).at(-1).reasonCode,'COMPLEXITY');
 const d=f.create();f.at(base+31*day);f.actors.get('OWNER_ADMIN').mfaAt=base+31*day;
 assert.equal(f.register.read('INTAKE',d.caseId).dueReached,true);
 assert.throws(()=>f.register.command('OWNER_ADMIN',f.cmd(d,'EXTEND',valid)),has('INVALID_DEADLINE'));
});
test('PDQ-A11 denial and notification are distinct; cancellation does not mark response fulfilled',t=>{
 const f=fixture(t),r=f.review(f.verify(f.create()));
 const d=f.register.command('OWNER_ADMIN',f.cmd(r,'DENY',{policyRef:id(),decisionRef:id()}));
 assert.equal(f.register.read('INTAKE',d.caseId).responsePending,true);
 const n=f.register.command('OWNER_ADMIN',f.cmd(d,'ACK_DENIAL',{noticeRef:id()}));
 assert.equal(n.state,'DENIED_NOTIFIED');assert.equal(f.register.read('INTAKE',n.caseId).responsePending,false);
 assert.throws(()=>f.approve(n),has('INVALID_TRANSITION'));
 const c=f.approve(f.review(f.verify(f.create()))),x=f.register.command('OWNER_ADMIN',f.cmd(c,'CANCEL',{reason:'REQUEST_WITHDRAWN'}));
 assert.equal(x.state,'CANCELLED');assert.equal(f.register.read('INTAKE',x.caseId).responsePending,true);
 assert.throws(()=>f.approve(x),has('INVALID_TRANSITION'));
});
test('PDQ-A12 invalid or backward clocks deny mutation and status deadline check',t=>{
 const f=fixture(t),c=f.create();f.at(base-1);
 assert.throws(()=>f.verify(c),has('CLOCK_ROLLBACK'));assert.throws(()=>f.register.read('INTAKE',c.caseId),has('CLOCK_ROLLBACK'));
 f.at(NaN);assert.throws(()=>f.verify(c),has('CLOCK_INVALID'));f.at(base);
 assert.equal(f.register.verifyCheckpoint().sequence,1);
});
test('PDQ-A13 case and journal commit together; injected journal failure rolls back change and retry works',t=>{
 const f=fixture(t),c=f.create();
 f.db.exec("CREATE TRIGGER simulate_failure BEFORE INSERT ON privacy_journal BEGIN SELECT RAISE(ABORT,'synthetic failure'); END");
 assert.throws(()=>f.verify(c),/synthetic failure/);
 assert.equal(f.register.read('INTAKE',c.caseId).version,1);assert.equal(f.register.verifyCheckpoint().sequence,1);
 f.db.exec('DROP TRIGGER simulate_failure');assert.equal(f.verify(c).version,2);
});
test('PDQ-A14 journal append-only and case tampering detected before any new action',t=>{
 const f=fixture(t),c=f.create();
 assert.throws(()=>f.db.exec("UPDATE privacy_journal SET operation='FORGED'"),/journal_immutable/);
 assert.throws(()=>f.db.exec('DELETE FROM privacy_journal'),/journal_immutable/);
 f.db.prepare("UPDATE privacy_cases SET due_at=due_at+1 WHERE case_id=?").run(c.caseId);
 assert.throws(()=>f.verify(c),has('JOURNAL_INTEGRITY'));
 assert.throws(()=>f.register.read('INTAKE',c.caseId),has('JOURNAL_INTEGRITY'));
});
test('PDQ-A15 deliberate journal modification fails keyed verification, wrong key fails reopen',t=>{
 const f=fixture(t);f.create();
 assert.throws(()=>openPrivacyCandidate({...f.config,checkpoint:f.register.verifyCheckpoint(),journalKey:randomBytes(32)}),has('JOURNAL_INTEGRITY'));
 f.db.exec("DROP TRIGGER privacy_journal_no_update; UPDATE privacy_journal SET operation='FORGED'");
 assert.throws(()=>f.register.verifyCheckpoint(),has('JOURNAL_INTEGRITY'));
});
test('PDQ-A16 checkpoint detects consistent rollback; correct prefix permits later entries',t=>{
 const f=fixture(t),c=f.create(),early=f.register.verifyCheckpoint(),v=f.verify(c),late=f.register.verifyCheckpoint();
 assert.equal(f.register.verifyCheckpoint(early).sequence,2);
 f.db.exec('DROP TRIGGER privacy_journal_no_delete; DELETE FROM privacy_journal WHERE seq=2');
 f.db.prepare("UPDATE privacy_cases SET state='RECEIVED',version=1,verified_by=NULL WHERE case_id=?").run(v.caseId);
 assert.equal(f.register.verifyCheckpoint().sequence,1); // internally consistent rollback alone is indistinguishable
 assert.throws(()=>f.register.verifyCheckpoint(late),has('JOURNAL_INTEGRITY'));
 assert.throws(()=>openPrivacyCandidate({...f.config,checkpoint:late}),has('JOURNAL_INTEGRITY'));
});
test('PDQ-A17 temp-file reopen persists case and journal; checkpoint required to detect rewind',t=>{
 const dir=mkdtempSync(join(tmpdir(),'nw-pdq-synthetic-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const file=join(dir,'synthetic.sqlite');let db=new DatabaseSync(file);
 const f=fixture(t,db,false);const c=f.verify(f.create()),h=f.register.verifyCheckpoint();db.close();
 db=new DatabaseSync(file);t.after(()=>db.close());
 assert.throws(()=>openPrivacyCandidate({...f.config,db}),has('CHECKPOINT_REQUIRED'));
 const reopened=openPrivacyCandidate({...f.config,db,checkpoint:h});
 assert.equal(reopened.read('INTAKE',c.caseId).state,'VERIFIED');
 assert.deepEqual(reopened.verifyCheckpoint(h),h);
});
test('PDQ-A18 capture of sensitive free text and unknown flags rejected; history owner scoped and fresh',t=>{
 const f=fixture(t),c=f.create();
 assert.throws(()=>f.register.command('VERIFIER',f.cmd(c,'VERIFY',{verificationRef:id(),comment:'sensitive text'})),has('INVALID_INPUT'));
 assert.throws(()=>f.register.history('REVIEWER',c.caseId),has('NOT_FOUND_OR_FORBIDDEN'));
 assert.throws(()=>f.register.history('outsider',c.caseId),has('NOT_FOUND_OR_FORBIDDEN'));
 f.actors.get('OWNER_ADMIN').freshMfa=false;assert.throws(()=>f.register.history('OWNER_ADMIN',c.caseId),has('FRESH_PROOF_REQUIRED'));
 assert.equal(f.register.verifyCheckpoint().sequence,1);
});
