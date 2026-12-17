// Klasbeheer service worker: maakt de app bruikbaar zonder internet.
// PRIVACY: hier worden ENKEL de programmabestanden van de app bewaard (HTML, JavaScript, CSS, lettertypes, iconen).
// Je gegevens (alles via /sb/ of supabase.co) en de serverfuncties (/api/) gaan NOOIT in deze cache.
const CACHE = 'klasbeheer-app-__VERSION__';
const CORE = ['/', '/assets/app.js', '/assets/app.css', '/favicon.svg', '/manifest.webmanifest'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(CORE))
      .catch(() => {})
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('klasbeheer-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function isAppFile(url) {
  if (url.origin !== self.location.origin) return false;
  if (url.pathname.startsWith('/sb/') || url.pathname.startsWith('/api/')) return false;
  return (
    url.pathname === '/' ||
    url.pathname === '/index.html' ||
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/fonts/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname === '/favicon.svg' ||
    url.pathname === '/manifest.webmanifest'
  );
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return; // nooit iets anders dan gewone downloads
  const url = new URL(req.url);
  if (!isAppFile(url)) return; // gegevens en alles van buitenaf: gewoon via het netwerk, niet bewaard

  const isPage = req.mode === 'navigate' || url.pathname === '/' || url.pathname === '/index.html';
  // Eerst het netwerk (altijd de nieuwste versie), zonder internet de bewaarde kopie.
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(isPage ? '/' : req, copy));
        }
        return res;
      })
      .catch(() => caches.match(isPage ? '/' : req, { ignoreSearch: !isPage }).then((r) => r || caches.match(req))),
  );
});
