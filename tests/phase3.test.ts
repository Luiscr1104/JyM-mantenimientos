import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { offlineSyncSchema } from '../src/lib/offline-visit';
import { hasOfflinePage, isOfflinePage } from '../src/lib/offline-navigation';
import { isObsoleteLocalVisit, syncBody, type LocalVisit } from '../src/lib/automatic-visits';
import { emptyChecklist, getCompletionIssue } from '../src/lib/visit-work';

const valid = () => ({
    syncId: '208663c1-b445-413a-bd39-79335946319d',
    visitId: 'a8aff1e6-7759-494c-9423-6a6a3fbd2e26',
    expectedUpdatedAt: '2026-11-19T12:00:00.000Z',
    startedAt: '2026-11-19T12:01:00.000Z',
    pumpStartedAt: '2026-11-19T12:02:00.000Z',
    pumpStoppedAt: '2026-11-19T12:30:00.000Z',
    completedAt: '2026-11-19T13:00:00.000Z',
    work: {
        workTypes: ['routine'],
        checklist: emptyChecklist(),
        notes: '',
        pendingReason: 'Faltó una tarea por falta de acceso.',
    },
    products: [{ product: 'granulated_chlorine', quantity: 20 }],
    existingProducts: [],
});

test('los cierres offline exigen estructura y productos válidos', () => {
    assert.equal(offlineSyncSchema.safeParse(valid()).success, true);
    assert.equal(offlineSyncSchema.safeParse({ ...valid(), syncId: 'no-id' }).success, false);
    assert.equal(offlineSyncSchema.safeParse({ ...valid(), products: [{ product: 'caustic_base', quantity: -3 }] }).success, false);
});

test('el progreso parcial se puede enviar antes del cierre y validar eliminaciones', () => {
    const partial = { ...valid(), completedAt: null, pumpStoppedAt: null };
    const parsed = offlineSyncSchema.parse(partial);
    assert.equal(parsed.completedAt, null);
    assert.deepEqual(parsed.removedProducts, []);
    assert.equal(offlineSyncSchema.safeParse({ ...partial, removedProducts: [-1] }).success, false);
    assert.equal(offlineSyncSchema.safeParse({ ...partial, removedProducts: [100] }).success, false);
});

test('la cola incluye el identificador estable, cambios y productos eliminados', () => {
    const source = {
        ...valid(), id: valid().visitId, ownerId: 'user-1', propertyName: 'Prueba',
        address: '', gateCode: null, accessNotes: null, pumpNotes: null,
        date: '2026-11-19', status: 'in_progress', pending: true,
        products: [{ product: 'granulated_chlorine', quantity: 5 }],
        addedProducts: [{ product: 'granulated_chlorine', quantity: 20 }],
        removedProducts: [0],
    } as LocalVisit;
    const body = syncBody(source);
    assert.deepEqual(body.removedProducts, [0]);
    assert.deepEqual(body.existingProducts, source.products);
    assert.deepEqual(body.products, source.addedProducts);
    assert.equal(body.syncId, source.syncId);
});

test('un día sin visitas vigentes descarta solo copias locales sin trabajo pendiente', () => {
    const source = {
        ...valid(), id: valid().visitId, ownerId: 'user-1', propertyName: 'Prueba',
        address: '', gateCode: null, accessNotes: null, pumpNotes: null,
        date: '2026-11-22', status: 'scheduled', pending: false, completedAt: null,
        products: [], addedProducts: [], removedProducts: [],
    } as LocalVisit;
    const date = '2026-11-22';
    assert.equal(isObsoleteLocalVisit(source, date, new Set()), true);
    assert.equal(isObsoleteLocalVisit(source, date, new Set([source.id])), false);
    assert.equal(isObsoleteLocalVisit(source, '2026-11-23', new Set()), false);
    assert.equal(isObsoleteLocalVisit({ ...source, pending: true }, date, new Set()), false);
    assert.equal(isObsoleteLocalVisit({ ...source, conflict: 'Revisar' }, date, new Set()), false);
    assert.equal(isObsoleteLocalVisit({ ...source, completedAt: '2026-11-22T13:00:00Z' }, date, new Set()), false);
});

test('el service worker guarda «Mi día», no respuestas API, y avisa sobre cierre pendiente', () => {
    const sw = readFileSync('public/sw.js', 'utf8');
    assert.match(sw, /prepare-shell/);
    assert.match(sw, /request\.mode === 'navigate'/);
    assert.match(sw, /visita\//);
    assert.match(readFileSync('src/components/panel/VisitWorkspace.tsx', 'utf8'), /pendiente de confirmar en el servidor/);
    // «Mi día» no puede depender de la base de datos: se sirve desde el teléfono.
    assert.doesNotMatch(readFileSync('src/pages/panel/index.astro', 'utf8'), /@\/server\//);
    assert.match(readFileSync('src/components/panel/AutomaticVisitStatus.tsx', 'utf8'), /refreshToday\(userId\)/);
});

test('una caché llena no impide mostrar la página recibida por internet', async () => {
    type TestFetchEvent = {
        request: { method: string; url: string; mode: string };
        respondWith: (response: Promise<Response>) => void;
        waitUntil: (job: Promise<unknown>) => void;
    };
    const handlers = new Map<string, (event: TestFetchEvent) => void>();
    runInNewContext(readFileSync('public/sw.js', 'utf8'), {
        self: {
            location: { origin: 'https://jym-mantenimientos.vercel.app' },
            addEventListener: (type: string, handler: (event: TestFetchEvent) => void) => handlers.set(type, handler),
        },
        caches: {
            open: async () => ({ put: async () => { throw new Error('QuotaExceededError'); } }),
            match: async () => null,
        },
        fetch: async () => new Response('<h1>Hoy</h1>', { headers: { 'content-type': 'text/html' } }),
        Response, URL, AbortSignal, setTimeout, console: { warn: () => {} },
    });
    let received: Promise<Response> | undefined;
    const jobs: Promise<unknown>[] = [];
    handlers.get('fetch')!({
        request: { method: 'GET', mode: 'navigate', url: 'https://jym-mantenimientos.vercel.app/panel' },
        respondWith: (response) => { received = response; },
        waitUntil: (job) => { jobs.push(job); },
    });
    assert.ok(received);
    assert.equal(await (await received).text(), '<h1>Hoy</h1>');
    await Promise.all(jobs);
});

type FetchEvent = {
    request: { method: string; url: string; mode: string };
    respondWith: (response: Promise<Response>) => void;
    waitUntil: (job: Promise<unknown>) => void;
};

/** Ejecuta una navegación contra el service worker real. */
async function navigateWith(url: string, network: () => Promise<Response>, saved: boolean) {
    const handlers = new Map<string, (event: FetchEvent) => void>();
    runInNewContext(readFileSync('public/sw.js', 'utf8'), {
        self: {
            location: { origin: 'https://jym.test' },
            addEventListener: (type: string, handler: (event: FetchEvent) => void) => handlers.set(type, handler),
        },
        caches: { match: async () => saved ? new Response('Mi día guardado') : null },
        fetch: network,
        Response, URL, AbortSignal, Intl, setTimeout, clearTimeout, console: { warn: () => {} },
    });
    let received!: Promise<Response>;
    handlers.get('fetch')!({
        request: { method: 'GET', mode: 'navigate', url: `https://jym.test${url}` },
        respondWith: (response) => { received = response; },
        waitUntil: () => {},
    });
    return received;
}

const offline = async (): Promise<Response> => { throw new Error('Sin conexión'); };
const visitPath = '/panel/visitas/a8aff1e6-7759-494c-9423-6a6a3fbd2e26';

test('Hoy sale del teléfono sin esperar a la red', async () => {
    const response = await navigateWith('/panel', () => new Promise(() => {}), true);
    assert.equal(await response.text(), 'Mi día guardado');
});

test('sin página preparada ni red se muestra un error con salida, no un spinner infinito', async () => {
    const response = await navigateWith('/panel/agenda', offline, false);
    assert.equal(response.status, 503);
    assert.match(await response.text(), /Esta página no está disponible sin conexión/);
});

test('sin red las secciones no preparadas permanecen en la pantalla actual', async () => {
    const date = '2026-11-23';
    const visit = visitPath;
    const read = async (path: string) => path === '/panel' ? new Response('Preparada') : undefined;
    for (const path of ['/panel/agenda', '/panel/reportes', '/panel/clientes', '/panel/resumen',
        '/panel/ajustes', '/panel/leads', '/panel/sin-conexion']) {
        assert.equal(isOfflinePage(path), false);
        assert.equal(await hasOfflinePage(path, '', date, read), false);
    }
    assert.equal(await hasOfflinePage('/panel', '', date, read), true);
    assert.equal(await hasOfflinePage('/panel', '?accion=cerrar', date, read), true);
    assert.equal(await hasOfflinePage('/panel/ruta', `?date=${date}`, date, read), true);
    assert.equal(await hasOfflinePage(visit, '', date, read), true);
    assert.equal(await hasOfflinePage(`${visit}/editar`, '', date, read), false);
    assert.equal(await hasOfflinePage(visit, '?servidor=1', date, read), false);
    assert.equal(await hasOfflinePage('/panel/ruta', '?date=2026-11-22', date, read), false);
    assert.equal(await hasOfflinePage('/panel', '', date, async () => undefined), false);
    const layout = readFileSync('src/layouts/PanelLayout.astro', 'utf8');
    assert.match(layout, /event\.preventDefault\(\);\s*void \(async \(\) =>/);
    assert.match(layout, /showOfflineNotice\(\)/);
    assert.match(layout, /method: 'HEAD', cache: 'no-store'/);
});

test('Ruta no presenta el recorrido de otro día cuando falta red', async () => {
    const response = await navigateWith('/panel/ruta?date=2000-01-01', offline, true);
    assert.equal(response.status, 503);
});

test('sin señal o con error del servidor, una visita se abre dentro de «Mi día»', async () => {
    for (const network of [offline, async () => new Response('Fallo', { status: 503 })]) {
        const response = await navigateWith(`${visitPath}?accion=llegada`, network, true);
        assert.equal(response.status, 302);
        assert.equal(response.headers.get('location'),
            'https://jym.test/panel?accion=llegada#visita/a8aff1e6-7759-494c-9423-6a6a3fbd2e26');
    }
});

test('pedir la versión del servidor no la cambia por la del teléfono', async () => {
    const response = await navigateWith(`${visitPath}?servidor=1`, offline, true);
    assert.equal(response.status, 503);
});

test('«Mi día» solo se guarda cuando todos sus recursos ya están en el teléfono', async () => {
    type MessageEvent = {
        data: { type: string };
        ports: Array<{ postMessage: (data: any) => void }>;
        waitUntil: (job: Promise<unknown>) => void;
    };
    const handlers = new Map<string, (event: MessageEvent) => void>();
    const stored = new Map<string, Response>();
    const files: Record<string, [string, string]> = {
        '/panel': ['text/html', `<link href="/_astro/app.css"><astro-island component-url="/_astro/campo.js"
            renderer-url="/_astro/react.js"></astro-island>`],
        '/_astro/app.css': ['text/css', '@font-face{src:url(/_astro/inter.woff2)}'],
        '/_astro/campo.js': ['text/javascript', 'const m=()=>import("./mapa.js"),d=["_astro/mapa.css"];'],
        '/_astro/react.js': ['text/javascript', ''],
        '/_astro/mapa.js': ['text/javascript', ''],
        '/_astro/mapa.css': ['text/css', ''],
        '/_astro/inter.woff2': ['font/woff2', ''],
    };
    let broken = '/_astro/mapa.js';
    const cache = {
        put: async (path: string, response: Response) => { stored.set(path, response.clone()); },
        match: async (path: string) => stored.get(path)?.clone(),
    };
    runInNewContext(readFileSync('public/sw.js', 'utf8'), {
        self: {
            location: { origin: 'https://jym.test' },
            addEventListener: (type: string, handler: (event: MessageEvent) => void) => handlers.set(type, handler),
        },
        caches: { open: async () => cache },
        fetch: async (path: string) => path === broken || !files[path]
            ? new Response('', { status: 404 })
            : new Response(files[path][1], { headers: { 'content-type': files[path][0] } }),
        Response, URL, AbortSignal, console: { warn: () => {} },
    });
    const prepare = async () => {
        let reply!: (value: any) => void;
        const result = new Promise<any>((resolve) => { reply = resolve; });
        handlers.get('message')!({
            data: { type: 'prepare-shell' }, ports: [{ postMessage: reply }], waitUntil: () => {},
        });
        const data = await result;
        await new Promise((resolve) => setImmediate(resolve));
        return data;
    };
    assert.equal((await prepare()).ok, false);
    assert.equal(stored.has('/panel'), false);
    broken = '';
    assert.equal((await prepare()).ok, true);
    assert.deepEqual([...stored.keys()].sort(), Object.keys(files).sort());
});

test('el protocolo de salida se mantiene antes de sincronizar', () => {
    const checklist = emptyChecklist();
    assert.match(getCompletionIssue(checklist, valid().work.pendingReason, false, ['routine'])!, /tres pasos/);
    checklist.exitEquipment = true;
    checklist.exitTools = true;
    checklist.exitAccess = true;
    assert.match(getCompletionIssue(checklist, valid().work.pendingReason, true, ['routine'])!, /bomba/);
    assert.equal(getCompletionIssue(checklist, valid().work.pendingReason, false, ['routine']), null);
});

test('el manifiesto de la PWA instalada abre el panel', () => {
    const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));
    assert.equal(manifest.start_url, '/panel');
    assert.equal(manifest.display, 'standalone');
    assert.ok(manifest.icons.some((icon: { src: string }) => icon.src === '/brand-icon-192.png'));
});

test('las tablas nuevas y el historial de eventos mantienen RLS', () => {
    const sql = readFileSync('drizzle/0007_wandering_black_tarantula.sql', 'utf8') +
        readFileSync('drizzle/0008_typical_firelord.sql', 'utf8');
    for (const table of ['push_subscriptions', 'reminder_deliveries', 'offline_visit_syncs', 'visit_events']) {
        assert.ok(sql.includes(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY;`));
    }
});
