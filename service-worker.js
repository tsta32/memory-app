
/* Update-safe service worker */
var CACHE_NAME = 'srs-app-v176';

var ASSETS = [
  './rome/siege.mjs',
  './rome/frontier.mjs', './rome/estate.mjs', './rome/combat.mjs', './rome/estate.webp',
  './rome/war.mjs', './rome/world.mjs', './rome/atlas.mjs',
  './rome/gens.mjs', './rome/registry.mjs',
  './rome/game.mjs', './rome/realm.mjs', './rome/game.css', './rome/city.webp', './rome/rural.webp', './rome/imperial.webp', './rome/troops.webp',
  './strategy/organization.mjs',
  './strategy/atlas.mjs', './strategy/forces.mjs',
  './strategy/terrain.webp', './strategy/briefing.mjs',
  './strategy/game.mjs', './strategy/map.mjs', './strategy/engine.mjs',
  './strategy/save.mjs', './strategy/game.css', './strategy/banners.webp', './strategy/officers.webp',
  './docs/grand-strategy-menus.webp',
  './index.html',
  './app.js?v=116',
  './voice-answer.js?v=13',
  './business-contexts.js?v=80',
  './business-priorities.js?v=80',
  './sync-integrity.js?v=87',
  './chatgpt-refresh-config.js?v=89',
  './sync-retry.js?v=1',
  './sync-delta.js?v=3',
  './sync-merge.js?v=5',
  './word-quiz.js?v=21',
  './reading-vocab-ui.js?v=2',
  './word-quiz-ui.js?v=32',
  './sync-bootstrap.js?v=127',
  './storage-capacity.js?v=1',
  './error-library.js?v=2',
  './card-overrides.js?v=94',
  './sentence-library.js?v=86',
  './sentence-proposal.js?v=1',
  './manifest.json',
  './civilization.js?v=3',
  './memory-home.js?v=6',
  './memory-home.css?v=6',
  './regalia-1.webp',
  './regalia-3.webp',
  './icons/memory-192-safe.png', './icons/memory-512-safe.png',
  './icons/memory-192.png',
  './icons/memory-512.png'
];

self.addEventListener('install', function(event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function(cache) {
      // Unversioned strategy modules may still be fresh in the HTTP cache.
      // Refresh them together on install, retaining cache-first offline play.
      return cache.addAll(ASSETS.map(function(path) {
        if (/^\.\/strategy\/.*\.(mjs|css)$/.test(path)) {
          return new Request(new URL(path, self.location.href), { cache: 'reload' });
        }
        return path;
      }));
    })
  );
});

self.addEventListener('activate', function(event) {
  event.waitUntil(
    caches.keys().then(function(keys) {
      return Promise.all(
        keys.filter(function(key) {
          return key.indexOf('srs-app-v') === 0 && key !== CACHE_NAME;
        }).map(function(key) {
          return caches.delete(key);
        })
      );
    }).then(function() {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function(event) {
  if (event.request.method !== 'GET') return;

  var url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  var isAppFile =
    url.pathname.endsWith('/index.html') ||
    url.pathname.endsWith('/app.js') ||
    url.pathname.endsWith('/voice-answer.js') ||
    url.pathname.endsWith('/reading-vocab-ui.js') || url.pathname.endsWith('/word-quiz.js') || url.pathname.endsWith('/word-quiz-ui.js') ||
    url.pathname.endsWith('/business-contexts.js') ||
    url.pathname.endsWith('/business-priorities.js') ||
    url.pathname.endsWith('/sync-integrity.js') ||
    url.pathname.endsWith('/sync-retry.js') || url.pathname.endsWith('/sync-delta.js') || url.pathname.endsWith('/sync-merge.js') || url.pathname.endsWith('/sync-bootstrap.js') ||
    url.pathname.endsWith('/storage-capacity.js') ||
    url.pathname.endsWith('/error-library.js') ||
    url.pathname.endsWith('/chatgpt-refresh-config.js') ||
    url.pathname.endsWith('/card-overrides.js') ||
    url.pathname.endsWith('/sentence-library.js') || url.pathname.endsWith('/sentence-proposal.js') ||
    url.pathname.endsWith('/manifest.json') ||
    url.pathname.endsWith('/');

  if (isAppFile) {
    event.respondWith(
      fetch(event.request, { cache: 'no-cache' })
        .then(function(response) {
          if (response && response.status === 200) {
            var copy = response.clone();
            caches.open(CACHE_NAME).then(function(cache) {
              cache.put(event.request, copy);
            });
          }
          return response;
        })
        .catch(function() {
          return caches.match(event.request).then(function(cached) {
            return cached || caches.match('./index.html');
          });
        })
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then(function(cached) {
      if (cached) return cached;

      return fetch(event.request).then(function(response) {
        if (response && response.status === 200) {
          var copy = response.clone();
          caches.open(CACHE_NAME).then(function(cache) {
            cache.put(event.request, copy);
          });
        }
        return response;
      });
    })
  );
});

self.addEventListener('message', function(event) {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
