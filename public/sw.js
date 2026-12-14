// Para abrir visitas sin internet se guardan únicamente páginas del panel autenticado
// y recursos estáticos; las respuestas de API y credenciales nunca se cachean.
const CACHE = 'jym-panel-static-v7';
const PAGES = 'jym-panel-pages-v4';
// Los binarios de la voz (wasm + datos de espeak) pesan ~30 MB y no cambian
// entre versiones de la app; si se borraran al actualizar, se descargarían otra vez.
const PIPER = 'jym-piper-assets-v1';
// Espera máxima antes de cambiar a lo guardado en el teléfono.
const NAVIGATION_WAIT = 4000;
const dateFormat = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Costa_Rica', year: 'numeric', month: '2-digit', day: '2-digit',
});
function today() {
    const parts = Object.fromEntries(dateFormat.formatToParts(new Date()).map(({ type, value }) => [type, value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
}
let privateEpoch = 0;
let shellJob = null;
// `/panel` es la pantalla «Mi día»: no trae datos del servidor, los lee del teléfono.
const SHELL = '/panel';
const VISIT = /^\/panel\/visitas\/([0-9a-f-]{36})$/;
// Astro carga las islas con component-url y renderer-url, no con src.
const HTML_ASSETS = /(?:src|href|component-url|renderer-url|before-hydration-url)="(\/_astro\/[^"]+)"/g;
const JS_IMPORTS = /(?:from\s*|import\s*|import\()(["'])(\.\/[^"']+)\1/g;
// Vite lista el CSS de los componentes diferidos como texto dentro del JavaScript.
const LAZY_CSS = /["'](_astro\/[^"']+\.css)["']/g;
const CSS_URLS = /url\((["']?)(\/_astro\/[^"')]+)\1\)/g;

function unavailable() {
    return new Response(`<!doctype html><html lang="es"><meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Sin conexión | JyM</title><body style="font:16px system-ui;padding:24px">
        <h1>Esta página no está disponible sin conexión</h1>
        <p>El trabajo ya guardado en el teléfono no se borra. Vuelve a Hoy cuando recuperes la señal.</p>
        <a href="/panel">Ir a Hoy</a> · <a href="">Reintentar</a></body></html>`,
        { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } });
}

function isHtml(response) {
    return response.ok && !response.redirected && response.headers.get('content-type')?.includes('text/html');
}

async function navigate(event) {
    const url = new URL(event.request.url);
    const path = url.pathname;
    const visit = VISIT.exec(path);
    const cached = path === SHELL ? await caches.match(SHELL) : null;
    const network = () => fetch(event.request, { signal: AbortSignal.timeout(15_000) });
    // «Mi día» sale siempre del teléfono; la copia se renueva con prepare-shell.
    if (cached) return cached;

    // Con señal débil, Ruta de hoy y una visita no preparada se abren en «Mi día».
    const routeDate = url.searchParams.get('date');
    // `servidor=1` pide expresamente la versión del servidor (comparar un conflicto, ver historial).
    const fallback = !url.searchParams.has('servidor') &&
        (visit || (path === '/panel/ruta' && (!routeDate || routeDate === today())));
    if (!fallback || !await caches.match(SHELL)) {
        try { return await network(); } catch { return unavailable(); }
    }
    const action = url.searchParams.get('accion');
    const target = `${url.origin}${SHELL}${action ? `?accion=${encodeURIComponent(action)}` : ''}#${
        visit ? `visita/${visit[1]}` : 'ruta'}`;
    let timer;
    try {
        const response = await Promise.race([
            network(),
            new Promise((resolve) => { timer = setTimeout(() => resolve(null), NAVIGATION_WAIT); }),
        ]);
        return response && response.status < 500 ? response : Response.redirect(target, 302);
    } catch {
        return Response.redirect(target, 302);
    } finally {
        clearTimeout(timer);
    }
}

const assetRefs = (html) => [...new Set([...html.matchAll(HTML_ASSETS)].map((match) => match[1]))].sort();

/** Guarda la pantalla «Mi día» solo cuando todos sus recursos ya están en el teléfono. */
async function prepareShell() {
    const epoch = privateEpoch;
    const pages = await caches.open(PAGES);
    const assets = await caches.open(CACHE);
    const response = await fetch(SHELL, {
        credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(20_000),
    });
    if (!isHtml(response)) return { ok: false, updated: false };
    const html = await response.clone().text();
    const queue = [...assetRefs(html), ...[...html.matchAll(CSS_URLS)].map((match) => match[2])];
    const previous = await pages.match(SHELL);
    const updated = Boolean(previous) && assetRefs(await previous.text()).join() !== assetRefs(html).join();
    const seen = new Set();
    while (queue.length && seen.size < 250) {
        const path = queue.shift();
        if (seen.has(path)) continue;
        seen.add(path);
        let asset = await assets.match(path);
        if (!asset) {
            asset = await fetch(path, { signal: AbortSignal.timeout(20_000) });
            if (!asset.ok) return { ok: false, updated: false };
            await assets.put(path, asset.clone());
        }
        if (path.endsWith('.js')) {
            const code = await asset.text();
            for (const match of code.matchAll(JS_IMPORTS)) {
                const imported = new URL(match[2], new URL(path, self.location.origin)).pathname;
                if (imported.startsWith('/_astro/')) queue.push(imported);
            }
            for (const match of code.matchAll(LAZY_CSS)) {
                queue.push(`/${match[1]}`);
            }
        } else if (path.endsWith('.css')) {
            for (const match of (await asset.text()).matchAll(CSS_URLS)) queue.push(match[2]);
        }
    }
    if (queue.length || epoch !== privateEpoch) return { ok: false, updated: false };
    await pages.put(SHELL, response);
    return { ok: true, updated };
}
const STATIC = ['/brand-icon-192.png', '/brand-icon-512.png', '/brand-badge.png'];

self.addEventListener('install', (event) => {
    event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(STATIC)));
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(Promise.all([
        caches.keys().then((keys) =>
            Promise.all(keys.filter((key) => (key.startsWith('jym-panel-static-') && key !== CACHE) ||
                (key.startsWith('jym-panel-pages-') && key !== PAGES) ||
                (key.startsWith('jym-piper-assets-') && key !== PIPER))
                .map((key) => caches.delete(key)))),
        self.clients.claim(),
    ]));
});

self.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
    const path = new URL(request.url).pathname;
    if (request.mode === 'navigate' && (path === '/panel' || path.startsWith('/panel/'))) {
        if (path !== '/panel/login') event.respondWith(navigate(event));
        return;
    }
    if (path.startsWith('/piper/')) {
        event.respondWith((async () => {
            const cache = await caches.open(PIPER).catch(() => null);
            const cached = await cache?.match(request).catch(() => null);
            if (cached) return cached;
            const response = await fetch(request);
            if (cache && response.ok) {
                const copy = response.clone();
                event.waitUntil(cache.put(request, copy)
                    .catch((error) => console.warn('No se pudo guardar la voz offline:', error)));
            }
            return response;
        })());
        return;
    }
    if (!path.startsWith('/_astro/') && !STATIC.includes(path)) return;
    event.respondWith((async () => {
        const cache = await caches.open(CACHE).catch(() => null);
        const cached = await cache?.match(request).catch(() => null);
        if (cached) return cached;
        const response = await fetch(request);
        if (cache && response.ok && response.type === 'basic') {
            const copy = response.clone();
            event.waitUntil(cache.put(request, copy)
                .catch((error) => console.warn('No se pudo guardar el recurso offline:', error)));
        }
        return response;
    })());
});

self.addEventListener('message', (event) => {
    if (event.data?.type === 'clear-private') {
        privateEpoch++;
        event.waitUntil(caches.delete(PAGES));
    }
    if (event.data?.type === 'prepare-shell') {
        shellJob ??= prepareShell().finally(() => { shellJob = null; });
        event.waitUntil(shellJob.then(
            (result) => event.ports[0]?.postMessage(result),
            (error) => {
                console.warn('No se pudo preparar la copia offline:', error);
                event.ports[0]?.postMessage({ ok: false, updated: false });
            },
        ));
    }
});

self.addEventListener('push', (event) => {
    if (!event.data) return;
    let data;
    try { data = event.data.json(); } catch { return; }
    const path = typeof data.path === 'string' && /^\/panel[/#]/.test(data.path)
        ? data.path : '/panel';
    event.waitUntil(self.registration.showNotification(data.title || 'Recordatorio JyM', {
        body: data.body || 'Revisa el panel.',
        icon: '/brand-icon-192.png',
        badge: '/brand-badge.png',
        tag: data.tag || undefined,
        data: { path },
    }));
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const path = event.notification.data?.path || '/panel';
    const target = new URL(path, self.location.origin).href;
    event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
        const open = clients.find((client) => new URL(client.url).href === target);
        if (open) return open.focus();
        return self.clients.openWindow(path);
    }));
});
