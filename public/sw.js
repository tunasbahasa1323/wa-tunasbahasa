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
  const targetUrl = new URL(event.notification?.data?.url || "/", self.location.origin).href;
  event.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
    for (const client of clientList) {
      if ("focus" in client) return client.focus().then(() => client.navigate(targetUrl));
    }
    return clients.openWindow(targetUrl);
  }));
});
