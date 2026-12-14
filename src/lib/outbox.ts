import type { OpenWaterTask } from '@/components/panel/WaterFillWidget';
import { listLocal, syncAll } from './automatic-visits';
import { readDayExtras, saveDayExtras } from './field-day';

/** Acciones hechas sin señal que se envían en orden al recuperarla. */
export type OutboxAction =
    | { type: 'water-open'; id: string; visitId?: string; propertyId?: string; propertyName: string; minutes: number; at: string }
    | { type: 'water-close'; id: string; at: string }
    | { type: 'reminder-done'; id: string };

export const OUTBOX_EVENT = 'jym-outbox-changed';
const key = (userId: string) => `jym-outbox-${userId}`;

export function readOutbox(userId: string): OutboxAction[] {
    try { return JSON.parse(localStorage.getItem(key(userId)) ?? '[]'); } catch { return []; }
}

function writeOutbox(userId: string, actions: OutboxAction[]) {
    localStorage.setItem(key(userId), JSON.stringify(actions));
    window.dispatchEvent(new Event(OUTBOX_EVENT));
}

export function enqueue(userId: string, action: OutboxAction) {
    writeOutbox(userId, [...readOutbox(userId), action]);
}

export function clearOutbox(userId: string) {
    localStorage.removeItem(key(userId));
}

export function applyWater(tasks: OpenWaterTask[], actions: OutboxAction[]): OpenWaterTask[] {
    let result = [...tasks];
    for (const action of actions) {
        if (action.type === 'water-close') result = result.filter((task) => task.id !== action.id);
        if (action.type === 'water-open' && !result.some((task) => task.id === action.id)) {
            result.push({
                id: action.id, propertyId: action.propertyId ?? '', propertyName: action.propertyName,
                visitId: action.visitId ?? null, createdAt: action.at, delayMinutes: action.minutes,
                dueAt: new Date(new Date(action.at).getTime() + action.minutes * 60_000).toISOString(),
            });
        }
    }
    return result;
}

export function actionRequest(action: OutboxAction): { url: string; body: unknown } {
    if (action.type === 'water-open') {
        const { id, visitId, propertyId, minutes, at } = action;
        return { url: '/api/panel/water-fill',
            body: { id, minutes, openedAt: at, ...(visitId ? { visitId } : { propertyId }) } };
    }
    if (action.type === 'water-close') {
        return { url: `/api/panel/water-fill/${action.id}/close`, body: { closedAt: action.at } };
    }
    return { url: `/api/panel/reminders/${action.id}`, body: {} };
}

/**
 * Envía la cola. Sin red, con error del servidor o con la sesión vencida se conserva;
 * un rechazo definitivo se descarta y se informa.
 */
export async function sendActions(
    actions: OutboxAction[], request: typeof fetch = fetch,
): Promise<{ sent: number; errors: string[] }> {
    let sent = 0;
    const errors: string[] = [];
    for (const action of actions) {
        const { url, body } = actionRequest(action);
        let response: Response;
        try {
            response = await request(url, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body), signal: AbortSignal.timeout(12_000),
            });
        } catch { break; }
        if (!response.ok) {
            if (response.status >= 500 || response.status === 401 || response.status === 429) break;
            const data = await response.json().catch(() => ({})) as { error?: string };
            errors.push(data.error ?? 'No se pudo enviar un cambio.');
        }
        sent += 1;
    }
    return { sent, errors };
}

/** Retiene la llave de una visita que el servidor aún no conoce, y su cierre. */
export function sendable(actions: OutboxAction[], unsynced: ReadonlySet<string>) {
    const held = new Set<string>();
    return actions.filter((action) => {
        if (action.type === 'water-open' && action.visitId && unsynced.has(action.visitId)) held.add(action.id);
        return action.type === 'reminder-done' || !held.has(action.id);
    });
}

export async function flushOutbox(userId: string): Promise<string[]> {
    const flush = async () => {
        if (!readOutbox(userId).length) return [];
        // Primero las visitas: la llave exige que el servidor ya tenga la llegada.
        await syncAll(userId);
        const unsynced = new Set((await listLocal(userId)).filter((visit) => visit.pending).map((visit) => visit.id));
        const { sent, errors } = await sendActions(sendable(readOutbox(userId), unsynced));
        const delivered = sendable(readOutbox(userId), unsynced).slice(0, sent);
        if (delivered.length) {
            // Lo ya enviado pasa a la copia del día para que no reaparezca antes de descargarla otra vez.
            const extras = readDayExtras(userId);
            if (extras) saveDayExtras(userId, { ...extras, water: applyWater(extras.water, delivered),
                reminders: extras.reminders.filter((reminder) =>
                    !delivered.some((action) => action.type === 'reminder-done' && action.id === reminder.id)) });
            const done = new Set(delivered.map((action) => JSON.stringify(action)));
            writeOutbox(userId, readOutbox(userId).filter((action) => !done.has(JSON.stringify(action))));
        }
        return errors;
    };
    return navigator.locks ? navigator.locks.request(`jym-outbox-${userId}`, flush) : flush();
}
