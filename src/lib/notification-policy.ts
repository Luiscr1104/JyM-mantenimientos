/** Dueños habilitados por rol y una cuenta técnica autorizada explícitamente. */
export function mayReceiveNotifications(userId: string, role: 'owner' | 'tech', technicianId: string | null) {
    return role === 'owner' || userId === technicianId;
}

export const OPEN_VISIT_HOURS = 2;
export const DAY_SUMMARY_TIME = '17:00';
/** `target_id` fijo del resumen diario; la fecha de envío lo distingue por día. */
export const DAY_SUMMARY_ID = '00000000-0000-4000-8000-000000001700';

export interface AlertVisit {
    id: string;
    name: string;
    date: string;
    status: 'scheduled' | 'in_progress' | 'completed' | 'skipped';
    orderIndex: number;
    startedAt: Date | null;
}

export interface VisitAlert {
    kind: 'open_visit' | 'skipped_stop' | 'day_summary';
    targetId: string;
    dueAt: Date;
    title: string;
    body: string;
    path: string;
}

/** Posibles olvidos de llegada o salida. `today` es el día en Costa Rica. */
export function forgottenVisitAlerts(visits: AlertVisit[], today: string, now: Date): VisitAlert[] {
    const alerts: VisitAlert[] = [];
    for (const visit of visits) {
        if (visit.status === 'in_progress' && visit.startedAt) {
            const dueAt = new Date(visit.startedAt.getTime() + OPEN_VISIT_HOURS * 3600_000);
            if (dueAt <= now) alerts.push({
                kind: 'open_visit', targetId: visit.id, dueAt, title: '¿Olvidaste marcar la salida?',
                body: `${visit.name} lleva más de ${OPEN_VISIT_HOURS} horas abierta.`,
                path: `/panel/visitas/${visit.id}`,
            });
        }
        if (visit.status === 'scheduled' && visit.date === today) {
            const later = visits.filter((other) => other.date === today && other.startedAt &&
                other.orderIndex > visit.orderIndex)
                .map((other) => other.startedAt!.getTime());
            if (later.length) alerts.push({
                kind: 'skipped_stop', targetId: visit.id, dueAt: new Date(Math.min(...later)),
                title: '¿Faltó marcar una llegada?',
                body: `Ya empezaste una parada posterior y ${visit.name} sigue pendiente.`,
                path: `/panel/visitas/${visit.id}`,
            });
        }
    }
    const summaryAt = new Date(`${today}T${DAY_SUMMARY_TIME}:00-06:00`);
    const todays = visits.filter((visit) => visit.date === today);
    const waiting = todays.filter((visit) => visit.status === 'scheduled').length;
    const open = todays.filter((visit) => visit.status === 'in_progress').length;
    if (summaryAt <= now && waiting + open > 0) alerts.push({
        kind: 'day_summary', targetId: DAY_SUMMARY_ID, dueAt: summaryAt, title: 'Revisa la jornada de hoy',
        body: [waiting && `${waiting} sin llegada`, open && `${open} sin salida`].filter(Boolean).join(' y ') + '.',
        path: '/panel',
    });
    return alerts;
}
