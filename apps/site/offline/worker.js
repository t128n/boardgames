/* Keeps a copy of the whole site on the phone, so the games open without a connection.
   The build puts FILES and VERSION in front of this. */
const PREFIX = 'boardgames-';
const NAME = PREFIX + VERSION;
/** How long a slow connection may hold up a page that is already on the phone. */
const PATIENCE = 3000;

addEventListener('install', (event) => {
  const requests = FILES.map((file) => new Request(file, { cache: 'reload' }));
  event.waitUntil(caches.open(NAME).then((cache) => cache.addAll(requests)));
});

// Runs once no page uses the previous version, so an open game never loses its files.
addEventListener('activate', (event) => {
  const clean = async () => {
    // Other sites on this address have caches too.
    const old = (await caches.keys()).filter((name) => name.startsWith(PREFIX) && name !== NAME);
    await Promise.all(old.map((name) => caches.delete(name)));
  };
  event.waitUntil(clean());
});

const saved = async (request) => (await caches.open(NAME)).match(request, { ignoreSearch: true });

/** Pages come from the network when possible, so everyone in a game runs the same version. */
async function page(request) {
  const copy = await saved(request);
  if (!copy) return fetch(request);
  const late = new Promise((resolve) => setTimeout(resolve, PATIENCE, copy));
  return Promise.race([fetch(request).catch(() => copy), late]);
}

addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(registration.scope)) return;
  const answer =
    request.mode === 'navigate' ? page(request) : saved(request).then((copy) => copy ?? fetch(request));
  event.respondWith(answer);
});
