// Cache only the public, versioned app shell. Never cache authenticated API
// requests, messages, calls, profile media, or the current build information.
const manifest = self.__WB_MANIFEST;
const root = new URL(self.registration.scope);
const shell = manifest.find(entry => entry.url === 'index.html' || entry.url === '/index.html');
const cacheName = 'jk-connect-shell-v3-' + (shell?.revision || manifest.map(e => e.url).join('|'));
const assetUrls = new Set(manifest.map(entry => new URL(entry.url,root).href));
const indexUrl = new URL('index.html',root).href;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([...assetUrls].map(url => new Request(url,{cache:'reload'})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    // Keep the previous release cache for a tab still using its lazy chunks.
    // Retire older shell caches; never touch local storage or account data.
    const old = (await caches.keys()).filter(name => name.startsWith('jk-connect-shell-v3-') && name !== cacheName);
    for (const name of old.slice(0,Math.max(0,old.length-1))) await caches.delete(name);
    await self.clients.claim();
    for (const client of await self.clients.matchAll({type:'window'})) client.postMessage({type:'JK_SHELL_READY'});
  })());
});

self.addEventListener('message', event => {
  if(event.data?.type==='JK_SHELL_PING') event.ports[0]?.postMessage({type:'JK_SHELL_READY',protocol:3});
  if(event.data?.type==='SKIP_WAITING') event.waitUntil(self.skipWaiting());
});

self.addEventListener('fetch', event => {
  const req=event.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);
  if(url.origin!==root.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/.netlify/') ||
    ['/version.json','/update','/update.html','/sw.js','/service-worker.js'].includes(url.pathname))return;

  if(req.mode==='navigate'){
    // An installed app should load the live build whenever online. Old
    // precache-only navigation made the phone keep displaying yesterday's app.
    event.respondWith((async()=>{
      try{return await fetch(req,{cache:'no-store'})}
      catch{
        const offline=await (await caches.open(cacheName)).match(indexUrl);
        return offline||new Response('JK Connect is offline. Connect to the internet and try again.',{status:503,headers:{'Content-Type':'text/plain'}});
      }
    })());
    return;
  }
  // Only immutable public build assets are served from cache. Allow an old
  // still-open tab to finish loading its hashed JS from the preceding shell.
  if(assetUrls.has(url.href)||/^\/assets\/[\w.-]+\.(js|css)$/.test(url.pathname)){
    event.respondWith((async()=>{
      const current=await (await caches.open(cacheName)).match(req);
      if(current)return current;
      const previous=await caches.match(req);
      return previous||fetch(req);
    })());
  }
});

// Web Push is opt-in. Never include sender names or readable chat content on
// a device lock screen. Clicking an alert opens or focuses JK Connect.
self.addEventListener('push', event => {
  let kind='message';
  try { kind=event.data?.json()?.type || 'message'; } catch {}
  if(kind!=='message')return;
  event.waitUntil(self.registration.showNotification('JK Connect', {
    body:'You have a new message.',
    icon:new URL('pwa-192.png',root).href,
    badge:new URL('pwa-192.png',root).href,
    tag:'jk-new-message',
    renotify:true,
    data:{url:root.href}
  }));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const client=windows.find(c=>new URL(c.url).origin===root.origin);
    if(client){
      client.postMessage({type:'JK_OPEN_MESSAGES'});
      await client.focus();
    }else await self.clients.openWindow(root.href);
  })());
});
