import type { APIRoute } from 'astro';
import { z } from 'zod';
import { checkAssistantOrigin } from '@/lib/assistant-request';
import { json } from '@/lib/http';
import { AssistantError } from '@/server/voice-assistant';
import { prepareVoiceRequest } from '@/server/voice-agent';

const input = z.object({
    text: z.string().trim().min(2).max(400),
    history: z.array(z.object({
        role: z.enum(['user', 'assistant']), content: z.string().max(1_500),
    })).max(10).default([]),
});

export const POST: APIRoute = async ({ request, locals }) => {
    if (!locals.user) return json({ error: 'No autorizado' }, 401);
    const denied = checkAssistantOrigin(request);
    if (denied) return denied;
    if (Number(request.headers.get('content-length') ?? 0) > 40_000) {
        return json({ error: 'La frase es demasiado larga.' }, 413);
    }
    const parsed = input.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return json({ error: 'Di una frase breve para el asistente.' }, 400);
    try {
        return json(await prepareVoiceRequest(parsed.data.text, locals.user.id, parsed.data.history));
    } catch (error) {
        if (error instanceof AssistantError) return json({ error: error.message }, error.status);
        console.error('[assistant.interpret]', error);
        return json({ error: 'No se pudo consultar el asistente.' }, 500);
    }
};
