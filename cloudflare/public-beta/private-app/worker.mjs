import {assetTypes} from './assets.mjs';
import {trustedRequest,denied} from './private-origin.mjs';
export default {async fetch(request,env){
  try{
    if(env.PRIVATE_APP_ENABLED!=='1'||!trustedRequest(request,env,'https://app.internal')||!env.ASSETS)return denied();
    const path=new URL(request.url).pathname,type=path==='/app/'?'text/html':assetTypes[path];if(!type)return denied();
    const file=path==='/app/'?'/app/index.html':path;
    const r=await env.ASSETS.fetch(new Request(new URL(file,'https://assets.internal'),{headers:{accept:type},redirect:'manual'}));
    if(!r.ok)return denied();const got=r.headers.get('content-type')?.split(';')[0].trim();
    if(got!==type&&!(type==='application/javascript'&&got==='text/javascript'))return denied();
    return new Response(r.body,{headers:{'content-type':type,'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
  }catch{return denied()}
}};
