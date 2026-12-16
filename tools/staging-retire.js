// Public migration worker for the former staging offline shell. No app data.
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const name of await caches.keys()){
    if(name.startsWith('nordicwatch-'))await caches.delete(name);
  }
  await self.clients.claim();
  await self.registration.unregister();
})()));
