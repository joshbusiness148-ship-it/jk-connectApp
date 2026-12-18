// Legacy URL. New JK Connect builds register /sw.js at the same root scope.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('jk-connect-shell-')) await caches.delete(name)
    }
    await self.clients.claim()
  })())
})
