const CACHE = 'hsk-audio-live-v158';
const PRECACHE_ASSETS = [
  './',
  './index.html',
  './css/style.css',
  './css/layout.css',
  './css/components.css',
  './js/app.js',
  './js/storage.js',
  './js/storage-cloud.js',
  './js/data.js',
  './js/lesson-engine.js',
  './js/srs.js',
  './js/audio.js',
  './js/feedback.js',
  './js/core/pwa-install.js',
  './js/core/daily-plan.js',
  './js/core/daily-quote.js',
  './js/core/session-runner.js',
  './js/core/today-screen.js',
  './js/screens/card.js',
  './js/screens/exercises/card-shared.js',
  './js/screens/exercises/audio-card.js',
  './js/screens/exercises/read-card.js',
  './js/screens/exercises/tone-card.js',
  './js/screens/exercises/blitz-card.js',
  './js/screens/segment.js',
  './js/screens/settings.js',
  './js/screens/settings-account.js',
  './js/screens/onboarding.js',
  './js/screens/stats.js',
  './js/screens/live.js',
  './js/screens/tests.js',
  './data/hsk1/hsk1.json',
  './data/hsk2/hsk2.json',
  './data/hsk3/hsk3.json',
  './data/hsk4/hsk4.json',
  './data/hsk5/hsk5.json',
  './data/hsk6/hsk6.json',
  './data/hsk1/lesson1.json',
  './data/hsk1/lesson2.json',
  './data/hsk1/lesson3.json',
  './data/hsk1/lesson4.json',
  './data/hsk1/lesson5.json',
  './data/hsk1/lesson6.json',
  './data/hsk1/lesson7.json',
  './data/hsk1/lesson8.json',
  './data/hsk1/lesson9.json',
  './data/hsk1/lesson10.json',
  './data/hsk1/lesson11.json',
  './data/hsk1/lesson12.json',
  './data/hsk1/lesson13.json',
  './data/hsk1/lesson14.json',
  './data/hsk1/lesson15.json',
  './data/hsk2/lesson1.json',
  './data/hsk2/lesson2.json',
  './data/hsk2/lesson3.json',
  './data/hsk2/lesson4.json',
  './data/hsk2/lesson5.json',
  './data/hsk2/lesson6.json',
  './data/hsk2/lesson7.json',
  './data/hsk2/lesson8.json',
  './data/hsk2/lesson9.json',
  './data/hsk2/lesson10.json',
  './data/hsk2/lesson11.json',
  './data/hsk2/lesson12.json',
  './data/hsk2/lesson13.json',
  './data/hsk2/lesson14.json',
  './data/hsk2/lesson15.json',
  './data/hsk3/lesson1.json',
  './data/hsk3/lesson2.json',
  './data/hsk3/lesson3.json',
  './data/hsk3/lesson4.json',
  './data/hsk4/lesson1.json',
  './data/hsk4/lesson2.json',
  './data/hsk4/lesson3.json',
  './data/hsk4/lesson4.json',
  './data/hsk5/lesson1.json',
  './data/hsk5/lesson2.json',
  './data/hsk5/lesson3.json',
  './data/hsk5/lesson4.json',
  './data/hsk6/lesson1.json',
  './data/hsk6/lesson2.json',
  './data/hsk6/lesson3.json',
  './data/hsk6/lesson4.json',
  './manifest.json',
  './js/geese/goose.jpg'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE).then(cache =>
      Promise.allSettled(
        PRECACHE_ASSETS.map(url =>
          fetch(url, { cache: 'no-store' })
            .then(res => (res && res.ok ? cache.put(url, res) : null))
            .catch(() => null)
        )
      )
    )
  );
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== 'hsk_state_cache_v1' && k !== 'hsk_levels_cache_v2').map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== location.origin) return;

  const cleanReq = new Request(url.origin + url.pathname);
  const isMedia = /\.(jpg|jpeg|png|gif|webp|mp3|wav|svg|ico)$/i.test(url.pathname);

  if (isMedia) {
    event.respondWith(
      caches.match(cleanReq, { ignoreSearch: true }).then(cached => {
        if (cached) return cached;
        return fetch(cleanReq).then(res => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then(cache => cache.put(cleanReq, copy));
          }
          return res;
        }).catch(() => Response.error());
      })
    );
    return;
  }

  event.respondWith(
    fetch(event.request, { cache: 'no-store' })
      .then(res => {
        if (res && res.ok) {
          const copy1 = res.clone();
          const copy2 = res.clone();
          caches.open(CACHE).then(cache => {
            cache.put(event.request, copy1);
            cache.put(cleanReq, copy2);
          }).catch(() => {});
        }
        return res;
      })
      .catch(() =>
        caches.match(event.request, { ignoreSearch: true })
          .then(cached => cached || caches.match(cleanReq, { ignoreSearch: true }))
          .then(cached => cached || (event.request.mode === 'navigate' ? caches.match('./index.html') : Response.error()))
      )
  );
});
