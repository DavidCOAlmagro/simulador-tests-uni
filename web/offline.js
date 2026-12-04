const cacheName = "testautoescuela-web-v12";
const assets = [
  "./", "./index.html", "./estilo.css", "./app.mjs", "./bancos.mjs", "./quiz.mjs",
  "./siStudyResources.mjs", "./siStudyReader.mjs",
  "./pdfjs/pdf.min.mjs", "./pdfjs/pdf.worker.min.mjs", "./pdfjs/pdf.renderer.min.mjs",
  "./portada.png", "./icono.png", "./catalogo.json",
  "./fotos/foto-1.png", "./fotos/foto-2.png", "./fotos/foto-3.png", "./fotos/foto-4.png", "./fotos/foto-5.png",
];
const urls = new Set(assets.map(path => new URL(path, self.registration.scope).href));

self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith("testautoescuela-web-") && key !== cacheName)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const target = new URL(request.url);
  target.search = "";
  if (!urls.has(target.href) && !target.href.startsWith(new URL("./pdfjs/", self.registration.scope).href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    try {
      const response = await fetch(request);
      if (response.ok) await cache.put(target.href, response.clone());
      else if (response.status >= 500) return await cache.match(target.href) || response;
      return response;
    } catch (error) {
      // Una actualización explícita debe poder informar del fallo de red.
      const cached = request.cache !== "no-cache" && await cache.match(target.href);
      if (cached) return cached;
      throw error;
    }
  })());
});
