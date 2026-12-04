// Service worker mínimo: permite instalar o app. Não guarda páginas em cache
// (preços, estoque e leilões precisam estar sempre atualizados).
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(
    fetch(event.request).catch(
      () => new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="background:#0a0a0a;color:#eee;font-family:sans-serif;text-align:center;padding:40px">📶 Sem internet no momento.<br><br>Verifique a conexão e tente de novo.</body>', { headers: { "Content-Type": "text/html; charset=utf-8" } }),
    ),
  );
});

// Notificações no celular (mesmo com a tela bloqueada): "te cobriram", "você venceu", lembretes…
self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { body: event.data ? event.data.text() : "" }; }
  const title = d.title || "MLPB Cards";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: d.body || "",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: d.tag || undefined, // mesma carta: substitui o aviso anterior em vez de empilhar
      renotify: !!d.tag,
      data: { url: d.url || "/" },
    }),
  );
});

// tocar na notificação: abre a carta (ou foca a aba que já está aberta)
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) if (c.url === url && "focus" in c) return c.focus();
      return self.clients.openWindow(url);
    }),
  );
});
