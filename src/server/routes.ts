import { and, asc, eq } from 'drizzle-orm';
import { db, routePlans, visits, type RoutePlan, type RouteStop } from '@/db';
import type { RouteOrigin } from '@/db/schema';
import { getToday } from '@/lib/dates';
import { optimizeRoute, routeForFixedOrder } from '@/lib/google-routes';
import { applyPendingOrder, movePendingVisit, orderPendingVisits, type RouteMove } from '@/lib/route-order';
import { getSettings } from './settings';
import { listVisitsByDate, type VisitWithProperty } from './visits';

export async function getRoutePlan(date: string): Promise<RoutePlan | null> {
    const [row] = await db
        .select()
        .from(routePlans)
        .where(eq(routePlans.visitDate, date))
        .limit(1);

    return row ?? null;
}

export async function clearRoutePlan(date: string) {
    await db.delete(routePlans).where(eq(routePlans.visitDate, date));
}

export async function reorderDayRoute(date: string, visitId: string, move: RouteMove): Promise<boolean> {
    return saveDayOrder(date, (ordered) => movePendingVisit(ordered, visitId, move));
}

/** Guarda de una vez el orden completo de las paradas pendientes. */
export async function setDayRouteOrder(date: string, visitIds: string[]): Promise<boolean> {
    return saveDayOrder(date, (ordered) => applyPendingOrder(ordered, visitIds));
}

type PendingRow = { visit: { id: string } };

async function saveDayOrder(date: string, reorder: (ordered: PendingRow[]) => PendingRow[] | null): Promise<boolean> {
    const result = await db.transaction(async (tx) => {
        const dayVisits = await tx.select().from(visits)
            .where(eq(visits.scheduledFor, date))
            .orderBy(asc(visits.orderIndex), asc(visits.createdAt), asc(visits.id))
            .for('update');
        const [plan] = await tx.select().from(routePlans)
            .where(eq(routePlans.visitDate, date)).for('update');
        const pending = dayVisits.filter((visit) => visit.status === 'scheduled')
            .map((visit) => ({ visit }));
        const ordered = orderPendingVisits(pending, plan?.stops);
        const moved = reorder(ordered);
        if (!moved) return null;

        // Conservar las visitas no pendientes en sus posiciones relativas.
        const pendingInNewOrder = [...moved];
        const byId = new Map(dayVisits.map((visit) => [visit.id, visit]));
        const all = dayVisits.map((visit) =>
            visit.status === 'scheduled' ? byId.get(pendingInNewOrder.shift()!.visit.id)! : visit,
        );
        const now = new Date();
        for (let index = 0; index < all.length; index += 1) {
            if (all[index].orderIndex === index) continue;
            // El orden no cambia el trabajo de la visita ni invalida una visita preparada offline.
            await tx.update(visits).set({ orderIndex: index })
                .where(eq(visits.id, all[index].id));
        }

        if (plan) {
            const stopsByVisitId = new Map(plan.stops.map((stop) => [stop.visitId, stop]));
            const stops = moved.flatMap(({ visit }) => {
                const stop = stopsByVisitId.get(visit.id);
                return stop ? [stop] : [];
            }).map(({ legMeters, legSeconds, ...stop }, index) => ({ ...stop, order: index }));
            await tx.update(routePlans).set({
                stops,
                source: 'manual',
                distanceMeters: null,
                durationSeconds: null,
                polyline: null,
                updatedAt: now,
            }).where(eq(routePlans.id, plan.id));
            return { plan: plan.origin ? { id: plan.id, origin: plan.origin, stops, updatedAt: now } : null };
        }
        return { plan: null };
    });
    if (!result) return false;

    // Google se consulta fuera de la transacción para no retener filas mientras responde.
    if (result.plan) {
        const { id, origin, stops, updatedAt } = result.plan;
        const road = await routeForFixedOrder(origin, stops);
        if (road) {
            await db.update(routePlans).set({
                stops: withLegs(stops, road.legs),
                distanceMeters: road.distanceMeters,
                durationSeconds: road.durationSeconds,
                polyline: road.polyline,
                updatedAt: new Date(),
            }).where(and(eq(routePlans.id, id), eq(routePlans.updatedAt, updatedAt)));
        }
    }
    return true;
}

function withLegs(stops: RouteStop[], legs: Array<{ distanceMeters: number; durationSeconds: number }>): RouteStop[] {
    return stops.map((stop, index) => legs[index]
        ? { ...stop, legMeters: legs[index].distanceMeters, legSeconds: legs[index].durationSeconds }
        : stop);
}

export interface OptimizedDay {
    plan: RoutePlan;
    visits: VisitWithProperty[];
}

export type RouteStart =
    | { kind: 'base' }
    | { kind: 'gps'; lat: number; lng: number }
    | { kind: 'property'; visitId: string };

export async function optimizeDayRoute(date: string, start: RouteStart = { kind: 'base' }): Promise<OptimizedDay> {
    const settings = await getSettings();
    const dayRows = await listVisitsByDate(date);
    const rows = dayRows.filter((row) => row.visit.status === 'scheduled');

    if (rows.length === 0) {
        throw new Error('No hay visitas pendientes para este día.');
    }

    let origin: RouteOrigin;
    if (start.kind === 'gps') {
        if (date !== getToday() || !Number.isFinite(start.lat) || !Number.isFinite(start.lng) ||
            Math.abs(start.lat) > 90 || Math.abs(start.lng) > 180) {
            throw new Error('Ubicación actual inválida para este día.');
        }
        origin = { lat: start.lat, lng: start.lng, label: 'Ubicación actual', kind: 'gps' };
    } else if (start.kind === 'property') {
        if (date !== getToday()) throw new Error('Solo se puede partir de una visita actual hoy.');
        const current = dayRows.find((row) => row.visit.id === start.visitId && row.visit.status === 'in_progress');
        if (!current || current.property.lat == null || current.property.lng == null) {
            throw new Error('La visita en curso no tiene ubicación marcada.');
        }
        origin = {
            lat: current.property.lat,
            lng: current.property.lng,
            label: current.property.alias,
            kind: 'property',
        };
    } else {
        if (settings.baseLat == null || settings.baseLng == null) {
            throw new Error('Configura la ubicación base en Ajustes antes de optimizar la ruta.');
        }
        origin = { lat: settings.baseLat, lng: settings.baseLng, label: 'Base', kind: 'base' };
    }

    const routable = rows.filter((row) => row.property.lat != null && row.property.lng != null);

    if (routable.length === 0) {
        throw new Error('Ninguna visita tiene ubicación marcada en el mapa.');
    }

    const result = await optimizeRoute(
        origin,
        routable.map((row) => ({ lat: row.property.lat as number, lng: row.property.lng as number })),
    );

    const ordered = result.order
        .map((index) => routable[index])
        .filter((row): row is VisitWithProperty => Boolean(row));

    const rest = rows.filter((row) => !routable.includes(row));
    const all = [...ordered, ...rest];

    for (let index = 0; index < all.length; index += 1) {
        await db
            .update(visits)
            .set({ orderIndex: index, updatedAt: new Date() })
            .where(eq(visits.id, all[index].visit.id));
    }

    const stops: RouteStop[] = withLegs(ordered.map((row, index) => ({
        visitId: row.visit.id,
        propertyId: row.property.id,
        order: index,
        lat: row.property.lat as number,
        lng: row.property.lng as number,
    })), result.legs);

    const [plan] = await db
        .insert(routePlans)
        .values({
            visitDate: date,
            stops,
            origin,
            distanceMeters: result.distanceMeters,
            durationSeconds: result.durationSeconds,
            polyline: result.polyline,
            source: result.source,
            optimizedAt: new Date(),
        })
        .onConflictDoUpdate({
            target: routePlans.visitDate,
            set: {
                stops,
                origin,
                distanceMeters: result.distanceMeters,
                durationSeconds: result.durationSeconds,
                polyline: result.polyline,
                source: result.source,
                optimizedAt: new Date(),
                updatedAt: new Date(),
            },
        })
        .returning();

    return { plan, visits: all };
}
