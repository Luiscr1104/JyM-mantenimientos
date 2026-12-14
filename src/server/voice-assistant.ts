import { createHmac, timingSafeEqual } from 'node:crypto';
import { GROQ_API_KEY, GROQ_TRANSCRIBE_MODEL } from 'astro:env/server';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db, properties } from '@/db';
import { getToday } from '@/lib/dates';
import { spokenDate, voiceConfirmation } from '@/lib/voice-assistant';
import { buildTranscriptionPrompt, reviewTranscription, type TranscriptionResult } from '@/lib/voice-transcription';
import { listPropertiesWithClient } from './properties';
import { createMyReminder } from './personal-reminders';
import { applyVisitAction, createVisit, getVisitWithProperty } from './visits';
import { completeVisitByVoice, VisitWorkError } from './visit-work';
import { correctVisitTimes } from './visit-times';

const previewSchema = z.object({
    action: z.enum(['create_visit', 'start_visit', 'complete_visit', 'create_reminder', 'correct_times']),
    userId: z.uuid(),
    propertyId: z.uuid().optional(),
    visitId: z.uuid().optional(),
    date: z.iso.date(),
    workType: z.literal('routine').optional(),
    title: z.string().min(3).max(160).optional(),
    requestId: z.uuid().optional(),
    dueAt: z.iso.datetime({ offset: true }).nullable().optional(),
    checkedKeys: z.array(z.string().max(40)).max(25).optional(),
    pendingReason: z.string().min(10).max(300).optional(),
    startedAt: z.iso.datetime({ offset: true }).optional(),
    leftAt: z.iso.datetime({ offset: true }).optional(),
    expires: z.number().int(),
});

const GROQ_URL = 'https://api.groq.com/openai/v1';
// large-v3 transcribe algo mejor los nombres; se puede volver a turbo sin tocar código.
const TRANSCRIBE_MODEL = GROQ_TRANSCRIBE_MODEL?.trim() || 'whisper-large-v3';

export class AssistantError extends Error {
    constructor(message: string, public status = 400) { super(message); }
}

function apiKey() {
    if (!GROQ_API_KEY) throw new AssistantError('Falta configurar GROQ_API_KEY en el servidor.', 503);
    return GROQ_API_KEY;
}

export async function groqResponse(path: string, init: RequestInit) {
    let response: Response;
    try {
        response = await fetch(`${GROQ_URL}${path}`, {
            ...init,
            headers: { Authorization: `Bearer ${apiKey()}`, ...init.headers },
            signal: AbortSignal.timeout(25_000),
        });
    } catch {
        throw new AssistantError('No se pudo contactar a Groq. Comprueba la conexión e inténtalo de nuevo.', 503);
    }
    if (!response.ok) {
        if (response.status === 429) throw new AssistantError('Groq alcanzó su límite gratuito. Inténtalo más tarde.', 503);
        console.error('[voice.groq]', response.status);
        throw new AssistantError('No se pudo procesar la voz. Revisa la clave de Groq o inténtalo más tarde.', 503);
    }
    return response.json();
}

export async function transcribeAudio(file: File) {
    const types: Record<string, string> = {
        'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/m4a': 'm4a',
        'audio/webm': 'webm', 'audio/ogg': 'ogg',
    };
    const mime = file.type.split(';')[0].toLowerCase();
    const extension = types[mime];
    if (!extension || file.size < 100 || file.size > 2_000_000) {
        throw new AssistantError('Audio no válido. Graba una frase de hasta 20 segundos (máximo 2 MB).');
    }
    let prompt = buildTranscriptionPrompt([]);
    try {
        // Los alias y clientes ayudan a escribir bien los nombres; si falla la
        // consulta, la transcripción sigue funcionando con el vocabulario base.
        prompt = buildTranscriptionPrompt(await listPropertiesWithClient());
    } catch (error) {
        console.error('[voice.prompt]', error);
    }
    const form = new FormData();
    form.append('file', file, `comando.${extension}`);
    form.append('model', TRANSCRIBE_MODEL);
    form.append('language', 'es');
    form.append('prompt', prompt);
    form.append('response_format', 'verbose_json');
    form.append('temperature', '0');
    const result = await groqResponse('/audio/transcriptions', { method: 'POST', body: form }) as TranscriptionResult;
    const review = reviewTranscription(result);
    if (review.kind === 'empty') {
        throw new AssistantError('No te escuché. Acércate al micrófono y vuelve a intentarlo.', 422);
    }
    if (review.kind === 'unclear') {
        throw new AssistantError('No entendí bien la frase. Repítela un poco más despacio, por favor.', 422);
    }
    return review.text;
}

function sign(payload: string) {
    return createHmac('sha256', apiKey()).update(`jym-voice-preview-v1:${payload}`).digest('hex');
}

function previewPayload(token: string): unknown {
    const [payload, signature, ...extra] = token.split('.');
    if (!payload || !signature || extra.length || payload.length > 4_000 ||
        !/^[0-9a-f]{64}$/.test(signature) ||
        !timingSafeEqual(Buffer.from(sign(payload), 'hex'), Buffer.from(signature, 'hex'))) {
        throw new AssistantError('La solicitud caducó o es inválida. Volvé a pedirla.');
    }
    try { return JSON.parse(Buffer.from(payload, 'base64url').toString()); }
    catch { throw new AssistantError('La solicitud es inválida. Volvé a pedirla.'); }
}

export function actionPreview(data: Omit<z.infer<typeof previewSchema>, 'expires'>, message: string) {
    const payload = Buffer.from(JSON.stringify({ ...data, expires: Date.now() + 5 * 60_000 })).toString('base64url');
    return { kind: 'preview' as const, message, token: `${payload}.${sign(payload)}` };
}

export async function confirmVoiceVisit(
    token: string, userId: string, confirmation: string, role: 'owner' | 'tech' = 'tech',
) {
    if (voiceConfirmation(confirmation) !== 'confirm') {
        throw new AssistantError('No entendí la confirmación. Decí «sí» o tocá Confirmar.');
    }
    const parsed = previewSchema.safeParse(previewPayload(token));
    if (!parsed.success || parsed.data.userId !== userId ||
        parsed.data.expires < Date.now() || parsed.data.expires > Date.now() + 5 * 60_000) {
        throw new AssistantError('La confirmación caducó o la fecha ya pasó. Vuelve a dictar la visita.');
    }
    const preview = parsed.data;
    if (preview.action === 'create_reminder') {
        if (!preview.title || !preview.requestId || preview.date < getToday()) throw new AssistantError('El recordatorio caducó.');
        const dueAt = preview.dueAt ? new Date(preview.dueAt) : null;
        if (dueAt && dueAt <= new Date()) throw new AssistantError('La hora del recordatorio ya pasó.');
        await createMyReminder(userId, preview.requestId, preview.title, preview.date, dueAt);
        return { kind: 'message' as const, message: `Recordatorio creado: ${preview.title}. Lo verás en tu Hoy.` };
    }
    if (preview.action === 'correct_times') {
        if (!preview.visitId) throw new AssistantError('La visita cambió.');
        try {
            await correctVisitTimes(preview.visitId,
                { startedAt: preview.startedAt, leftAt: preview.leftAt }, { id: userId, role });
        } catch (error) {
            if (error instanceof VisitWorkError) throw new AssistantError(error.message, error.status);
            throw error;
        }
        return { kind: 'message' as const, message: 'Listo, corregí la hora.' };
    }
    if (preview.action === 'start_visit' || preview.action === 'complete_visit') {
        if (!preview.visitId || preview.date !== getToday()) throw new AssistantError('La visita o su fecha cambió.');
        const row = await getVisitWithProperty(preview.visitId);
        if (!row || row.visit.scheduledFor !== getToday()) throw new AssistantError('La visita ya no corresponde a hoy.');
        try {
            if (preview.action === 'start_visit') {
                if (row.visit.status !== 'scheduled') throw new AssistantError('La visita ya no está pendiente de inicio.');
                const started = await applyVisitAction(row.visit.id, 'start', userId);
                if (started?.status !== 'in_progress') throw new AssistantError('La visita cambió antes de iniciarla.');
                return { kind: 'message' as const, message: `Visita iniciada para ${row.property.alias}. Registré tu llegada.` };
            }
            await completeVisitByVoice(row.visit.id, userId, preview.checkedKeys ?? [], preview.pendingReason);
            return { kind: 'message' as const, message: `Visita de ${row.property.alias} cerrada correctamente.` };
        } catch (error) {
            if (error instanceof VisitWorkError) throw new AssistantError(error.message, error.status);
            throw error;
        }
    }
    if (preview.date < getToday() || !preview.propertyId) throw new AssistantError('La fecha de la visita ya pasó.');
    const [property] = await db.select({ id: properties.id, alias: properties.alias }).from(properties)
        .where(eq(properties.id, preview.propertyId)).limit(1);
    if (!property) throw new AssistantError('La propiedad ya no existe. Vuelve a dictar la visita.');
    const { id, created } = await createVisit({
        propertyId: property.id, scheduledFor: preview.date, workType: 'routine',
    });
    return {
        kind: 'message' as const,
        message: created ? `Visita creada para ${property.alias} el ${spokenDate(preview.date)}.` :
            `Ya existía una visita para ${property.alias} el ${spokenDate(preview.date)}.`,
        links: [{ label: 'Abrir visita', href: `/panel/visitas/${id}` }],
    };
}
