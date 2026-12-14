import type { APIRoute } from 'astro';
import { inArray } from 'drizzle-orm';
import { db, visitProducts } from '@/db';
import { getToday } from '@/lib/dates';
import { z } from 'zod';
import { json } from '@/lib/http';
import { normalizeChecklist } from '@/lib/visit-work';
import { listVisitsByDate } from '@/server/visits';
import { getRoutePlan } from '@/server/routes';
import { listOpenWaterTasks } from '@/server/water-fill';
import { listMyReminders } from '@/server/personal-reminders';
import type { DayExtras } from '@/lib/field-day';
import type { OfflineVisit } from '@/lib/offline-visit';

export const GET: APIRoute = async ({ locals, url }) => {
    if (!locals.user) return json({ error: 'No autorizado' }, 401);
    const requested = url.searchParams.get('date');
    const date = requested && z.iso.date().safeParse(requested).success ? requested : getToday();
    const [all, plan, water, reminders] = await Promise.all([
        listVisitsByDate(date), getRoutePlan(date), listOpenWaterTasks(), listMyReminders(locals.user.id, date),
    ]);
    const rows = all.filter(({ visit }) =>
        visit.status === 'scheduled' || visit.status === 'in_progress');
    const ids = rows.map(({ visit }) => visit.id);
    const entries = ids.length
        ? await db.select().from(visitProducts).where(inArray(visitProducts.visitId, ids))
            .orderBy(visitProducts.createdAt, visitProducts.id)
        : [];
    const visits: OfflineVisit[] = rows.map(({ visit, property, client }) => ({
        id: visit.id,
        propertyName: property.alias,
        propertyId: property.id,
        clientName: client.name,
        lat: property.lat,
        lng: property.lng,
        orderIndex: visit.orderIndex,
        address: property.address,
        gateCode: property.gateCode,
        accessNotes: property.accessNotes,
        pumpNotes: property.pumpNotes,
        date: visit.scheduledFor,
        expectedUpdatedAt: visit.updatedAt.toISOString(),
        status: visit.status as 'scheduled' | 'in_progress',
        startedAt: visit.startedAt?.toISOString() ?? null,
        pumpStartedAt: visit.pumpStartedAt?.toISOString() ?? null,
        pumpStoppedAt: visit.pumpStoppedAt?.toISOString() ?? null,
        completedAt: null,
        work: {
            workTypes: visit.workTypes,
            checklist: normalizeChecklist(visit.checklist),
            notes: visit.notes ?? '',
            pendingReason: visit.pendingReason ?? '',
        },
        products: entries.filter((entry) => entry.visitId === visit.id)
            .map((entry) => ({ product: entry.product, quantity: Number(entry.quantity) })),
        addedProducts: [],
        removedProducts: [],
        syncId: crypto.randomUUID(),
        pending: false,
    }));
    const day: DayExtras = {
        date,
        route: plan?.stops.map((stop) => stop.visitId) ?? [],
        origin: plan?.origin ?? null,
        polyline: plan?.polyline ?? null,
        distanceMeters: plan?.distanceMeters ?? null,
        durationSeconds: plan?.durationSeconds ?? null,
        routeSource: plan?.source ?? null,
        done: all.filter(({ visit }) => visit.status === 'completed').map(({ visit, property, client }) => ({
            id: visit.id, name: property.alias, clientName: client.name, status: 'completed' as const,
            startedAt: visit.startedAt?.toISOString() ?? null,
            leftAt: (visit.leftAt ?? visit.completedAt)?.toISOString() ?? null,
            lat: property.lat, lng: property.lng,
        })),
        water: water.map(({ task, property }) => ({
            id: task.id, propertyId: property.id, propertyName: property.alias, visitId: task.visitId,
            createdAt: task.createdAt.toISOString(), dueAt: task.dueAt.toISOString(),
            delayMinutes: task.delayMinutes,
        })),
        reminders: reminders.map(({ id, title, dueDate, dueAt }) =>
            ({ id, title, dueDate, dueAt: dueAt?.toISOString() ?? null })),
    };
    return json({ userId: locals.user.id, visits, day });
};
