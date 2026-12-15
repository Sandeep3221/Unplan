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
        url: parsed.url,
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

  const targetPath = notificationUrl(event.notification.data?.url);

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (windowClients) => {
      for (const client of windowClients) {
        if ("focus" in client) {
          const navigated = await client.navigate(targetPath);
          if (navigated) return navigated.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetPath);
      }
      return undefined;
    })
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate" || event.request.method !== "GET") return;
  event.respondWith(fetch(event.request).catch(() => new Response(
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline · Unplan</title><style>html{color-scheme:light dark}body{max-width:28rem;margin:12vh auto;padding:1.5rem;font:1rem system-ui}a{color:inherit}</style><main><h1>You’re offline</h1><p>Reconnect to view your plans and messages.</p><a href="/">Try again</a></main></html>',
    { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'" } }
  )));
});

function notificationUrl(path) {
  if (typeof path === "string" && path.startsWith("/") && URL.canParse(path, self.location.origin)) {
    const url = new URL(path, self.location.origin);
    if (url.origin === self.location.origin) return url.href;
  }
  return new URL("/notifications", self.location.origin).href;
}
