import { eq } from 'drizzle-orm';
import { db, visitEvents, visits } from '@/db';
import { visitTimesIssue } from '@/lib/visit-time';
import { VisitWorkError } from './visit-work';

/** Corrige llegada/salida y deja en el historial quién lo hizo y qué había antes. */
export async function correctVisitTimes(
    id: string,
    input: { startedAt?: string; leftAt?: string },
    actor: { id: string; role: 'owner' | 'tech' },
) {
    return db.transaction(async (tx) => {
        const [current] = await tx.select().from(visits).where(eq(visits.id, id)).for('update');
        if (!current) throw new VisitWorkError('Visita no encontrada', 404);
        if (current.status !== 'in_progress' && current.status !== 'completed') {
            throw new VisitWorkError('Solo se corrigen visitas iniciadas o completadas.');
        }
        if (actor.role !== 'owner') {
            const events = await tx.select({ actorId: visitEvents.actorId }).from(visitEvents)
                .where(eq(visitEvents.visitId, id));
            if (!events.some((event) => event.actorId === actor.id)) {
                throw new VisitWorkError('Solo quien hizo la visita puede corregir sus horas.', 403);
            }
        }
        const previousLeft = current.leftAt ?? current.completedAt;
        if (current.status === 'in_progress' && input.leftAt) {
            throw new VisitWorkError('Cierra la visita para registrar la salida.');
        }
        const startedAt = input.startedAt ? new Date(input.startedAt) : current.startedAt;
        const leftAt = input.leftAt ? new Date(input.leftAt) : previousLeft;
        const issue = visitTimesIssue(current.scheduledFor,
            startedAt?.toISOString() ?? null, leftAt?.toISOString() ?? null);
        if (issue) throw new VisitWorkError(issue, 400);
        if (current.pumpStartedAt && startedAt && current.pumpStartedAt < startedAt) {
            throw new VisitWorkError('La llegada no puede ser después de encender la bomba.', 400);
        }
        const pumpEnd = current.pumpStoppedAt ?? current.pumpStartedAt;
        if (pumpEnd && leftAt && pumpEnd > leftAt) {
            throw new VisitWorkError('La salida no puede ser antes del registro de la bomba.', 400);
        }

        await tx.update(visits).set({
            startedAt,
            ...(current.status === 'completed' && { leftAt, completedAt: leftAt }),
            updatedAt: new Date(Math.max(Date.now(), current.updatedAt.getTime() + 1)),
        }).where(eq(visits.id, id));
        await tx.insert(visitEvents).values({
            visitId: id,
            kind: 'time_correction',
            actorId: actor.id,
            detail: {
                before: { startedAt: current.startedAt?.toISOString() ?? null, leftAt: previousLeft?.toISOString() ?? null },
                after: { startedAt: startedAt?.toISOString() ?? null, leftAt: leftAt?.toISOString() ?? null },
            },
        });
    });
}
