// Tapping a notification opens the app (or brings it to the front) on the products page.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const c of all) {
      if ('focus' in c) {
        await c.focus()
        if ('navigate' in c) c.navigate(new URL('/#/products', self.location.origin).href).catch(() => {})
        return
      }
    }
    await self.clients.openWindow('/#/products')
  })())
})
