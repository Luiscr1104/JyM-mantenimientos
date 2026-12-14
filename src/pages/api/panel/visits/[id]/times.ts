import type { APIRoute } from 'astro';
import { z } from 'zod';
import { json } from '@/lib/http';
import { firstError, visitTimesSchema } from '@/lib/validation';
import { correctVisitTimes } from '@/server/visit-times';
import { VisitWorkError } from '@/server/visit-work';

export const PUT: APIRoute = async ({ locals, params, request }) => {
    if (!locals.user || !locals.profile) return json({ error: 'No autorizado' }, 401);
    const id = z.uuid().safeParse(params.id);
    if (!id.success) return json({ error: 'Visita inválida' }, 400);
    const parsed = visitTimesSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return json({ error: firstError(parsed.error) }, 400);
    try {
        await correctVisitTimes(id.data, parsed.data, locals.profile);
        return json({ ok: true });
    } catch (error) {
        if (error instanceof VisitWorkError) return json({ error: error.message }, error.status);
        console.error('[visits.times]', error);
        return json({ error: 'No se pudo corregir la hora.' }, 500);
    }
};
