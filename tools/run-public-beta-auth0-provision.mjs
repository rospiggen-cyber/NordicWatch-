import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
export const ISSUER='https://dev-18ztf6n875pvk3xu.eu.auth0.com/';
export const AUDIENCE=ISSUER+'api/v2/';
export const BRANCH='refs/heads/codex/public-beta-phase1-access';
const REPO='rospiggen-cyber/NordicWatch-';
const ALIASES=['nw-sat-01@nordicwatch.eu','nw-sat-02@nordicwatch.eu','nw-sat-03@nordicwatch.eu'];
const MAX_TTL=86400; // upper bound only; owner must review actual tenant setting before request
const fail=()=>{throw new Error('Controlled Auth0 provisioning stopped; inspect staging dashboard before any retry');};
export function requestMode(request, env) {
  if(env.GITHUB_REPOSITORY!==REPO||env.GITHUB_REF!==BRANCH||env.GITHUB_RUN_ATTEMPT!=='1'||env.GITHUB_EVENT_NAME!=='push')fail();
  if(!request||Object.keys(request).sort().join(',')!=='intent,scope'||request.scope!=='auth0-staging-passwordless-four-identities'||!['validate','provision'].includes(request.intent))fail();
  return request.intent;
}
export function manifest(input) {
  if(!input||Object.keys(input).sort().join(',')!=='clientId,issuer,ownerEmail'||input.issuer!==ISSUER||typeof input.clientId!=='string'||!/^[A-Za-z0-9_-]{20,128}$/.test(input.clientId)||typeof input.ownerEmail!=='string'||!/^[A-Za-z0-9._%+-]+@telia\.com$/i.test(input.ownerEmail))fail();
  return {clientId:input.clientId,emails:[input.ownerEmail.toLowerCase(),...ALIASES]};
}
export function tokenCheck(result,now=Math.floor(Date.now()/1000)) {
  if(!result||result.token_type?.toLowerCase()!=='bearer'||typeof result.access_token!=='string'||result.scope!=='create:users'||!Number.isInteger(result.expires_in)||result.expires_in<60||result.expires_in>MAX_TTL)fail();
  let claim;try{const parts=result.access_token.split('.');if(parts.length!==3)fail();claim=JSON.parse(Buffer.from(parts[1],'base64url').toString('utf8'));}catch{fail();}
  // The token is received directly from the pinned HTTPS issuer; check expected scope/TTL before use.
  if(claim.iss!==ISSUER||claim.aud!==AUDIENCE||claim.scope!=='create:users'||!Number.isInteger(claim.exp)||!Number.isInteger(claim.iat)||claim.iat>now+60||claim.exp<=now||claim.exp-claim.iat>MAX_TTL||claim.exp-now>MAX_TTL)fail();
  return result.access_token;
}
export async function provision({input,secret,http=fetch,log=console.log,now}) {
  try {
    const m=manifest(input);if(typeof secret!=='string'||secret.length<20)fail();
    const post=async(path,body,token)=>{
      const headers={'content-type':'application/json'};if(token)headers.authorization='Bearer '+token;
      const r=await http(ISSUER+path,{method:'POST',headers,body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)});
      if(r.status!==(token?201:200))fail();return await r.json();
    };
    const token=tokenCheck(await post('oauth/token',{grant_type:'client_credentials',client_id:m.clientId,client_secret:secret,audience:AUDIENCE,scope:'create:users'}),now);
    for(let i=0;i<m.emails.length;i++) {
      const result=await post('api/v2/users',{connection:'email',email:m.emails[i],email_verified:false},token);
      if(typeof result.user_id!=='string'||!result.user_id.startsWith('email|')||result.email?.toLowerCase()!==m.emails[i]||result.email_verified!==false)fail();
      log('Fixture '+(i+1)+'/4 created (unverified email; no role)');
    }
    log('Four staging identity records created. Verify dashboard and email ownership; revoke provisioning access.');
  }catch{fail();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{const r=JSON.parse(readFileSync('ops/public-beta-auth0-provision.request.json','utf8'));if(requestMode(r,process.env)!=='provision')fail();await provision({input:JSON.parse(process.env.NW_AUTH0_PROVISION_MANIFEST),secret:process.env.NW_AUTH0_PROVISION_SECRET});}
  catch{console.error('Controlled provisioning failed or stopped. No automatic retry. Review staging dashboard.');process.exitCode=1;}
}
