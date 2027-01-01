// The install step is the only writer. Keep one coherent, revision-specific fallback.
// Do not cache query strings, API responses, errors or arbitrary runtime requests.
const allowed=new Set(APP_SHELL.map(path=>new URL(path,self.location.href).href));
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET'||new URL(request.url).origin!==self.location.origin)return;
  const url=new URL(request.url);
  if(request.mode==='navigate'&&url.pathname==='/')url.search='';
  if(!allowed.has(url.href))return;
  event.respondWith(fetch(request).catch(async()=>{
    const cache=await caches.open(CACHE);
    return await cache.match(url.href)||Response.error();
  }));
});
