/* Pegasus cache maintenance: refresh the app shell; retain existing downloaded videos. */
/* ==========================================================================
   PEGASUS PWA SERVICE WORKER - v3.21 (LOCAL-ONLY)
   Protocol: Cache-first after full local download, persistent same-origin assets
   Status: FINAL STABLE | ZERO WARMUP FALLBACK | FULL PROGRESS BRIDGE
   ========================================================================== */

const PEGASUS_STORAGE_VERSION = '323';
const CACHE_NAME = `pegasus-permanent-local-v${PEGASUS_STORAGE_VERSION}`;
const CACHE_META_URL = './__pegasus_permanent_cache_meta__.json';

const ASSETS_TO_CACHE = [
    './',
    './index.html',
    './style.css?v=center-20261204',
    './manifest.js',
    './manifest.webmanifest',
    './dialogs.js',
    './i18n.js',
    './data.js',
    './settings.js',
    './optimizer.js',
    './pegasusBrain.js',
    './dynamic.js',
    './progressUI.js',
    './weather.js',
    './backup.js',
    './inventoryHandler.js',
    './pegasusCore.js',
    './protcrea.js',
    './food.js',
    './foodRegistry.js',
    './slotRegistry.js',
    './dietAdvisor.js',
    './dietVariation.js',
    './extensions.js',
    './ems.js',
    './cardio.js',
    './calendar.js',
    './gallery.js',
    './partner.js',
    './achievements.js',
    './dragDrop.js',
    './reporting.js',
    './metabolicEngine.js',
    './weightTracker.js',
    './app.js',
    './debug.js',
    './auditUI.js',
    './mobile/mobile.html',
    './mobile/style.css',
    './mobile/pegasus-hero.webp',
    './mobile/diet-mobile.js',
    './mobile/cardio-mobile.js',
    './mobile/profile-mobile.js',
    './mobile/car-mobile.js',
    './mobile/parking-mobile.js',
    './mobile/inventory-mobile.js',
    './mobile/ems-mobile.js',
    './mobile/supplies-mobile.js',
    './mobile/finance-mobile.js',
    './mobile/social-mobile.js',
    './mobile/movies-mobile.js',
    './mobile/youtube-mobile.js',
    './mobile/weather-mobile.js',
    './mobile/shell-layout-mobile.js',
    './mobile/missions-mobile.js',
    './mobile/maintenance-mobile.js',
    './mobile/oracle-mobile.js',
    './mobile/lifting-mobile.js',
    './README.md',
    './RELEASE_NOTES.txt'
];

/* =========================
   HELPERS
========================= */
function isSameOrigin(url) {
    return url.origin === self.location.origin;
}

function isBypassHost(url) {
    return (
        url.hostname.includes('jsonbin.io') ||
        url.hostname.includes('googleapis.com') ||
        url.hostname.includes('emailjs.com') ||
        url.hostname.includes('fonts.googleapis.com') ||
        url.hostname.includes('fonts.gstatic.com')
    );
}

function isMediaAsset(pathname) {
    return /\.(mp4|webm|mov|mp3|png|jpg|jpeg|svg|woff2|gif|webp)$/i.test(pathname);
}

function isVideoAsset(pathname) {
    return /\.(mp4|webm|mov)$/i.test(pathname);
}

function isRangeRequest(request) {
    return !!request.headers.get('range');
}

function cleanCacheUrl(urlString) {
    const url = new URL(urlString, self.location.href);
    url.search = '';
    url.hash = '';
    return url;
}

function makeCacheRequest(urlString) {
    const url = cleanCacheUrl(urlString);
    return new Request(url.href, { credentials: 'same-origin' });
}

function isPegasusPermanentCacheName(name) {
    return (
        name === CACHE_NAME ||
        name.startsWith('pegasus-permanent-local-')
    );
}

async function findCachedAssetInPegasusCaches(request, url, { excludeCurrent = false } = {}) {
    if (!isSameOrigin(url)) return null;

    const cacheNames = await caches.keys();
    const candidates = cacheNames.filter(name => {
        if (!isPegasusPermanentCacheName(name)) return false;
        if (excludeCurrent && name === CACHE_NAME) return false;
        return true;
    });

    const cleanRequest = makeCacheRequest(url.href);

    for (const cacheName of candidates) {
        try {
            const cache = await caches.open(cacheName);
            const cached = await cache.match(cleanRequest, { ignoreSearch: true, ignoreVary: isVideoAsset(url.pathname) }) || await cache.match(request, { ignoreSearch: true });
            if (cached && (!isVideoAsset(url.pathname) || isCompleteCachedVideo(cached))) return { cacheName, response: cached.clone() };
        } catch (_) {}
    }

    return null;
}

async function copyCachedAssetToCurrentCache(request, response, url) {
    try {
        if (!response) return;
        const cache = await caches.open(CACHE_NAME);
        const cleanRequest = makeCacheRequest(url.href);
        await cache.put(cleanRequest, response.clone());
    } catch (_) {}
}

function isCompleteCachedVideo(response) {
    if (!response || response.status !== 200 || response.headers.has('content-range')) return false;
    const type = (response.headers.get('content-type') || '').toLowerCase();
    const size = Number(response.headers.get('content-length') || 0);
    return (!type || type.startsWith('video/') || type.includes('octet-stream')) && (!size || size > 1024);
}

function isCacheableResponse(response) {
    return !!response && response.status === 200 && response.type === 'basic';
}

async function notifyPegasusClients(message) {
    try {
        const allClients = await self.clients.matchAll({ includeUncontrolled: true });
        allClients.forEach(client => client.postMessage(message));
    } catch (_) {}
}

async function createRangeResponse(request, cachedResponse) {
    const rangeHeader = request.headers.get('range');
    const match = rangeHeader && rangeHeader.match(/bytes=(\d*)-(\d*)/);
    if (!match) return cachedResponse.clone();

    const blob = await cachedResponse.blob();
    const size = blob.size;
    let start;
    let end;

    if (match[1] === '' && match[2] !== '') {
        const suffixLength = parseInt(match[2], 10);
        start = Math.max(size - suffixLength, 0);
        end = size - 1;
    } else {
        start = match[1] ? parseInt(match[1], 10) : 0;
        end = match[2] ? parseInt(match[2], 10) : size - 1;
    }

    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end < start || start >= size) {
        return new Response('', {
            status: 416,
            statusText: 'Range Not Satisfiable',
            headers: { 'Content-Range': `bytes */${size}` }
        });
    }

    end = Math.min(end, size - 1);
    const sliced = blob.slice(start, end + 1);
    const headers = new Headers(cachedResponse.headers);
    headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
    headers.set('Accept-Ranges', 'bytes');
    headers.set('Content-Length', String(sliced.size));
    if (!headers.get('Content-Type')) headers.set('Content-Type', 'video/mp4');

    return new Response(sliced, {
        status: 206,
        statusText: 'Partial Content',
        headers
    });
}

function looksLikeValidAsset(url, response, blob) {
    if (!isCacheableResponse(response)) return false;
    if (!blob || blob.size <= 0) return false;

    const pathname = url.pathname.toLowerCase();
    const contentType = (response.headers.get('content-type') || '').toLowerCase();

    if (isVideoAsset(pathname)) {
        return blob.size > 1024 && (contentType.startsWith('video/') || contentType.includes('octet-stream')) && !response.headers.has('content-range');
    }

    if (isMediaAsset(pathname)) {
        if (/\.(png|jpg|jpeg|gif|webp)$/i.test(pathname)) return contentType.startsWith('image/');
        if (/\.svg$/i.test(pathname)) return contentType.includes('svg') || contentType.startsWith('image/');
        if (/\.(mp3)$/i.test(pathname)) return contentType.includes('audio');
        if (/\.woff2$/i.test(pathname)) return contentType.includes('font') || contentType.includes('octet-stream');
        return false;
    }

    return true;
}

async function cacheOnePermanentAsset(cache, urlString) {
    const url = cleanCacheUrl(urlString);
    if (!isSameOrigin(url) || isBypassHost(url)) {
        return { ok: false, skipped: true, reason: 'external' };
    }

    const request = makeCacheRequest(url.href);
    const existing = await cache.match(request, { ignoreSearch: true });
    if (existing && (!isVideoAsset(url.pathname) || isCompleteCachedVideo(existing))) {
        return { ok: true, cached: true, size: Number(existing.headers.get('content-length') || 0) };
    }

    // PEGASUS 294: do not redownload heavy videos after every app update.
    // If an older permanent cache already has the video/media file, migrate it
    // into the current cache and keep offline playback available immediately.
    if (isMediaAsset(url.pathname.toLowerCase())) {
        const migrated = await findCachedAssetInPegasusCaches(request, url, { excludeCurrent: true });
        if (migrated && migrated.response) {
            await cache.put(request, migrated.response.clone());
            return {
                ok: true,
                cached: true,
                migrated: true,
                from: migrated.cacheName,
                size: Number(migrated.response.headers.get('content-length') || 0)
            };
        }
    }

    const response = await fetch(request, { cache: 'reload' });
    const blob = await response.clone().blob();

    if (!looksLikeValidAsset(url, response, blob)) {
        return { ok: false, skipped: true, status: response.status, size: blob ? blob.size : 0 };
    }

    const headers = new Headers(response.headers);
    headers.set('Content-Length', String(blob.size));
    if (isVideoAsset(url.pathname.toLowerCase())) {
        headers.set('Accept-Ranges', 'bytes');
        if (!headers.get('Content-Type')) headers.set('Content-Type', 'video/mp4');
    }

    await cache.put(request, new Response(blob, {
        status: 200,
        statusText: 'OK',
        headers
    }));

    return { ok: true, cached: false, size: blob.size };
}

async function pruneRedundantPegasusCaches(currentCache) {
    // Never discard the last copy of an exercise video or image.
    for (const name of await caches.keys()) {
        if (name === CACHE_NAME || !name.startsWith('pegasus-permanent-local-')) continue;
        try {
            const oldCache = await caches.open(name);
            let preserve = false;
            for (const request of await oldCache.keys()) {
                const url = new URL(request.url);
                if (!isMediaAsset(url.pathname)) continue;
                if (!(await currentCache.match(makeCacheRequest(url.href), { ignoreSearch: true }))) {
                    preserve = true;
                    break;
                }
            }
            if (!preserve) await caches.delete(name);
        } catch (error) {
            console.warn('PEGASUS: retaining old cache after verification error', name, error);
        }
    }
}

async function getPermanentCacheMeta(cache, expectedSignature) {
    try {
        const response = await cache.match(makeCacheRequest(CACHE_META_URL), { ignoreSearch: true });
        if (!response) return null;
        const meta = await response.clone().json();
        if (!meta || meta.version !== PEGASUS_STORAGE_VERSION || meta.completed !== true || meta.signature !== expectedSignature) return null;
        return meta;
    } catch (_) {
        return null;
    }
}

async function setPermanentCacheMeta(cache, meta) {
    try {
        await cache.put(makeCacheRequest(CACHE_META_URL), new Response(JSON.stringify({
            ...meta,
            version: PEGASUS_STORAGE_VERSION,
            completed: true,
            completedAt: Date.now()
        }), {
            status: 200,
            statusText: 'OK',
            headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
        }));
    } catch (_) {}
}

async function runPermanentLocalDownload(extraUrls = []) {
    const cache = await caches.open(CACHE_NAME);
    const urls = Array.from(new Set([
        ...ASSETS_TO_CACHE,
        ...(Array.isArray(extraUrls) ? extraUrls : [])
    ].filter(Boolean)));

    const total = urls.length || 1;
    const signature = urls.map(x => cleanCacheUrl(x).pathname).sort().join('|');
    const existingMeta = await getPermanentCacheMeta(cache, signature);
    if (existingMeta && Number(existingMeta.total || 0) >= total) {
        const ready = Number(existingMeta.skipped || 0) === 0 && Number(existingMeta.ok || 0) >= total;
        // A temporary/missing file must not force a full cache scan every time
        // the application opens. Retry incomplete downloads after six hours.
        const retryLater = Number(existingMeta.skipped || 0) > 0 &&
            Number(existingMeta.nextRetryAt || 0) > Date.now();
        if (ready || retryLater) {
            await notifyPegasusClients({
                type: 'PEGASUS_PERMANENT_CACHE_COMPLETE',
                percent: 100,
                done: existingMeta.done || total,
                total,
                ok: Number(existingMeta.ok || 0),
                skipped: Number(existingMeta.skipped || 0),
                bytes: existingMeta.bytes || 0,
                cache: CACHE_NAME,
                status: ready ? 'already-local' : 'partial'
            });
            return;
        }
    }

    let done = 0;
    let ok = 0;
    let skipped = 0;
    let bytes = 0;

    await notifyPegasusClients({
        type: 'PEGASUS_PERMANENT_CACHE_PROGRESS',
        percent: 0,
        done,
        total,
        ok,
        skipped,
        bytes,
        status: 'starting'
    });

    for (const urlString of urls) {
        let result = { ok: false, skipped: true };
        try {
            result = await cacheOnePermanentAsset(cache, urlString);
        } catch (err) {
            result = { ok: false, skipped: true, reason: err && err.message ? err.message : 'error' };
            console.warn(`PEGASUS SW: local storage skipped: ${urlString}`, err);
        }

        done++;
        if (result.ok) ok++;
        else skipped++;
        if (result.size) bytes += result.size;

        const percent = Math.min(100, Math.round((done / total) * 100));
        await notifyPegasusClients({
            type: 'PEGASUS_PERMANENT_CACHE_PROGRESS',
            percent,
            done,
            total,
            ok,
            skipped,
            bytes,
            url: urlString,
            status: percent >= 100 ? (skipped ? 'partial' : 'complete') : 'downloading'
        });
    }

    // Persist both complete and partial audits. Incomplete audits are retried
    // later, without repeatedly scanning all existing video blobs at startup.
    await setPermanentCacheMeta(cache, {
        done, total, ok, skipped, bytes, signature,
        nextRetryAt: skipped ? Date.now() + 6 * 60 * 60 * 1000 : 0
    });
    if (skipped === 0) await pruneRedundantPegasusCaches(cache);

    await notifyPegasusClients({
        type: 'PEGASUS_PERMANENT_CACHE_COMPLETE',
        percent: 100,
        done,
        total,
        ok,
        skipped,
        bytes,
        cache: CACHE_NAME,
        status: skipped ? 'partial' : 'complete'
    });

    console.log(`✅ PEGASUS SW: permanent local storage complete ${ok}/${total} assets (${skipped} skipped).`);
}

// Local playback never waits for this optional background freshness check.
const VIDEO_VALIDATION_CACHE = 'pegasus-video-validation-v1';
const VIDEO_CHECK_INTERVAL = 24 * 60 * 60 * 1000;
const videoValidationInFlight = new Map();
const videoRetryAfter = new Map();

function videoContentLength(headers) {
    const raw = headers.get('content-length');
    if (raw === null || raw === '') return null;
    const n = Number(raw);
    return Number.isSafeInteger(n) && n > 0 ? n : null;
}

function videoValidatorsDiffer(local, remote) {
    const localSize = videoContentLength(local);
    const remoteSize = videoContentLength(remote);
    if (localSize !== null && remoteSize !== null && localSize !== remoteSize) return true;
    const localTag = local.get('etag'), remoteTag = remote.get('etag');
    if (localTag && remoteTag) return localTag !== remoteTag;
    const localDate = local.get('last-modified'), remoteDate = remote.get('last-modified');
    if (localDate && remoteDate) return localDate !== remoteDate;
    // Equal length without shared validators is not proof of equal contents.
    // Keep the local file rather than downloading it blindly.
    return false;
}

async function checkPegasusVideoVersion(url) {
    const key = url.href;
    if (videoValidationInFlight.has(key)) return videoValidationInFlight.get(key);
    if ((videoRetryAfter.get(key) || 0) > Date.now()) return 'retry-later';

    const work = (async () => {
        const cache = await caches.open(CACHE_NAME);
        const request = makeCacheRequest(key);
        let local = await cache.match(request, { ignoreSearch: true, ignoreVary: true });
        if (!local || local.status !== 200) {
            const older = await findCachedAssetInPegasusCaches(request, url, { excludeCurrent: true });
            local = older?.response || null;
        }
        if (!local || local.status !== 200) return 'not-local';

        const validationCache = await caches.open(VIDEO_VALIDATION_CACHE);
        const metadataKey = key + '?pegasus-video-checked=1';
        const checked = await validationCache.match(metadataKey);
        if (checked) {
            const checkedAt = Number(await checked.text());
            if (Number.isFinite(checkedAt) && Date.now() - checkedAt < VIDEO_CHECK_INTERVAL && checkedAt <= Date.now()) return 'recent';
        }

        const controller = new AbortController();
        let timeout = setTimeout(() => controller.abort(), 15000);
        try {
            const head = await fetch(key, { method: 'HEAD', cache: 'no-store', signal: controller.signal });
            if (!head.ok) throw Error('Video HEAD ' + head.status);
            let result = 'unchanged';
            if (videoValidatorsDiffer(local.headers, head.headers)) {
                // Full GET only for a known difference; never discard a working local file.
                clearTimeout(timeout);
                timeout = setTimeout(() => controller.abort(), 120000);
                const response = await fetch(key, { cache: 'no-store', signal: controller.signal });
                const blob = await response.clone().blob();
                const declared = videoContentLength(response.headers);
                const type = (response.headers.get('content-type') || '').toLowerCase();
                if (!looksLikeValidAsset(url, response, blob) ||
                    !type.startsWith('video/') ||
                    (!response.headers.get('content-encoding') && declared !== null && blob.size !== declared)) {
                    throw Error('Invalid replacement video');
                }
                const headers = new Headers(response.headers);
                headers.set('Content-Length', String(blob.size));
                headers.set('Accept-Ranges', 'bytes');
                await cache.put(request, new Response(blob, { status: 200, headers }));
                result = 'updated';
            }
            try { await validationCache.put(metadataKey, new Response(String(Date.now()))); } catch (_) {}
            return result;
        } finally {
            clearTimeout(timeout);
        }
    })().catch(() => {
        videoRetryAfter.set(key, Date.now() + 10 * 60 * 1000);
        return 'offline-or-error';
    }).finally(() => videoValidationInFlight.delete(key));

    videoValidationInFlight.set(key, work);
    return work;
}

async function revalidatePegasusVideos(mediaUrls) {
    const videoRoot = new URL('./videos/', self.location.href);
    const urls = new Map();
    for (const raw of Array.isArray(mediaUrls) ? mediaUrls : []) {
        try {
            const url = cleanCacheUrl(raw);
            if (url.origin === videoRoot.origin && url.pathname.startsWith(videoRoot.pathname) && isVideoAsset(url.pathname)) urls.set(url.href, url);
        } catch (_) {}
    }
    // Sequential, small HEAD requests. Never block startup or playback.
    for (const url of urls.values()) await checkPegasusVideoVersion(url);
}

async function getCachedResponseForRequest(request, url) {
    const cache = await caches.open(CACHE_NAME);
    // Media requests usually carry Range. Match the full locally stored asset
    // by its canonical URL, not by request headers that can differ from storage.
    const video = isVideoAsset(url.pathname.toLowerCase());
    let cached = await cache.match(video ? makeCacheRequest(url.href) : request,
        { ignoreSearch: true, ignoreVary: video });
    if (video && cached && !isCompleteCachedVideo(cached)) cached = null;

    // PEGASUS 294: video/media cache must survive version bumps.
    // Older permanent caches are searched before network, so an internet cut
    // during workout still shows the already downloaded exercise video.
    if (!cached && isMediaAsset(url.pathname.toLowerCase())) {
        const migrated = await findCachedAssetInPegasusCaches(request, url, { excludeCurrent: true });
        if (migrated && migrated.response && (!video || isCompleteCachedVideo(migrated.response))) {
            cached = migrated.response.clone();
            await copyCachedAssetToCurrentCache(request, migrated.response.clone(), url);
        }
    }

    if (!cached) return null;

    if (isVideoAsset(url.pathname.toLowerCase()) && isRangeRequest(request)) {
        return createRangeResponse(request, cached);
    }

    return cached.clone();
}

async function cacheNetworkResponse(request, response, url) {
    if (!isCacheableResponse(response)) return;

    const clone = response.clone();
    const blob = await clone.blob();
    if (!looksLikeValidAsset(url, response, blob)) return;

    const headers = new Headers(response.headers);
    headers.set('Content-Length', String(blob.size));
    if (isVideoAsset(url.pathname.toLowerCase())) headers.set('Accept-Ranges', 'bytes');

    const cache = await caches.open(CACHE_NAME);
    await cache.put(makeCacheRequest(url.href), new Response(blob, {
        status: 200,
        statusText: 'OK',
        headers
    }));
}

// A cold browser media request may return 206. Cache API cannot store partial
// responses. Complete the same file once in the background for future offline playback.
const pendingFullVideoDownloads = new Map();
async function ensureCompleteLocalVideo(url) {
    const key = cleanCacheUrl(url.href).href;
    if (pendingFullVideoDownloads.has(key)) return pendingFullVideoDownloads.get(key);
    const task = (async () => {
        const cache = await caches.open(CACHE_NAME);
        const request = makeCacheRequest(key);
        if (isCompleteCachedVideo(await cache.match(request, {ignoreSearch:true,ignoreVary:true}))) return true;
        const old = await findCachedAssetInPegasusCaches(request, url, {excludeCurrent:true});
        if (old && isCompleteCachedVideo(old.response)) {
            await copyCachedAssetToCurrentCache(request, old.response, url); return true;
        }
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 120000);
        try {
            const response = await fetch(request, {cache:'no-store',signal:controller.signal});
            const blob = await response.blob();
            const declared = videoContentLength(response.headers);
            if (!looksLikeValidAsset(url,response,blob) ||
                (!response.headers.get('content-encoding') && declared !== null && declared !== blob.size)) return false;
            const headers = new Headers(response.headers);
            headers.delete('Content-Encoding');headers.set('Content-Length',String(blob.size));headers.set('Accept-Ranges','bytes');
            await cache.put(request,new Response(blob,{status:200,headers}));return true;
        } finally {clearTimeout(timer);}
    })().catch(() => false).finally(() => pendingFullVideoDownloads.delete(key));
    pendingFullVideoDownloads.set(key,task);
    return task;
}

async function getOfflineNavigationFallback(pathname) {
    const cache = await caches.open(CACHE_NAME);
    const isMobileRoute = pathname.includes('/mobile') || pathname.endsWith('/mobile.html');
    const candidates = isMobileRoute
        ? ['./mobile/mobile.html', './index.html']
        : ['./index.html', './mobile/mobile.html'];

    for (const candidate of candidates) {
        const cached = await cache.match(makeCacheRequest(candidate), { ignoreSearch: true });
        if (cached) return cached.clone();
    }

    return new Response('Offline', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
}

/* =========================
   INSTALL / ACTIVATE
========================= */
self.addEventListener('install', (event) => {
    self.skipWaiting();
    event.waitUntil((async () => {
        const cache = await caches.open(CACHE_NAME);
        // On updates, refresh the small app shell even when cached.
        // 2026-11-28: refresh copyright in settings; preserve permanent video cache.
        // Keep the SAME permanent cache version: videos are never invalidated
        // or redownloaded simply because the application code changed.
        for (const assetUrl of ['./', './index.html', './style.css', './manifest.js', './app.js', './pegasusCore.js', './sw.js']) {
            try {
                const request = makeCacheRequest(assetUrl);
                const fresh = await fetch(request, { cache: 'reload' });
                if (isCacheableResponse(fresh)) {
                    await cache.put(request, fresh.clone());
                } else {
                    await cacheOnePermanentAsset(cache, assetUrl);
                }
            } catch (_) {
                try { await cacheOnePermanentAsset(cache, assetUrl); } catch (_) {}
            }
        }
        console.log('✅ PEGASUS SW: shell installed; waiting for permanent local download command.');
    })());
});

self.addEventListener('activate', (event) => {
    event.waitUntil((async () => {
        const keys = await caches.keys();
        await Promise.all(keys.map(key => {
            const isOldNonPermanentPegasusCache =
                key.startsWith('pegasus-shield') ||
                key.startsWith('pegasus-videos-');

            // PEGASUS 294: keep pegasus-permanent-local-* caches. They contain
            // heavy exercise videos and are used as offline fallback/migration
            // across app updates. Deleting them on every version bump caused
            // offline workouts to lose video playback.
            if (isOldNonPermanentPegasusCache && key !== CACHE_NAME) {
                console.log(`🧹 PEGASUS SW: deleting old non-permanent cache: ${key}`);
                return caches.delete(key);
            }
            return Promise.resolve();
        }));

        await self.clients.claim();
        console.log('✅ PEGASUS SW: clients claimed; cache-first local runtime active.');
    })());
});

/* =========================
   PERMANENT LOCAL STORAGE MESSAGES
========================= */
self.addEventListener('message', (event) => {
    const data = event.data || {};

    if (data.type === 'PEGASUS_REVALIDATE_VIDEOS') {
        event.waitUntil(revalidatePegasusVideos(data.mediaUrls));
        return;
    }

    if (
        data.type === 'PEGASUS_PERMANENT_CACHE_ALL' ||
        data.type === 'PEGASUS_BACKGROUND_CACHE_ALL'
    ) {
        event.waitUntil(runPermanentLocalDownload(data.mediaUrls || data.urls || []));
        return;
    }

    if (
        data.type === 'PEGASUS_PERMANENT_CACHE_MEDIA' ||
        data.type === 'PEGASUS_BACKGROUND_CACHE_MEDIA'
    ) {
        event.waitUntil(runPermanentLocalDownload(data.mediaUrls || data.urls || []));
    }
});

/* =========================
   FETCH ENGINE - CACHE FIRST / THEN NETWORK
========================= */
self.addEventListener('fetch', (event) => {
    const request = event.request;
    if (request.method !== 'GET') return;
    if (!request.url.startsWith('http')) return;

    const url = new URL(request.url);
    if (!isSameOrigin(url) || isBypassHost(url)) return;

    const pathname = url.pathname.toLowerCase();

    event.respondWith((async () => {
        let cached = null;
        try { cached = await getCachedResponseForRequest(request, url); }
        catch (error) { console.warn('PEGASUS: cache temporarily unavailable, using network', error); }
        if (cached) return cached;

        try {
            const networkResponse = await fetch(request, { cache: 'reload' });
            if (isVideoAsset(pathname) && networkResponse.status === 206) {
                event.waitUntil(ensureCompleteLocalVideo(url));
            } else {
                event.waitUntil(cacheNetworkResponse(request, networkResponse.clone(), url).catch(() => {}));
            }
            return networkResponse;
        } catch (err) {
            console.warn(`[PEGASUS SW]: local fallback for ${url.pathname}`, err);

            try {
                const lateCached = await getCachedResponseForRequest(request, url);
                if (lateCached) return lateCached;
            } catch (_) {}

            if (request.mode === 'navigate') {
                return getOfflineNavigationFallback(pathname);
            }

            return new Response('', { status: 404 });
        }
    })());
});
