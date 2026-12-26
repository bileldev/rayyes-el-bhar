// Service worker : reçoit les notifications quand le site est fermé.
// Il ne garde aucune page en mémoire, pour ne jamais bloquer une mise à jour.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let m = {};
  try { m = e.data.json(); } catch { /* message vide */ }
  // iPhone : chaque message reçu doit afficher une notification, sinon l'autorisation est retirée.
  e.waitUntil(Promise.all([
    self.registration.showNotification(m.title || 'رَيِّس الطريق', {
      body: m.body || '',
      icon: '/pwa-192.png',
      tag: m.notification_id,
      // Bouton ignoré par l'iPhone : toucher la notification ouvre la page qui a le même bouton.
      actions: m.kind === 'app_update' ? [{ action: 'update', title: /[\u0600-\u06FF]/.test(m.title) ? 'حدّث' : 'Mettre à jour' }] : [],
      data: { url: m.url || '/notifications', notification_id: m.notification_id, request_id: m.request_id },
    }),
    self.navigator.setAppBadge && m.badge ? self.navigator.setAppBadge(m.badge).catch(() => {}) : null,
  ]));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const data = e.notification.data;
  e.waitUntil((async () => {
    const [win] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (!win) return self.clients.openWindow(data.url);
    win.postMessage({ type: 'open-notification', action: e.action, ...data });
    return win.focus();
  })());
});
