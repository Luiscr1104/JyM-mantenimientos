import { TIMEZONE } from './dates';

// Costa Rica no usa horario de verano: el desfase es siempre UTC-6.
const OFFSET = '-06:00';

/** Combina un día de visita (YYYY-MM-DD) con una hora local HH:MM. */
export function timeOnDate(date: string, time: string): string | null {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
    const value = new Date(`${date}T${time}:00${OFFSET}`);
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
}

export function localDate(iso: string): string {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date(iso));
}

export function localTime(iso: string): string {
    return new Intl.DateTimeFormat('en-GB', {
        timeZone: TIMEZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).format(new Date(iso));
}

/** Devuelve el problema de un par de horas de llegada y salida, o `null` si es válido. */
export function visitTimesIssue(
    scheduledFor: string, startedAt: string | null, leftAt: string | null, now = Date.now(),
): string | null {
    if (!startedAt) return leftAt ? 'Falta la hora de llegada.' : null;
    for (const value of [startedAt, leftAt]) {
        if (!value) continue;
        if (localDate(value) !== scheduledFor) return 'La hora debe ser del mismo día de la visita.';
        if (new Date(value).getTime() > now + 60_000) return 'La hora no puede estar en el futuro.';
    }
    if (leftAt && new Date(leftAt) <= new Date(startedAt)) return 'La salida debe ser después de la llegada.';
    return null;
}
