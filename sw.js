// Service Worker: macht das Spiel offline spielbar und installierbar.
// Bei jeder Änderung an Dateien der App VERSION erhöhen, damit die Geräte
// die neue Version laden (alte Caches werden dann gelöscht).
var VERSION = "v27";
var APP_PREFIX = "vokalrennen-app-";
var APP_CACHE = APP_PREFIX + VERSION;
// Up to v26 fonts and the 3D library came from Google and jsDelivr, with caches of their own.
var OLD_CACHES = ["vokalrennen-fonts", "vokalrennen-libs"];

var APP_FILES = [
  "./",
  "index.html",
  "css/style.css",
  "js/app.js",
  "vokal-test.html",
  "js/vowel-analysis.js",
  "js/vokal-test.js",
  "kart.html",
  "js/kart.js",
  "js/kart-car.js",
  "vendor/three/three.module.min.js",
  "fonts/fonts.css",
  "fonts/ibm-plex-mono-500-latin-ext.woff2",
  "fonts/ibm-plex-mono-500-latin.woff2",
  "fonts/ibm-plex-mono-600-latin-ext.woff2",
  "fonts/ibm-plex-mono-600-latin.woff2",
  "fonts/karla-latin-ext.woff2",
  "fonts/karla-latin.woff2",
  "fonts/rajdhani-600-latin-ext.woff2",
  "fonts/rajdhani-600-latin.woff2",
  "fonts/rajdhani-700-latin-ext.woff2",
  "fonts/rajdhani-700-latin.woff2",
  "manifest.webmanifest",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png",
  "icons/apple-touch-icon.png",
  "assets/cars/audi.png",
  "assets/cars/lambo.png",
  "assets/cars/bugatti.png",
  "assets/cars/ferrari.png",
  "assets/tracks/monaco.jpg",
  "assets/tracks/nurburgring.jpg",
  "assets/tracks/monza.jpg",
  "assets/kart-card.jpg",
  "assets/intro.mp4"
];

self.addEventListener("install", function(event){
  event.waitUntil(
    caches.open(APP_CACHE)
      .then(function(cache){ return cache.addAll(APP_FILES.map(function(u){ return new Request(u, { cache:"reload" }); })); })
      .then(function(){ return self.skipWaiting(); })
  );
});

// All apps share one web address and one cache storage: delete only this app's old versions.
self.addEventListener("activate", function(event){
  var updated = false;
  var activation = caches.keys().then(function(keys){
    return Promise.all(keys.map(function(key){
      if(OLD_CACHES.indexOf(key) !== -1) return caches.delete(key);
      if(key.indexOf(APP_PREFIX) === 0 && key !== APP_CACHE){ updated = true; return caches.delete(key); }
    }));
  }).then(function(){ return self.clients.claim(); });
  event.waitUntil(activation);
  // Only after activation has finished: the reloaded pages are served by this worker,
  // and its fetch handler does not run until activation is complete.
  activation.then(function(){ if(updated){ setTimeout(reloadNonGamePages, 0); } });
});

// Up to v2 the worker answered every page with the game, so a page like vokal-test.html
// opened during the update shows the game. Reload those pages once the new worker is in
// charge. Game pages are left alone so a running race is never interrupted.
function reloadNonGamePages(){
  var scope = new URL(self.registration.scope);
  return self.clients.matchAll({ type: "window" }).then(function(clients){
    return Promise.all(clients.map(function(client){
      var path = new URL(client.url).pathname;
      var isGame = path === scope.pathname || path === scope.pathname + "index.html" || path === scope.pathname + "kart.html";
      if(!isGame && client.navigate){ return client.navigate(client.url).catch(function(){}); }
    }));
  });
}

// Safari lädt Videos mit Range-Requests; aus dem Cache muss dann ein 206 kommen.
function rangeResponse(request, response){
  var range = request.headers.get("range");
  if(!range) return response;
  return response.arrayBuffer().then(function(buf){
    var m = /bytes=(\d*)-(\d*)/.exec(range);
    var start = m && m[1] ? parseInt(m[1], 10) : 0;
    var end = m && m[2] ? parseInt(m[2], 10) : buf.byteLength - 1;
    end = Math.min(end, buf.byteLength - 1);
    return new Response(buf.slice(start, end + 1), {
      status: 206,
      statusText: "Partial Content",
      headers: {
        "Content-Type": response.headers.get("Content-Type") || "video/mp4",
        "Content-Range": "bytes " + start + "-" + end + "/" + buf.byteLength,
        "Content-Length": String(end - start + 1),
        "Accept-Ranges": "bytes"
      }
    });
  });
}

self.addEventListener("fetch", function(event){
  var request = event.request;
  if(request.method !== "GET") return;
  var url = new URL(request.url);

  if(url.origin !== self.location.origin) return;

  // Pages: the cached copy of that page; unknown pages from the network,
  // and the game as offline fallback.
  if(request.mode === "navigate"){
    event.respondWith(
      caches.match(request, { cacheName: APP_CACHE, ignoreSearch: true }).then(function(hit){
        if(hit) return hit;
        return fetch(request).catch(function(){
          return caches.match("index.html", { cacheName: APP_CACHE });
        });
      })
    );
    return;
  }

  event.respondWith(
    caches.match(request, { cacheName: APP_CACHE, ignoreSearch: true, ignoreVary: true }).then(function(hit){
      if(hit) return rangeResponse(request, hit);
      return fetch(request);
    })
  );
});
