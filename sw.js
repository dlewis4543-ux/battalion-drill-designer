// Keeps Battalion Drill Designer on the device so it opens with no internet.
// VERSION changes with every build, so a new version replaces the old one the next time the phone is online.
const VERSION = '20261227202942';
const CACHE = 'bdd-' + VERSION;
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png', './parade-narration.mp3'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('bdd-') && k !== CACHE && k !== 'bdd-track').map(k => caches.delete(k)))).then(() => self.clients.claim())); });
// Safari asks for audio in pieces (Range requests): answer them from the saved file
async function ranged(req, res) {
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') || ''); if (!m) return res;
  const buf = await res.arrayBuffer(), size = buf.byteLength;
  let a = m[1] === '' ? size - +m[2] : +m[1], b = m[1] === '' || m[2] === '' ? size - 1 : Math.min(+m[2], size - 1);
  if (a >= size) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + size } });
  return new Response(buf.slice(a, b + 1), { status: 206, headers: { 'Content-Type': res.headers.get('Content-Type') || 'audio/mpeg', 'Content-Range': `bytes ${a}-${b}/${size}`, 'Content-Length': String(b - a + 1), 'Accept-Ranges': 'bytes' } });
}
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  // the help video streams straight from the website (it is too big to keep, and Safari plays video best without a go-between)
  if (/\/walkthrough\.(mp4|vtt)$/.test(new URL(req.url).pathname)) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    // the page itself: the newest copy when online, the saved copy when not
    // the page itself: the saved copy straight away, and the newest fetched behind it (stale-while-revalidate). When the
    // newest differs, the page is told, and offers to reload into it
    if (req.mode === 'navigate') {
      const saved = (await c.match('./index.html')) || (await c.match('./'));
      const fresh = fetch(req).then(async r => {
        if (!r.ok) return r;
        const [a, b] = [await r.clone().text(), saved ? await saved.clone().text() : null];
        await c.put('./index.html', r.clone());
        if (saved && a !== b) { const cs = await self.clients.matchAll({ type: 'window' }); for (const cl of cs) cl.postMessage({ type: 'bdd-updated' }); }
        return r;
      });
      if (saved) { e.waitUntil(fresh.catch(() => {})); return saved; }
      try { return await fresh; } catch (_) { return new Response('Offline, and not saved yet.', { status: 504 }); }
    }
    const hit = await c.match(req.url, { ignoreSearch: true });
    // the video tracker: kept once it has been used, so it works offline after that
    if (/\/track\//.test(new URL(req.url).pathname)) { const t = await caches.match(req.url); if (t) return t; const r = await fetch(req); if (r.ok) (await caches.open('bdd-track')).put(req.url, r.clone()); return r; }
    if (hit) return req.headers.has('range') ? ranged(req, hit) : hit;
    try { return await fetch(req); } catch (_) { return new Response('', { status: 504 }); }
  })());
});
