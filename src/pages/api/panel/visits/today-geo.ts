import type { APIRoute } from 'astro';
import { getToday } from '@/lib/dates';
import { json } from '@/lib/http';
import type { GeoVisit } from '@/lib/geofence';
import { listVisitsByDate } from '@/server/visits';

export const GET: APIRoute = async ({ locals }) => {
    if (!locals.user) return json({ error: 'No autorizado' }, 401);
    const date = getToday();
    const visits: GeoVisit[] = (await listVisitsByDate(date)).flatMap(({ visit, property }) =>
        (visit.status === 'scheduled' || visit.status === 'in_progress') &&
        property.lat != null && property.lng != null
            ? [{ id: visit.id, name: property.alias, lat: property.lat, lng: property.lng, status: visit.status }]
            : []);
    return json({ date, visits });
};
