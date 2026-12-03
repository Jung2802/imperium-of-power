// Offline-Speicher: Beim ersten Öffnen wird alles geladen, danach läuft das Spiel ohne Internet.
const VERSION = 'imperium-v12';
const FILES = [
  './', 'assets/fonts/cinzel-latin-400-normal.woff2', 'assets/fonts/cinzel-latin-600-normal.woff2', 'assets/fonts/cinzel-latin-700-normal.woff2',
  'assets/fonts/inter-latin-400-normal.woff2', 'assets/fonts/inter-latin-500-normal.woff2', 'assets/fonts/inter-latin-600-normal.woff2',
  'assets/img/apple-touch-icon.png', 'assets/img/belagerung-hoch.webp', 'assets/img/belagerung.webp', 'assets/img/ev_aufstand.webp', 'assets/img/ev_brand.webp',
  'assets/img/ev_ernte.webp', 'assets/img/ev_gesandter.webp', 'assets/img/ev_haendler.webp', 'assets/img/ev_orakel.webp', 'assets/img/ev_pest.webp',
  'assets/img/ev_soeldner.webp', 'assets/img/ev_verrat.webp', 'assets/img/ev_winter.webp', 'assets/img/f_azteken-breit.webp', 'assets/img/f_azteken.webp',
  'assets/img/f_barbaren-breit.webp', 'assets/img/f_barbaren.webp', 'assets/img/f_germanen-breit.webp', 'assets/img/f_germanen.webp', 'assets/img/f_inka-breit.webp',
  'assets/img/f_inka.webp', 'assets/img/f_karthago-breit.webp', 'assets/img/f_karthago.webp', 'assets/img/f_mongolen-breit.webp', 'assets/img/f_mongolen.webp',
  'assets/img/f_ritter-breit.webp', 'assets/img/f_ritter.webp', 'assets/img/f_samurai-breit.webp', 'assets/img/f_samurai.webp', 'assets/img/f_sparta-breit.webp',
  'assets/img/f_sparta.webp', 'assets/img/icon-192.png', 'assets/img/icon-512.png', 'assets/img/icon-maskable-512.png', 'assets/img/karriere-hoch.webp',
  'assets/img/karriere.webp', 'assets/img/kommandant-portrait.webp', 'assets/img/kommandant.webp', 'assets/img/legion-hoch.webp', 'assets/img/legion.webp',
  'assets/img/niederlage-hoch.webp', 'assets/img/niederlage.webp', 'assets/img/og.jpg', 'assets/img/schatz.webp', 'assets/img/schmiede.webp',
  'assets/img/senat.webp', 'assets/img/triumph-hoch.webp', 'assets/img/triumph.webp', 'assets/store/1-menu.webp', 'assets/store/2-karriere.webp',
  'assets/store/4-schlacht.webp', 'CNAME', 'css/career.css', 'css/legal.css', 'css/style.css', 'datenschutz.html', 'impressum.html', 'index.html',
  'js/ai.js', 'js/audio.js', 'js/career-ui.js', 'js/career.js', 'js/config.js', 'js/diplomatie.js', 'js/engine.js', 'js/laender/aegypten.js',
  'js/laender/afghanistan.js', 'js/laender/alaska.js', 'js/laender/alberta.js', 'js/laender/argentinien.js', 'js/laender/brasilien.js',
  'js/laender/britannien.js', 'js/laender/china.js', 'js/laender/groenland.js', 'js/laender/index.js', 'js/laender/indien.js', 'js/laender/indonesien.js',
  'js/laender/irkutsk.js', 'js/laender/island.js', 'js/laender/jakutsk.js', 'js/laender/japan.js', 'js/laender/kamtschatka.js', 'js/laender/kongo.js',
  'js/laender/madagaskar.js', 'js/laender/mittelamerika.js', 'js/laender/mongolei.js', 'js/laender/nahost.js', 'js/laender/neuguinea.js',
  'js/laender/nordafrika.js', 'js/laender/nordeuropa.js', 'js/laender/nwt.js', 'js/laender/ontario.js', 'js/laender/ostafrika.js', 'js/laender/ostaustralien.js',
  'js/laender/ostusa.js', 'js/laender/peru.js', 'js/laender/quebec.js', 'js/laender/siam.js', 'js/laender/sibirien.js', 'js/laender/skandinavien.js',
  'js/laender/suedafrika.js', 'js/laender/suedeuropa.js', 'js/laender/ukraine.js', 'js/laender/ural.js', 'js/laender/venezuela.js', 'js/laender/westaustralien.js',
  'js/laender/westeuropa.js', 'js/laender/westusa.js', 'js/map-data.js', 'js/ui.js', 'manifest.webmanifest', 'robots.txt', 'sitemap.xml',
];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Erst Netz (damit Updates ankommen), sonst Speicher
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
