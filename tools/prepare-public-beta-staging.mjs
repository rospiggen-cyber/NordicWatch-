// Offline-only: produces disabled, private Wrangler configurations and a pinned map build.
// Never invokes Wrangler, contacts a provider, applies DDL, or writes credentials.
import {readFile,mkdir,writeFile,stat} from 'node:fs/promises';
import {resolve,dirname,join,relative,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {build} from './build-public-beta-app.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const beta=join(root,'cloudflare/public-beta');
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const exactKeys=['accountId','betaDatabaseId','identityDatabaseId','publicOrigin','oidcIssuer','oidcClientId','changeTicket','migrationReconciled','resourceInventoryVerified'];
export function validate(input){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==exactKeys.length||!exactKeys.every(k=>Object.hasOwn(input,k)))throw Error('Use exactly the documented operator manifest fields; no secret fields.');
 if(typeof input.accountId!=='string'||!/^[a-f0-9]{32}$/i.test(input.accountId))throw Error('Invalid Cloudflare account ID.');
 if(![input.betaDatabaseId,input.identityDatabaseId].every(v=>typeof v==='string'&&uuid.test(v))||input.betaDatabaseId.toLowerCase()===input.identityDatabaseId.toLowerCase())throw Error('Require distinct staging database UUIDs.');
 if(typeof input.publicOrigin!=='string'||!/^https:\/\/(?:beta-staging|staging-beta)\.nordicwatch\.eu$/.test(input.publicOrigin))throw Error('Require an owner-approved dedicated staging origin; production and legacy domains prohibited.');
 if(typeof input.oidcIssuer!=='string'||!/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)?\.auth0\.com\/$/.test(input.oidcIssuer))throw Error('Require the exact approved dedicated Auth0 issuer URL with trailing slash.');
 if(typeof input.oidcClientId!=='string'||!/^[A-Za-z0-9_-]{10,128}$/.test(input.oidcClientId))throw Error('Invalid staging client ID.');
 if(typeof input.changeTicket!=='string'||!/^[A-Za-z0-9_-]{3,80}$/.test(input.changeTicket)||input.migrationReconciled!==true||input.resourceInventoryVerified!==true)throw Error('Operator must record restricted ticket, verify resource inventory, and reconcile migrations before preparing configuration.');
 return input;
}
function cfg(name,main,i,out){return {name,main:relative(out,join(beta,main)),account_id:i.accountId,compatibility_date:'2026-12-27',workers_dev:false,preview_urls:false,vars:{}}}
const bindDB=(binding,name,id,out,dir)=>({binding,database_name:name,database_id:id,migrations_dir:relative(out,join(beta,dir))});
export function configs(i,out){
 validate(i);out=resolve(out);
 const identity=cfg('nordicwatch-identity-staging','identity.mjs',i,out);
 identity.vars={IDENTITY_ADAPTER_ENABLED:'0',PUBLIC_ORIGIN:i.publicOrigin,OIDC_ISSUER:i.oidcIssuer,OIDC_CLIENT_ID:i.oidcClientId};
 identity.d1_databases=[bindDB('IDENTITY_DB','nordicwatch-identity-staging',i.identityDatabaseId,out,'identity-migrations')];
 const app=cfg('nordicwatch-private-app-staging','private-app/worker.mjs',i,out);
 app.vars={PRIVATE_APP_ENABLED:'0'};
 app.assets={directory:'./app-assets',binding:'ASSETS',run_worker_first:true,html_handling:'none',not_found_handling:'none'};
 const gateway=cfg('nordicwatch-public-beta-staging','gateway.mjs',i,out);
 gateway.vars={PUBLIC_ORIGIN:i.publicOrigin,IDENTITY_ISSUER:i.oidcIssuer,BETA_GATEWAY_ENABLED:'0',IDENTITY_ROUTES_ENABLED:'0',PRODUCT_ROUTES_ENABLED:'0',APPROVED_BETA_API_ROUTES:'',APP_SHELL_ENABLED:'0',APPROVED_APP_ASSETS:'',BETA_ADMIN_ENABLED:'0',BETA_ACCOUNT_METRICS_ENABLED:'0',BETA_PRODUCT_ANALYTICS_ENABLED:'0',BETA_DATA_ENVIRONMENT:'staging',BETA_ANALYTICS_POLICY_VERSION:'',BETA_FEEDBACK_ENABLED:'0',BETA_FEEDBACK_MAX_LENGTH:'2000',BETA_FEEDBACK_PURGE_ENABLED:'0',BETA_FEEDBACK_RETENTION_DAYS:'',BETA_RETENTION_MEASUREMENT_START:''};
 gateway.d1_databases=[bindDB('BETA_DB','nordicwatch-beta-staging',i.betaDatabaseId,out,'migrations')];
 gateway.services=[{binding:'IDENTITY',service:identity.name},{binding:'PRIVATE_APP',service:app.name}];
 return {'identity.wrangler.json':identity,'private-app.wrangler.json':app,'gateway.wrangler.json':gateway};
}
export async function prepare({input,out,source=root}){
 const i=validate(input);out=resolve(out);source=resolve(source);
 // Prevent generated resource IDs or artifacts from being written into the source/repository tree.
 const within=(a,b)=>{const r=relative(a,b);return r===''||(!r.startsWith('..'+(process.platform==='win32'?'\\':'/'))&&r!=='..'&&!isAbsolute(r))};
 if(within(root,out)||within(source,out))throw Error('Output must be outside both the repository and source checkout.');
 try{await stat(out);throw Error('Output directory already exists.')}catch(e){if(e.code!=='ENOENT')throw e;}
 await mkdir(out,{mode:0o700,recursive:false});
 const result=await build({source:source,out:join(out,'app-assets')});
 const manifest=await readFile(join(result.out,'asset-manifest.json'));
 for(const [name,value] of Object.entries(configs(i,out)))await writeFile(join(out,name),JSON.stringify(value,null,2)+'\n',{mode:0o600,flag:'wx'});
 const report={schemaVersion:1,scope:'OFFLINE_ONLY',releaseDecision:'NO_GO',routeCount:0,workers:3,assets:result.assets,assetManifestSha256:createHash('sha256').update(manifest).digest('hex'),allEnabledFlagsOff:true,liveDeployment:'NOT_RUN',secretMaterial:'NOT_INCLUDED',migrationEvidence:'operator attestation only; independently verify in provider'};
 await writeFile(join(out,'preflight.json'),JSON.stringify(report,null,2)+'\n',{mode:0o600,flag:'wx'});
 return report;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [manifest,out,source]=process.argv.slice(2);
 if(!manifest||!out)throw Error('Usage: node tools/prepare-public-beta-staging.mjs /private/operator.json /private/new-output-dir [reviewed-source-root]');
 const input=JSON.parse(await readFile(resolve(manifest),'utf8'));
 console.log(JSON.stringify(await prepare({input,out,source:source||root}),null,2));
}
