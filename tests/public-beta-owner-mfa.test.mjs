import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const challenge = require('../cloudflare/public-beta/auth0-c3-owner-challenge.cjs').onExecutePostLogin;
const proof = require('../cloudflare/public-beta/auth0-c3-mfa-proof.cjs').onExecutePostLogin;
const claim = 'https://nordicwatch.eu/claims/mfa';
const fresh = () => ({name:'mfa',type:'otp',timestamp:new Date().toISOString()});
function event() { return {secrets:{NW_CLIENT_ID:'test-client',NW_OWNER_SUBJECT:'email|test-owner'},client:{client_id:'test-client'},user:{user_id:'email|test-owner',email_verified:true,enrolledFactors:[{type:'otp'}]},connection:{strategy:'email'},transaction:{protocol:'oidc-basic-profile'},authentication:{methods:[fresh()]}}; }
async function run(action, e) {const calls=[];await action(e,{access:{deny:r=>calls.push(['deny',r])},authentication:{challengeWith:(...a)=>calls.push(['challenge',...a])},idToken:{setCustomClaim:(...a)=>calls.push(['claim',...a])}});return calls;}
for (const [label,action] of [['challenge',challenge],['proof',proof]]) {
  test(label+' ignores unrelated client, even if owner',async()=>{const e=event();e.client.client_id='default-client';assert.deepEqual(await run(action,e),[]);});
  test(label+' ignores synthetic user, even if email verified',async()=>{const e=event();e.user.user_id='email|test-synthetic';assert.deepEqual(await run(action,e),[]);});
  test(label+' with missing client config changes no flow and issues no claim',async()=>{const e=event();delete e.secrets.NW_CLIENT_ID;assert.deepEqual(await run(action,e),[]);});
  for (const [name,mutate] of [
    ['missing owner secret',e=>delete e.secrets.NW_OWNER_SUBJECT],
    ['unverified owner',e=>e.user.email_verified=false],
    ['non-email connection',e=>e.connection.strategy='auth0'],
    ['refresh exchange',e=>e.transaction.protocol='oauth2-refresh-token'],
    ['missing enrollment',e=>delete e.user.enrolledFactors],
    ['non-TOTP enrollment',e=>e.user.enrolledFactors=[{type:'email'}]]
  ]) test(label+' denies '+name,async()=>{const e=event();mutate(e);assert.equal((await run(action,e))[0]?.[0],'deny');});
}
test('exact TOTP challenge, no fallback',async()=>assert.deepEqual(await run(challenge,event()),[['challenge',{type:'otp'}]]));
test('exact valid MFA claim is boolean true',async()=>assert.deepEqual(await run(proof,event()),[['claim',claim,true]]));
for (const [name,methods] of [
  ['no method',[]],['passwordless email only',[{name:'email',timestamp:new Date().toISOString()}]],
  ['email MFA',[{...fresh(),type:'email'}]],['recovery MFA',[{...fresh(),type:'recovery-code'}]],
  ['missing type',[{name:'mfa',timestamp:new Date().toISOString()}]],
  ['stale TOTP',[{...fresh(),timestamp:new Date(Date.now()-301000).toISOString()}]],
  ['future TOTP',[{...fresh(),timestamp:new Date(Date.now()+61000).toISOString()}]],
  ['malformed time',[{...fresh(),timestamp:'invalid'}]]
]) test('proof denies '+name,async()=>{const e=event();e.authentication.methods=methods;assert.deepEqual((await run(proof,e)).map(c=>c[0]),['deny']);});

test('RQ-04A exact proof freshness boundaries and factor-specific validation',async t=>{
  const now=Date.parse('2027-01-01T12:00:00Z');
  t.mock.method(Date,'now',()=>now);
  for(const [delta,allowed] of [[-300001,false],[-300000,true],[-299999,true],[0,true],[10000,true],[10001,false]]){
    const e=event();e.authentication.methods=[{name:'mfa',type:'otp',timestamp:new Date(now+delta).toISOString()}];
    assert.deepEqual((await run(proof,e)).map(c=>c[0]),[allowed?'claim':'deny'],String(delta));
  }
  for(const method of [null,{}, {name:'mfa',type:'otp'}, {name:'mfa',type:'otp',timestamp:'not-a-date'}, {name:'email',type:'otp',timestamp:new Date(now).toISOString()}, {name:'mfa',type:'email',timestamp:new Date(now).toISOString()}]){
    const e=event();e.authentication.methods=[method];
    assert.deepEqual((await run(proof,e)).map(c=>c[0]),['deny']);
  }
  const e=event();e.authentication.methods=[{name:'email',timestamp:new Date(now).toISOString()}, {name:'mfa',type:'otp',timestamp:new Date(now).toISOString()}];
  assert.deepEqual(await run(proof,e),[['claim',claim,true]]);
});

test('RQ-04B challenge initiation and enrollment alone cannot issue proof; both Actions use exact scoped identity',async()=>{
  const e=event();e.authentication.methods=[];
  assert.deepEqual(await run(challenge,e),[['challenge',{type:'otp'}]]);
  assert.equal((await run(proof,e))[0][0],'deny');
  e.authentication.methods=[fresh()];
  assert.deepEqual(await run(proof,e),[['claim',claim,true]]);
  e.user.user_id='email|other';e.user.email='owner@example.test';e.user.app_metadata={role:'owner'};e.user.user_metadata={role:'owner',mfa:true};
  assert.deepEqual(await run(challenge,e),[]);assert.deepEqual(await run(proof,e),[]);
});
