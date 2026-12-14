import * as React from 'react';
import { listLocal, refreshToday, syncAll } from '@/lib/automatic-visits';
import { flushOutbox, OUTBOX_EVENT, readOutbox } from '@/lib/outbox';
import { readDayExtras } from '@/lib/field-day';
import { listEncrypted } from '@/lib/offline-storage';
import { getToday } from '@/lib/dates';

const REFRESH_INTERVAL = 5 * 60_000;
const SHELL_INTERVAL = 60 * 60_000;
const MAX_FAILURE_DELAY = 15 * 60_000;

async function prepareShell(): Promise<{ ok: boolean; updated: boolean }> {
    const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/panel' });
    const worker = registration.active ?? (await navigator.serviceWorker.ready).active;
    if (!worker) throw new Error('No se pudo activar el modo sin conexión.');
    return new Promise((resolve, reject) => {
        const channel = new MessageChannel();
        const timer = window.setTimeout(() => reject(new Error('La señal no alcanzó para guardar la app.')), 120_000);
        channel.port1.onmessage = (event) => {
            window.clearTimeout(timer);
            channel.port1.close();
            resolve(event.data);
        };
        worker.postMessage({ type: 'prepare-shell' }, [channel.port2]);
    });
}

/** Sincroniza en segundo plano y muestra en una línea cómo va el teléfono. */
export default function AutomaticVisitStatus({ userId }: { userId: string }) {
    const [pending, setPending] = React.useState(0);
    const [conflictId, setConflictId] = React.useState('');
    const [ready, setReady] = React.useState(false);
    const [working, setWorking] = React.useState(false);
    const [updated, setUpdated] = React.useState(false);
    const [error, setError] = React.useState('');
    const [rejected, setRejected] = React.useState('');
    const [legacy, setLegacy] = React.useState(false);

    React.useEffect(() => {
        let active = true;
        let running = false;
        let lastAttempt = 0;
        let lastRefresh = 0;
        let failures = 0;
        // Se renueva en cada carga: una versión nueva no puede dejar la copia sin sus archivos.
        let shellAt = 0;

        async function update() {
            try {
                const visits = await listLocal(userId);
                const count = visits.filter((visit) => visit.pending).length + readOutbox(userId).length;
                const conflict = visits.find((visit) => visit.conflict)?.id ?? '';
                const old = (await listEncrypted()).some((entry) => entry.pending && entry.userId === userId);
                const saved = 'caches' in window && Boolean(await caches.match('/panel')) &&
                    readDayExtras(userId)?.date === getToday();
                if (!active) return;
                setPending(count);
                setConflictId(conflict);
                setLegacy(old);
                setReady(saved);
            } catch {
                if (active) setError('El almacenamiento del teléfono no está disponible.');
            }
        }

        async function connected(force = false) {
            const retryDelay = failures
                ? Math.min(60_000 * 2 ** Math.min(failures - 1, 4), MAX_FAILURE_DELAY)
                : 60_000;
            if (!userId || !navigator.onLine || document.hidden || running ||
                (!force && Date.now() - lastAttempt < retryDelay)) return;
            running = true;
            lastAttempt = Date.now();
            if (active) setWorking(true);
            try {
                const sync = async () => {
                    await syncAll(userId);
                    const errors = await flushOutbox(userId);
                    if (errors.length && active) setRejected(errors.join(' '));
                    if (force || errors.length || Date.now() - lastRefresh >= REFRESH_INTERVAL ||
                        readDayExtras(userId)?.date !== getToday()) {
                        await refreshToday(userId);
                        lastRefresh = Date.now();
                    }
                    if (active) setError('');
                    if (!('serviceWorker' in navigator)) return;
                    if (!force && Date.now() - shellAt < SHELL_INTERVAL) return;
                    const result = await prepareShell();
                    if (!result.ok) throw new Error('La app todavía no quedó guardada para abrir sin señal.');
                    if (result.updated && active) setUpdated(true);
                    shellAt = Date.now();
                };
                if (navigator.locks) await navigator.locks.request(`jym-auto-refresh-${userId}`, sync);
                else await sync();
                failures = 0;
            } catch (reason) {
                failures++;
                console.warn('[offline.refresh]', reason);
                if (active) setError(reason instanceof Error && reason.name === 'Error'
                    ? reason.message : 'Señal débil: se reintentará solo.');
            } finally {
                running = false;
                if (active) setWorking(false);
                await update();
            }
        }

        void update();
        void connected();
        const onOnline = () => { failures = 0; void connected(true); };
        const onRetry = () => { void connected(true); };
        const onFocus = () => { void connected(); };
        const onChange = () => { void update(); };
        window.addEventListener('online', onOnline);
        window.addEventListener('offline', onChange);
        window.addEventListener('jym-prepare-now', onRetry);
        window.addEventListener('focus', onFocus);
        window.addEventListener('jym-visits-changed', onChange);
        window.addEventListener(OUTBOX_EVENT, onChange);
        const interval = window.setInterval(() => { void connected(); }, 60_000);
        return () => {
            active = false;
            window.removeEventListener('online', onOnline);
            window.removeEventListener('offline', onChange);
            window.removeEventListener('jym-prepare-now', onRetry);
            window.removeEventListener('focus', onFocus);
            window.removeEventListener('jym-visits-changed', onChange);
            window.removeEventListener(OUTBOX_EVENT, onChange);
            window.clearInterval(interval);
        };
    }, [userId]);

    const problem = Boolean(conflictId || rejected);
    const label = conflictId ? 'Revisar conflicto'
        : pending ? `${pending} ${pending === 1 ? 'cambio' : 'cambios'} por enviar`
            : working ? 'Actualizando…'
                : ready ? 'Al día · funciona sin señal' : 'Aún no está listo sin señal';

    return (
        <div role="status" className={`mb-4 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
            problem ? 'border-red-200 bg-red-50 text-red-900'
                : ready && !pending ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
            <div className="flex flex-wrap items-center justify-between gap-x-3">
                <span>{label}</span>
                <span className="flex flex-wrap gap-3">
                    {updated && <button type="button" className="min-h-9 underline"
                        onClick={() => window.location.reload()}>Actualizar app</button>}
                    {conflictId && <a href={`/panel#visita/${conflictId}`} className="flex min-h-9 items-center underline">
                        Ver visita
                    </a>}
                    <button type="button" disabled={working} className="min-h-9 underline disabled:opacity-50"
                        onClick={() => { setRejected(''); window.dispatchEvent(new Event('jym-prepare-now')); }}>
                        Sincronizar
                    </button>
                </span>
            </div>
            {rejected && <p className="pb-1">No se pudo enviar: {rejected}</p>}
            {error && !ready && <p className="pb-1">{error}</p>}
            {error.startsWith('La sesión venció') && <a href="/panel/login" className="block pb-1 underline">
                Volver a entrar
            </a>}
            {legacy && <a href="/panel/sin-conexion" className="block pb-1 underline">
                Hay cierres del sistema anterior con PIN; ábrelos para sincronizarlos.
            </a>}
        </div>
    );
}
