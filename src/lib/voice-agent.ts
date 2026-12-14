import { normalizeName } from './voice-assistant';

export const MAX_HISTORY = 10;
export const MAX_TOOL_ROUNDS = 4;
export const MAX_QUESTIONS_IN_A_ROW = 2;
export const STUCK_MESSAGE = 'No estoy logrando entenderte. Mejor escribilo, o hacelo desde la pantalla.';

export interface Turn { role: 'user' | 'assistant'; content: string }
export interface ToolCall { id: string; type: 'function'; function: { name: string; arguments: string } }
export type AgentMessage =
    | { role: 'system' | 'user'; content: string }
    | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
    | { role: 'tool'; tool_call_id: string; content: string };

/** Una propuesta termina el turno: nada se escribe sin que la persona confirme. */
export type ToolOutcome<P> = { result: unknown } | { proposal: P };
export type AgentResult<P> =
    | { proposal: P }
    | { message: string; expectsReply: boolean; stuck: boolean };

const asksSomething = (text: string) => /\?\s*$/.test(text.trim());

export async function runAgent<P>({ system, history, text, chat, runTool }: {
    system: string;
    history: Turn[];
    text: string;
    chat: (messages: AgentMessage[], allowTools: boolean) => Promise<{ content?: string | null; tool_calls?: ToolCall[] }>;
    runTool: (name: string, args: Record<string, unknown>) => Promise<ToolOutcome<P>>;
}): Promise<AgentResult<P>> {
    const turns = history.slice(-MAX_HISTORY);
    const messages: AgentMessage[] = [
        { role: 'system', content: system }, ...turns, { role: 'user', content: text },
    ];
    for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
        const reply = await chat(messages, round < MAX_TOOL_ROUNDS - 1);
        if (!reply.tool_calls?.length) return finish(reply.content?.trim() ?? '', turns);
        messages.push({ role: 'assistant', content: reply.content ?? null, tool_calls: reply.tool_calls });
        for (const call of reply.tool_calls) {
            let args: Record<string, unknown> = {};
            try { args = JSON.parse(call.function.arguments || '{}') ?? {}; } catch { /* La herramienta explica qué falta. */ }
            const outcome = await runTool(call.function.name, args);
            if ('proposal' in outcome) return outcome;
            messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(outcome.result) });
        }
    }
    return finish('', turns);
}

function finish<P>(message: string, history: Turn[]): AgentResult<P> {
    const previous = history.filter((turn) => turn.role === 'assistant').map((turn) => turn.content);
    const question = asksSomething(message);
    let questions = question ? 1 : 0;
    for (let index = previous.length - 1; question && index >= 0 && asksSomething(previous[index]); index -= 1) {
        questions += 1;
    }
    const repeated = previous.some((entry) => normalizeName(entry) === normalizeName(message));
    if (!message || (question && repeated) || questions > MAX_QUESTIONS_IN_A_ROW) {
        return { message: STUCK_MESSAGE, expectsReply: false, stuck: true };
    }
    return { message, expectsReply: question, stuck: false };
}

/** El nombre debe haberse dicho (o estar entre las opciones que se acaban de leer). */
export function wasSaid(value: string, history: Turn[], text: string): boolean {
    const name = normalizeName(value).replace(/^(?:la |el )?(?:casa|piscina|propiedad) (?:de |del )?/, '');
    if (name.length < 2) return false;
    const lastAnswer = [...history].reverse().find((turn) => turn.role === 'assistant');
    return [...history.filter((turn) => turn.role === 'user'), ...(lastAnswer ? [lastAnswer] : []),
        { content: text }].some((turn) => ` ${normalizeName(turn.content)} `.includes(` ${name} `));
}

/** Lo dicho por la persona, de lo más reciente a lo anterior (solo tres turnos). */
export function userPhrases(history: Turn[], text: string): string[] {
    return [text, ...history.filter((turn) => turn.role === 'user').map((turn) => turn.content).reverse()].slice(0, 3);
}

export function saidEverythingDone(phrases: string[]): boolean {
    return phrases.some((phrase) => /\b(?:todo|toda|listo|lista|hecho|hecha|hice|hicimos|complet\w+|termin\w+)\b/
        .test(normalizeName(phrase)));
}
