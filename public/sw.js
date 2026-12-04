self.addEventListener("push", (event) => {
  const data = event.data ? event.data.json() : {};
  event.waitUntil(self.registration.showNotification(data.title || "WA CRM", {
    body: data.body || "Ada pesan WhatsApp baru",
    icon: "/icon.png",
    badge: "/icon.png",
    tag: data.conversationId || "wa-crm-message",
    data: { url: data.url || "/" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(clients.openWindow(event.notification?.data?.url || "/"));
});
