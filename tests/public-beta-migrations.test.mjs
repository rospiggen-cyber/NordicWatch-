import test from 'node:test';
import assert from 'node:assert/strict';
import {expected,verify} from '../tools/verify-public-beta-migrations.mjs';
function sample(kind,mode){
 const x=expected(kind);
 return {schema:mode==='blank'?[]:x.schema,ledgerExists:[{present:mode==='migrated'?1:0}],ledger:mode==='migrated'?x.files.map(name=>({name})):[],counts:mode==='blank'?[]:x.counts,settings:mode==='blank'?null:x.settings};
}
for(const kind of ['beta','identity']){
 test(kind+' blank evidence accepted only for operator review',()=>assert.equal(verify(kind,sample(kind,'blank'),'blank').disposition,'BLANK_EVIDENCE_MATCH_REVIEW_REQUIRED'));
 test(kind+' existing schema with no ledger remains HOLD',()=>{const r=verify(kind,sample(kind,'initialized'),'initialized');assert.equal(r.passed,true);assert.equal(r.disposition,'UNTRACKED_SCHEMA_HOLD');assert.equal(verify(kind,sample(kind,'initialized'),'migrated').passed,false)});
 test(kind+' genuine ledger evidence requires exact ordering, schema and zero user rows',()=>{const e=sample(kind,'migrated');assert.equal(verify(kind,e,'migrated').passed,true);for(const mutate of [v=>v.ledger.push({name:'other.sql'}),v=>v.schema[0].sql+=' drift',v=>v.counts[0].rows++,v=>v.ledgerExists[0].present=0,v=>v.schema.pop()]){const v=structuredClone(e);mutate(v);assert.equal(verify(kind,v,'migrated').passed,false)}});
 test(kind+' initialized schema cannot be declared blank; malformed transcript rejected',()=>{assert.equal(verify(kind,sample(kind,'initialized'),'blank').passed,false);assert.throws(()=>verify(kind,{...sample(kind,'blank'),unexpected:'x'},'blank'));assert.throws(()=>verify(kind,{...sample(kind,'blank'),schema:[{name:'bad'}]},'blank'))});
}
test('Closed settings drift rejects beta migration evidence',()=>{const e=sample('beta','migrated');e.settings[0].signup_open=1;assert.equal(verify('beta',e,'migrated').passed,false)});
