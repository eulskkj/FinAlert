// Cache offline e notificações. Navegação prefere a versão atual.
const C = 'finalert-v8.3-password-eye';
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(C);
    const url = self.registration.scope;
    const response = await fetch(url, {cache:'reload'});
    if (!response.ok) throw new Error('App indisponível');
    const html = await response.clone().text();
    const assets = [...html.matchAll(/(?:src|href)=["']([^"']+)["']/g)]
      .map(m => new URL(m[1],url)).filter(u => u.origin === self.location.origin && /\.(js|css|png|webmanifest)$/.test(u.pathname));
    await cache.addAll(assets.map(u=>u.href));
    await cache.put(url,response);
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('finalert-') && k !== C) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const r = e.request;
  if (new URL(r.url).pathname.startsWith('/api/')) return;
  if (r.method !== 'GET' || new URL(r.url).origin !== self.location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(C);
    if (r.mode !== 'navigate') { const hit = await cache.match(r); if (hit) return hit; }
    try {
      const res = await fetch(r);
      if (res.ok) await cache.put(r,res.clone());
      return res;
    } catch {
      return await cache.match(r) || (r.mode === 'navigate' && await cache.match(self.registration.scope)) || Response.error();
    }
  })());
});

self.addEventListener('push', event=>{
  let data={};try{data=event.data?.json()||{};}catch{}
  event.waitUntil(self.registration.showNotification(
    typeof data.title==='string'?data.title:'FinAlert',
    {body:typeof data.body==='string'?data.body:'Abra o FinAlert para conferir seus compromissos.',tag:typeof data.tag==='string'?data.tag:'finalert',icon:'icon-192.png',badge:'icon-192.png',data:{url:self.registration.scope}}
  ));
});
self.addEventListener('notificationclick', event=>{
  event.notification.close();
  event.waitUntil((async()=>{
    const tabs=await clients.matchAll({type:'window',includeUncontrolled:true});
    for(const client of tabs){if(client.url.startsWith(self.registration.scope)){await client.focus();return;}}
    await clients.openWindow(self.registration.scope);
  })());
});
