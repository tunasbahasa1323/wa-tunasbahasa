self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data?.text() || "Ada pesan WhatsApp baru" }; }
  const notificationUrl = new URL(data.url || "/", self.location.origin).href;
  event.waitUntil(self.registration.showNotification(data.title || "WA CRM", {
    body: data.body || "Ada pesan WhatsApp baru",
    icon: "/icon.png",
    badge: "/icon.png",
    tag: data.conversationId || "wa-crm-message",
    renotify: true,
    requireInteraction: false,
    vibrate: [200, 100, 200],
    data: { url: notificationUrl },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = new URL(event.notification?.data?.url || "/", self.location.origin).href;
  event.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
    for (const client of clientList) {
      if ("focus" in client) return client.focus().then(() => client.navigate(targetUrl));
    }
    return clients.openWindow(targetUrl);
  }));
});
