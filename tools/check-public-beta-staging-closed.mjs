// Anonymous, non-mutating smoke check for the approved staging origin only.
// Never sends cookies, follows redirects, records response bodies or probes legacy/production hosts.
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
export const allowedOrigin=x=>typeof x==='string'&&/^https:\/\/(?:beta-staging|staging-beta)\.nordicwatch\.eu$/.test(x);
export const probes=Object.freeze([['/',200],['/beta-ui.css',200],['/auth/status',200],['/auth/login',503],['/auth/register',503],['/auth/callback',503],['/beta/account',503],['/beta/welcome',503],['/app/',503],['/app/assets/app-main.js',503],['/api/air',503],['/api/events',503],['/api/tiles/0/0/0.png',503],['/admin',503],['/beta/admin/overview',503],['/beta/feedback',503]]);
export async function checkClosed(origin,{http=fetch}={}){
 if(!allowedOrigin(origin))throw Error('Only approved dedicated staging origin may be tested. No production, legacy or arbitrary host.');
 const results=[];
 for(const [path,status] of probes){
  try{
   const r=await http(origin+path,{method:'GET',redirect:'manual',headers:{accept:'*/*'},signal:AbortSignal.timeout(8000)});
   // Read only bounded error codes; no protected payloads or PII retained.
   let expectedError=true;
   if(status===503&&r.status===503){const reader=r.body?.getReader();let size=0;let chunks=[];try{if(!reader)expectedError=false;else{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>256){expectedError=false;break;}chunks.push(value);}if(expectedError){const raw=Buffer.concat(chunks).toString('utf8');expectedError=JSON.parse(raw).error==='beta_unavailable';}}}catch{expectedError=false;}finally{if(reader)await reader.cancel().catch(()=>{});}}
   else await r.body?.cancel().catch(()=>{});
   const noStore=/(?:^|[,\s])no-store(?:$|[,\s])/i.test(r.headers.get('cache-control')||'');
   const noRedirect=!r.headers.has('location');const noCookie=!r.headers.has('set-cookie');
   const pass=r.status===status&&noStore&&noRedirect&&noCookie&&expectedError;
   results.push({path,expected:status,observed:r.status,noStore,noRedirect,noCookie,expectedError,pass});
  }catch{results.push({path,expected:status,observed:null,pass:false});}
 }
 return {scope:'ANONYMOUS_CLOSED_GATEWAY_ONLY',releaseDecision:'NO_GO',passed:results.every(r=>r.pass),tests:results};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [origin,approval]=process.argv.slice(2);if(approval!=='--approved-staging-origin')throw Error('Explicit confirmation of approved staging target required.');
 const report=await checkClosed(origin);console.log(JSON.stringify(report,null,2));if(!report.passed)process.exitCode=1;
}
