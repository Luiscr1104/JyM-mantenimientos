import { randomUUID } from 'node:crypto';
import { and, asc, eq, gte, inArray, lte } from 'drizzle-orm';
import { db, visitProducts, visits } from '@/db';
import { getToday } from '@/lib/dates';
import { monthForQuestion, pastVisitSelection, weekForDuration, type ReadAction } from '@/lib/assistant-visit-read';
import { reminderSchedule } from '@/lib/personal-reminders';
import { runAgent, saidEverythingDone, userPhrases, wasSaid, type ToolOutcome, type Turn } from '@/lib/voice-agent';
import { findPropertyMatches, normalizeName, requestedVisitDate, spokenDate, spokenWeek, weekContaining } from '@/lib/voice-assistant';
import { addDays } from '@/lib/dates';
import { timeOnDate, visitTimesIssue } from '@/lib/visit-time';
import { EXIT_STEPS, normalizeChecklist, tasksForTypes } from '@/lib/visit-work';
import { readProperty, readTodayBriefing } from './assistant-visit-queries';
import { listPropertiesWithClient } from './properties';
import { actionPreview, groqResponse } from './voice-assistant';
import { listVisitsByDate } from './visits';

const MODEL = 'openai/gpt-oss-120b';

type Proposal = ReturnType<typeof actionPreview>;
type Outcome = ToolOutcome<Proposal>;
type Args = Record<string, unknown>;

const text = { type: 'string' };
const tool = (name: string, description: string, properties: Record<string, unknown> = {}, required: string[] = []) => ({
    type: 'function', function: {
        name, description,
        parameters: { type: 'object', additionalProperties: false, properties, required },
    },
});

const TOOLS = [
    tool('pendientes_de_hoy', 'Qué falta hoy: visitas, pasos, recordatorios y llaves abiertas.'),
    tool('consultar', 'Consulta registros de una propiedad sin cambiar nada.', {
        tipo: { type: 'string', enum: ['visit_summary', 'property_pending', 'visit_compare', 'chlorine_month', 'visit_duration'] },
        propiedad: text,
    }, ['tipo', 'propiedad']),
    tool('cloro_de_una_semana', 'Cloro registrado en una semana (lunes a domingo).', {
        propiedad: text, semanas_atras: { type: 'integer', description: '0 = esta semana, 1 = la pasada' },
    }, ['propiedad', 'semanas_atras']),
    tool('crear_visita', 'Propone agendar una visita habitual. La fecha la toma el sistema de lo que dijo la persona.', {
        propiedad: text,
    }, ['propiedad']),
    tool('iniciar_visita', 'Propone marcar la llegada a una visita programada hoy.', { propiedad: text }),
    tool('cerrar_visita', 'Propone marcar la salida de una visita en curso.', {
        propiedad: text,
        todo_hecho: { type: 'boolean', description: 'true si la persona dijo que hizo todo, salvo lo listado en pendientes' },
        pendientes: { type: 'array', items: text, description: 'Claves de tareas NO hechas, según la lista que devuelve esta herramienta' },
        motivo: { type: 'string', description: 'Por qué quedaron pendientes, con las palabras de la persona' },
    }, ['todo_hecho']),
    tool('crear_recordatorio', 'Propone un recordatorio personal.', {
        titulo: { type: 'string', description: 'La tarea, copiada literal de lo que dijo, sin «recuérdame» ni fecha' },
    }, ['titulo']),
    tool('corregir_hora', 'Propone corregir la hora de llegada o salida de una visita de hoy.', {
        propiedad: text,
        llegada: { type: 'string', description: 'HH:MM en 24 horas, solo si la dijo' },
        salida: { type: 'string', description: 'HH:MM en 24 horas, solo si la dijo' },
    }, ['propiedad']),
];

const systemPrompt = () => `Sos Luis, el asistente de voz de JyM Mantenimientos, una empresa de piscinas en Costa Rica.
Hoy es ${spokenDate(getToday())} (${getToday()}).
Hablás natural, como un compañero de trabajo tico: voseo, frases cortas, sin listas ni formato, porque todo se lee en voz alta.
Respondé en una o dos oraciones. Para saber algo o cambiar algo usá las herramientas; nunca inventés nombres, fechas, horas ni registros.
Si no hay un registro, decí que no consta; eso no prueba que el trabajo no se hizo.
Las herramientas que cambian datos solo preparan una propuesta: el sistema pide la confirmación, no la pidás vos.
Si falta un dato, hacé una sola pregunta corta. No repitás una pregunta que ya hiciste.
Las transcripciones pueden traer errores: interpretá con sentido común, pero ante un nombre dudoso preguntá.`;

const problem = (error: string, extra: Record<string, unknown> = {}): Outcome => ({ result: { error, ...extra } });

export async function prepareVoiceRequest(input: string, userId: string, history: Turn[] = []) {
    const phrases = userPhrases(history, input);
    const today = getToday();

    /** Busca una sola fila por nombre dicho; si no puede, devuelve qué preguntar. */
    function choose<T extends { property: { alias: string }; client: { name: string } }>(
        rows: T[], value: unknown, what: string,
    ): { row: T } | { outcome: Outcome } {
        const target = typeof value === 'string' ? value.trim() : '';
        if (target && !wasSaid(target, history, input)) {
            return { outcome: problem('Ese nombre no se dijo. Preguntá de cuál propiedad habla.') };
        }
        const matches = target ? findPropertyMatches(rows, target) : rows;
        if (matches.length === 1) return { row: matches[0] };
        if (!matches.length) return { outcome: problem(`No hay ${what} con ese nombre.`) };
        return { outcome: problem('Hay varias; preguntá cuál.', {
            opciones: matches.slice(0, 5).map(({ property, client }) => `${property.alias}, de ${client.name}`),
        }) };
    }

    async function todayVisit(value: unknown, statuses: string[], what: string) {
        const rows = (await listVisitsByDate(today)).filter(({ visit }) => statuses.includes(visit.status));
        return choose(rows, value, what);
    }

    async function read(args: Args): Promise<Outcome> {
        const found = choose(await listPropertiesWithClient(), args.propiedad, 'propiedades');
        if ('outcome' in found) return found.outcome;
        const action = args.tipo as Exclude<ReadAction, 'today_briefing'>;
        const selection = pastVisitSelection(input, today);
        if (action === 'visit_summary' && selection.mode === 'ambiguous') return problem('La fecha no está clara; preguntá cuál día.');
        const month = action === 'chlorine_month' ? monthForQuestion(input, today) : null;
        if (action === 'chlorine_month' && !month) return problem('Solo puedo consultar este mes o el mes pasado.');
        const week = action === 'visit_duration' ? weekForDuration(input, today) : null;
        const result = await readProperty(action, found.row, {
            selection: selection.mode === 'date' ? { mode: 'date', date: selection.date }
                : { mode: selection.mode === 'previous' && action !== 'visit_compare' ? 'previous' : 'latest' },
            from: (month ?? week)?.from, to: (month ?? week)?.to,
        });
        return { result: { registro: result.message } };
    }

    async function chlorineWeek(args: Args): Promise<Outcome> {
        const found = choose(await listPropertiesWithClient(), args.propiedad, 'propiedades');
        if ('outcome' in found) return found.outcome;
        const weeks = Math.min(520, Math.max(0, Math.trunc(Number(args.semanas_atras) || 0)));
        const { from, to } = weekContaining(addDays(today, -7 * weeks));
        const rows = await db.select({
            date: visits.scheduledFor, product: visitProducts.product, quantity: visitProducts.quantity,
        }).from(visitProducts).innerJoin(visits, eq(visitProducts.visitId, visits.id))
            .where(and(eq(visits.propertyId, found.row.property.id), gte(visits.scheduledFor, from),
                lte(visits.scheduledFor, to),
                inArray(visitProducts.product, ['granulated_chlorine', 'chlorine_tablet'])))
            .orderBy(asc(visits.scheduledFor), asc(visitProducts.createdAt));
        return { result: {
            propiedad: found.row.property.alias,
            semana: spokenWeek(from, to),
            registros: rows.map((entry) => `${spokenDate(entry.date)}: ${Number(entry.quantity)} ${
                entry.product === 'chlorine_tablet' ? 'pastillas de cloro' : 'gramos de cloro granulado'}`),
            nota: rows.length ? 'Puede haber registros sin sincronizar.'
                : 'No consta cloro; eso no confirma que no se haya aplicado.',
        } };
    }

    async function createVisitProposal(args: Args): Promise<Outcome> {
        const found = choose(await listPropertiesWithClient(), args.propiedad, 'propiedades');
        if ('outcome' in found) return found.outcome;
        const dated = phrases.map((phrase) => requestedVisitDate(phrase, today))
            .find((result) => result.reason !== 'missing');
        if (!dated?.date) return problem(dated?.reason === 'past' ? 'No se agendan visitas en el pasado.'
            : dated?.reason === 'year' ? 'Esa fecha ya pasó este año; preguntá el año.'
                : 'Falta un día concreto (mañana, el viernes, 3 de diciembre).');
        const { property, client } = found.row;
        const [existing] = await db.select({ id: visits.id }).from(visits)
            .where(and(eq(visits.propertyId, property.id), eq(visits.scheduledFor, dated.date))).limit(1);
        if (existing) return problem(`Ya hay una visita de ${property.alias} el ${spokenDate(dated.date)}.`);
        return { proposal: actionPreview({ action: 'create_visit', userId, propertyId: property.id, date: dated.date, workType: 'routine' },
            `Agendo una visita para ${property.alias}, de ${client.name}, el ${spokenDate(dated.date)}.`) };
    }

    async function startProposal(args: Args): Promise<Outcome> {
        const found = await todayVisit(args.propiedad, ['scheduled'], 'visitas programadas hoy');
        if ('outcome' in found) return found.outcome;
        const { visit, property } = found.row;
        return { proposal: actionPreview({ action: 'start_visit', userId, visitId: visit.id, date: today },
            `Marco ahora tu llegada a ${property.alias}.`) };
    }

    async function completeProposal(args: Args): Promise<Outcome> {
        const found = await todayVisit(args.propiedad, ['in_progress'], 'visitas en curso');
        if ('outcome' in found) return found.outcome;
        const { visit, property } = found.row;
        if (visit.pumpStartedAt && !visit.pumpStoppedAt) {
            return problem('La bomba está registrada en marcha. Hay que detenerla y revisarla antes de cerrar.');
        }
        const tasks = tasksForTypes(visit.workTypes);
        const current = normalizeChecklist(visit.checklist);
        const unchecked = [...tasks, ...EXIT_STEPS].filter(({ key }) => !current[key]);
        const list = tasks.map(({ key, label }) => `${key}: ${label}`);
        if (unchecked.length && (args.todo_hecho !== true || !saidEverythingDone(phrases))) {
            return problem('Preguntá si quedó todo hecho, incluidos equipos, herramientas y accesos.', { tareas: list });
        }
        const requested = Array.isArray(args.pendientes) ? args.pendientes : [];
        const skipped = tasks.filter(({ key }) => requested.includes(key) && !current[key]);
        const reason = typeof args.motivo === 'string' ? args.motivo.trim().slice(0, 300) : '';
        if (skipped.length !== requested.length) return problem('Alguna tarea pendiente no existe o ya está marcada.', { tareas: list });
        if (skipped.length && (reason.length < 10 || !phrases.some((phrase) =>
            normalizeName(phrase).includes(normalizeName(reason))))) {
            return problem('Preguntá por qué quedó pendiente y usá sus palabras como motivo.');
        }
        const checkedKeys = unchecked.filter((step) => !skipped.some(({ key }) => key === step.key)).map(({ key }) => key);
        return { proposal: actionPreview({
            action: 'complete_visit', userId, visitId: visit.id, date: today, checkedKeys,
            ...(skipped.length && { pendingReason: reason }),
        }, `Cierro la visita de ${property.alias} con equipos, herramientas y accesos en orden` +
            (skipped.length ? `. Queda pendiente: ${skipped.map(({ label }) => label).join(', ')}, porque ${reason}.`
                : ' y todo hecho.')) };
    }

    async function reminderProposal(args: Args): Promise<Outcome> {
        const title = typeof args.titulo === 'string' ? args.titulo.trim().replace(/[.!?]+$/, '') : '';
        if (title.length < 3 || title.length > 160 || !wasSaid(title, history, input)) {
            return problem('Usá como título las palabras de la persona.');
        }
        const phrase = phrases.find((entry) => requestedVisitDate(entry, today).reason !== 'missing' ||
            /\ba las?\b/.test(normalizeName(entry))) ?? input;
        const schedule = reminderSchedule(phrase);
        if (schedule.error) return problem(schedule.error);
        const time = schedule.dueAt ? ` a las ${new Intl.DateTimeFormat('es-CR', {
            timeZone: 'America/Costa_Rica', hour: 'numeric', minute: '2-digit',
        }).format(schedule.dueAt)}` : ', sin alarma';
        return { proposal: actionPreview({
            action: 'create_reminder', userId, date: schedule.dueDate!, title, requestId: randomUUID(),
            dueAt: schedule.dueAt?.toISOString() ?? null,
        }, `Te anoto «${title}» para ${spokenDate(schedule.dueDate!)}${time}.`) };
    }

    async function correctionProposal(args: Args): Promise<Outcome> {
        const found = await todayVisit(args.propiedad, ['in_progress', 'completed'], 'visitas iniciadas hoy');
        if ('outcome' in found) return found.outcome;
        const { visit, property } = found.row;
        const read = (value: unknown) => typeof value === 'string' && value ? timeOnDate(today, value) : null;
        const startedAt = read(args.llegada);
        const leftAt = read(args.salida);
        if (!startedAt && !leftAt) return problem('Falta la hora correcta.');
        if (leftAt && visit.status !== 'completed') return problem('La visita sigue abierta: primero hay que cerrarla.');
        const issue = visitTimesIssue(today, startedAt ?? visit.startedAt?.toISOString() ?? null,
            leftAt ?? (visit.leftAt ?? visit.completedAt)?.toISOString() ?? null);
        if (issue) return problem(issue);
        const said = [startedAt && `llegada a las ${args.llegada}`, leftAt && `salida a las ${args.salida}`]
            .filter(Boolean).join(' y ');
        return { proposal: actionPreview({
            action: 'correct_times', userId, visitId: visit.id, date: today,
            ...(startedAt && { startedAt }), ...(leftAt && { leftAt }),
        }, `Corrijo ${property.alias}: ${said}.`) };
    }

    const handlers: Record<string, (args: Args) => Promise<Outcome>> = {
        pendientes_de_hoy: async () => ({ result: { registro: (await readTodayBriefing(userId)).message } }),
        consultar: read,
        cloro_de_una_semana: chlorineWeek,
        crear_visita: createVisitProposal,
        iniciar_visita: startProposal,
        cerrar_visita: completeProposal,
        crear_recordatorio: reminderProposal,
        corregir_hora: correctionProposal,
    };

    const result = await runAgent<Proposal>({
        system: systemPrompt(),
        history,
        text: input,
        runTool: async (name, args) => handlers[name]?.(args) ?? problem('Herramienta desconocida.'),
        chat: async (messages, allowTools) => {
            const response = await groqResponse('/chat/completions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    model: MODEL, temperature: 0.3, reasoning_effort: 'low', messages,
                    tools: TOOLS, tool_choice: allowTools ? 'auto' : 'none',
                }),
            });
            return response.choices?.[0]?.message ?? {};
        },
    });
    return 'proposal' in result ? result.proposal : { kind: 'message' as const, ...result };
}
