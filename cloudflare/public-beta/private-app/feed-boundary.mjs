import {trustedRequest,denied} from './private-origin.mjs';
// Wrapped collectors retain their own read/scheduled implementations; strip private auth header before forwarding.
export function privateFeed(handler,paths){const allowed=new Set(paths);return {async fetch(request,env,ctx){
  try{const path=new URL(request.url).pathname;if(env.PRIVATE_FEED_ENABLED!=='1'||!trustedRequest(request,env,'https://feed.internal')||!allowed.has(path))return denied();
    const response=await handler.fetch(new Request(new URL(path,'https://feed.internal'),{headers:{accept:'application/json'},redirect:'manual'}),env,ctx);
    if(!response.ok||!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')||''))return Response.json({error:'source_unavailable'},{status:503,headers:{'cache-control':'private, no-store'}});
    return new Response(response.body,{headers:{'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff'}});
  }catch{return Response.json({error:'source_unavailable'},{status:503,headers:{'cache-control':'private, no-store'}})}
},async scheduled(event,env,ctx){if(env.PRIVATE_FEED_ENABLED==='1'&&env.PRIVATE_COLLECTOR_ENABLED==='1'&&handler.scheduled)await handler.scheduled(event,env,ctx)}}}
