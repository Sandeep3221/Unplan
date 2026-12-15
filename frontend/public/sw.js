self.addEventListener("push", (event) => {
  if (!event.data) return;

  let payload = {
    title: "Unplan",
    body: "You have a new update.",
    url: "/notifications",
    tag: "unplan-notification",
  };

  try {
    const parsed = event.data.json();
    if (parsed && typeof parsed === "object") {
      payload = {
        title: typeof parsed.title === "string" ? parsed.title : payload.title,
        body: typeof parsed.body === "string" ? parsed.body : payload.body,
        url: typeof parsed.url === "string" && parsed.url.startsWith("/") ? parsed.url : "/notifications",
        tag: typeof parsed.tag === "string" ? parsed.tag : payload.tag,
      };
    }
  } catch {
    // Fallback to safe generic copy
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      tag: payload.tag,
      data: { url: payload.url },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const rawUrl = event.notification.data && event.notification.data.url;
  const targetPath =
    typeof rawUrl === "string" && rawUrl.startsWith("/") && !rawUrl.startsWith("//")
      ? rawUrl
      : "/notifications";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ("focus" in client) {
          client.navigate(targetPath);
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetPath);
      }
      return undefined;
    })
  );
});
