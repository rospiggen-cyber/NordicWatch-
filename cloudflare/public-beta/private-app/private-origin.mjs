// A second boundary behind service bindings. No public routes; never forward client credentials.
export const headerName='x-nw-private-key';
export const configuredKey=env=>typeof env.BETA_PRIVATE_ORIGIN_KEY==='string'&&/^[A-Za-z0-9_-]{43,128}$/.test(env.BETA_PRIVATE_ORIGIN_KEY);
export function trustedRequest(request,env,origin){
  // Origin alone is not trust. The independent random secret is held only by bound Workers.
  return configuredKey(env)&&new URL(request.url).origin===origin&&request.method==='GET'&&!new URL(request.url).search&&request.headers.get(headerName)===env.BETA_PRIVATE_ORIGIN_KEY;
}
export function bindingRequest(path,origin,env,accept){if(!configuredKey(env))throw Error('private_origin_not_configured');return new Request(new URL(path,origin),{method:'GET',headers:{accept,[headerName]:env.BETA_PRIVATE_ORIGIN_KEY},redirect:'manual'})}
export const denied=()=>Response.json({error:'not_found'},{status:404,headers:{'cache-control':'private, no-store'}});
