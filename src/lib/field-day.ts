import type { LocalVisit } from './automatic-visits';
import type { OpenWaterTask } from '@/components/panel/WaterFillWidget';

/** Lo que el servidor sabe del día y no vive en cada visita local. */
export interface DayExtras {
    date: string;
    route: string[];
    origin: { lat: number; lng: number; label: string } | null;
    polyline: string | null;
    /** Opcionales: lo guardado antes en el teléfono no los trae. */
    distanceMeters?: number | null;
    durationSeconds?: number | null;
    routeSource?: string | null;
    done: DayVisit[];
    water: OpenWaterTask[];
    reminders: Array<{ id: string; title: string; dueDate: string; dueAt: string | null }>;
}

export interface DayVisit {
    id: string;
    name: string;
    clientName: string;
    status: 'scheduled' | 'in_progress' | 'completed';
    startedAt: string | null;
    leftAt: string | null;
    lat: number | null;
    lng: number | null;
}

const key = (userId: string) => `jym-day-${userId}`;

export function saveDayExtras(userId: string, extras: DayExtras) {
    try { localStorage.setItem(key(userId), JSON.stringify(extras)); } catch { /* Sin espacio: quedan las visitas. */ }
}

export function readDayExtras(userId: string): DayExtras | null {
    try { return JSON.parse(localStorage.getItem(key(userId)) ?? 'null'); } catch { return null; }
}

export function clearDayExtras(userId: string) {
    localStorage.removeItem(key(userId));
}

/** Arma el día con lo del teléfono: lo marcado aquí manda sobre lo último del servidor. */
export function buildDay(visits: LocalVisit[], extras: DayExtras | null, date: string) {
    const today = extras?.date === date ? extras : null;
    const local = visits.filter((visit) => visit.date === date);
    const toDay = (visit: LocalVisit): DayVisit => ({
        id: visit.id,
        name: visit.propertyName,
        clientName: visit.clientName ?? '',
        status: visit.completedAt ? 'completed' : visit.status,
        startedAt: visit.startedAt,
        leftAt: visit.completedAt,
        lat: visit.lat ?? null,
        lng: visit.lng ?? null,
    });
    const position = (visit: LocalVisit) => {
        const index = today?.route.indexOf(visit.id) ?? -1;
        return index < 0 ? 1_000 + (visit.orderIndex ?? 0) : index;
    };
    const rank = { in_progress: 0, scheduled: 1, completed: 2 };
    const pending = local.filter((visit) => !visit.completedAt)
        .sort((a, b) => rank[a.status] - rank[b.status] || position(a) - position(b))
        .map(toDay);
    const localIds = new Set(local.map((visit) => visit.id));
    const done = [
        ...local.filter((visit) => visit.completedAt).map(toDay),
        ...(today?.done.filter((visit) => !localIds.has(visit.id)) ?? []),
    ];
    return { pending, done, water: extras?.water ?? [], reminders: today?.reminders ?? [] };
}
