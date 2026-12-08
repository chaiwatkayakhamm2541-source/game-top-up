/*
 * Service worker of the admin chat app (scope /admin/chat). It only shows push
 * alerts for new customer messages and opens the chat when one is tapped.
 * It caches nothing: the inbox is always live from the server.
 */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "ข้อความใหม่";
  event.waitUntil(
    (async () => {
      await self.registration.showNotification(title, {
        body: data.body || "",
        tag: data.tag || "chat",
        renotify: true,
        icon: "/chat/app-icon-v3-192.png",
        badge: "/chat/app-badge-v1-96.png",
        vibrate: [120, 60, 120],
        data: { url: data.url || "/admin/chat" },
      });
      if (self.navigator && "setAppBadge" in self.navigator) {
        const open = await self.registration.getNotifications();
        self.navigator.setAppBadge(open.length).catch(() => {});
      }
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "/admin/chat", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const list = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of list) {
        if (new URL(client.url).pathname.startsWith("/admin/chat")) {
          await client.focus();
          client.postMessage({ type: "open-thread", url });
          return;
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
