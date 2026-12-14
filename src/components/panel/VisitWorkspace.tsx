import * as React from 'react';
import VisitProducts, { type ProductEntry } from './VisitProducts';
import WaterFillWidget, { type OpenWaterTask } from './WaterFillWidget';
import CloseVisitSheet from './CloseVisitSheet';
import { localTime, timeOnDate, visitTimesIssue } from '@/lib/visit-time';
import { formatDateTime, formatVisitDuration, visitStatusLabel, visitStatusStyle } from '@/lib/format';
import { addDays, formatLongDate, getToday } from '@/lib/dates';
import { WORK_TYPES, type WorkType } from '@/lib/visit-types';
import {
    EXIT_STEPS,
    normalizeChecklist,
    tasksForTypes,
    type VisitChecklistKey,
    type WorkChecklist,
} from '@/lib/visit-work';
import { deleteLocal, getLocal, listLocal, putLocal, syncVisit, withVisitLock, type LocalVisit } from '@/lib/automatic-visits';
import type { ProductKey } from '@/lib/products';

type Status = 'scheduled' | 'in_progress' | 'completed' | 'skipped';
type SaveState = 'saved' | 'pending' | 'saving' | 'error';
type EventKind = 'arrival' | 'departure' | 'reopen' | 'skip' | 'time_correction';

interface VisitEventInfo {
    kind: EventKind;
    occurredAt: string;
    actor: string | null;
}

const eventLabels: Record<EventKind, string> = {
    arrival: 'Llegada',
    departure: 'Salida',
    reopen: 'Visita reabierta',
    skip: 'Visita omitida / salida',
    time_correction: 'Hora corregida',
};

interface Props {
    id: string;
    userId: string;
    date: string;
    propertyId: string;
    propertyName: string;
    initialProducts: ProductEntry[];
    initialWaterTasks: OpenWaterTask[];
    initialFollowUp: { id: string; scheduledFor: string } | null;
    initialEvents: VisitEventInfo[];
    initial: {
        status: Status;
        workTypes: WorkType[];
        startedAt: string | null;
        completedAt: string | null;
        leftAt: string | null;
        checklist: Record<string, boolean> | null;
        notes: string | null;
        pendingReason: string | null;
        pumpStartedAt: string | null;
        pumpStoppedAt: string | null;
    };
}

interface Draft {
    workTypes: WorkType[];
    checklist: WorkChecklist;
    notes: string;
    pendingReason: string;
}

const saveLabels: Record<SaveState, string> = {
    saved: 'Guardado en este dispositivo',
    pending: 'Cambios sin guardar',
    saving: 'Guardando…',
    error: 'Error al guardar',
};

function elapsed(start: string, end: string | null, now: number) {
    const seconds = Math.max(0, Math.floor(((end ? new Date(end).getTime() : now) -
        new Date(start).getTime()) / 1000));
    return `${String(Math.floor(seconds / 3600)).padStart(2, '0')}:${String(
        Math.floor((seconds % 3600) / 60),
    ).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

export default function VisitWorkspace({
    id, userId, date, propertyId, propertyName, initial, initialProducts, initialWaterTasks,
    initialFollowUp, initialEvents,
}: Props) {
    const [status, setStatus] = React.useState<Status>(initial.status);
    const [draft, setDraft] = React.useState<Draft>({
        workTypes: initial.workTypes,
        checklist: normalizeChecklist(initial.checklist),
        notes: initial.notes ?? '',
        pendingReason: initial.pendingReason ?? '',
    });
    const [pumpStartedAt, setPumpStartedAt] = React.useState(initial.pumpStartedAt);
    const [pumpStoppedAt, setPumpStoppedAt] = React.useState(initial.pumpStoppedAt);
    const [startedAt, setStartedAt] = React.useState(initial.startedAt);
    const [leftAt, setLeftAt] = React.useState(initial.leftAt ?? initial.completedAt);
    const [events, setEvents] = React.useState(initialEvents);
    const [followUp, setFollowUp] = React.useState(initialFollowUp);
    const [followUpDate, setFollowUpDate] = React.useState(() => addDays(date > getToday() ? date : getToday(), 1));
    const [now, setNow] = React.useState(Date.now());
    const [saveState, setSaveState] = React.useState<SaveState>('saved');
    const [dirty, setDirty] = React.useState(false);
    const [busy, setBusy] = React.useState(false);
    const [error, setError] = React.useState('');
    const [local, setLocal] = React.useState<LocalVisit | null>(null);
    const [loaded, setLoaded] = React.useState(false);
    const [closing, setClosing] = React.useState(false);
    const [arrivalTime, setArrivalTime] = React.useState('');
    const [stillOpen, setStillOpen] = React.useState<Array<{ id: string; name: string }>>([]);
    const [correcting, setCorrecting] = React.useState(false);
    const localRef = React.useRef<LocalVisit | null>(null);
    const dirtyRef = React.useRef(false);
    const queue = React.useRef<Promise<void>>(Promise.resolve());
    const version = React.useRef(0);
    const syncTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

    React.useEffect(() => {
        let active = true;
        async function load() {
            try {
                let visit = await getLocal(userId, id);
                if (!visit && navigator.onLine && initial.status !== 'completed' && initial.status !== 'skipped') {
                    const response = await fetch(`/api/panel/offline/prepare?date=${date}`, {
                        cache: 'no-store', signal: AbortSignal.timeout(12_000),
                    });
                    if (!response.ok) throw new Error('No se pudo preparar esta visita en el teléfono.');
                    const data = await response.json() as { userId: string; visits: LocalVisit[] };
                    if (data.userId !== userId) throw new Error('La sesión cambió. Vuelve a entrar.');
                    const prepared = data.visits.find((entry) => entry.id === id);
                    if (prepared) {
                        await withVisitLock(userId, id, async () => {
                            const existing = await getLocal(userId, id);
                            if (!existing) await putLocal({ ...prepared, ownerId: userId });
                        });
                        visit = await getLocal(userId, id);
                    }
                }
                if (!active) return;
                if (visit) applyLocal(visit);
                else if (initial.status !== 'completed' && initial.status !== 'skipped')
                    setError('Esta visita no se guardó antes de perder internet. Conéctate para prepararla.');
            } catch (reason) {
                if (active) setError(reason instanceof Error ? reason.message : 'No se pudo abrir el almacenamiento local.');
            } finally {
                if (active) setLoaded(true);
            }
        }
        void load();
        const onChange = () => {
            void getLocal(userId, id).then((visit) => {
                if (active && visit && !dirtyRef.current && visit.syncId !== localRef.current?.syncId) applyLocal(visit);
                if (active && visit && !dirtyRef.current && visit.syncId === localRef.current?.syncId) {
                    localRef.current = visit;
                    setLocal(visit);
                }
                if (active && !visit && localRef.current?.completedAt) {
                    localRef.current = null;
                    setLocal(null);
                    setStatus('completed');
                    setSaveState('saved');
                }
            }).catch(() => {});
        };
        window.addEventListener('jym-visits-changed', onChange);
        window.addEventListener('focus', onChange);
        return () => {
            active = false;
            window.removeEventListener('jym-visits-changed', onChange);
            window.removeEventListener('focus', onChange);
        };
    }, [id, userId, date]);

    function applyLocal(visit: LocalVisit) {
        localRef.current = visit;
        setLocal(visit);
        setStatus(visit.completedAt ? 'completed' : visit.status);
        setStartedAt(visit.startedAt);
        setPumpStartedAt(visit.pumpStartedAt);
        setPumpStoppedAt(visit.pumpStoppedAt);
        setLeftAt(visit.completedAt);
        setDraft({ ...visit.work, checklist: normalizeChecklist(visit.work.checklist) });
    }

    async function changeLocal(change: (visit: LocalVisit) => LocalVisit, updateDraft = true) {
        const updated = await withVisitLock(userId, id, async () => {
            const current = await getLocal(userId, id);
            if (!current) throw new Error('Esta visita no está disponible en el teléfono.');
            if (current.conflict) throw new Error(current.conflict);
            const next = { ...change(current), pending: true, syncId: crypto.randomUUID() };
            await putLocal(next);
            return next;
        });
        if (updateDraft) applyLocal(updated);
        else { localRef.current = updated; setLocal(updated); }
        if (navigator.onLine) {
            if (syncTimer.current) clearTimeout(syncTimer.current);
            syncTimer.current = setTimeout(() => { void syncVisit(userId, id); }, 1_000);
        }
    }
    React.useEffect(() => () => { if (syncTimer.current) clearTimeout(syncTimer.current); }, []);

    const running = Boolean(pumpStartedAt && !pumpStoppedAt);
    const selectedTasks = tasksForTypes(draft.workTypes);
    const completedTasks = selectedTasks.filter(({ key }) => draft.checklist[key]).length;
    const editable = status === 'in_progress' && loaded && !!local && !local.conflict;

    React.useEffect(() => {
        if (!running) return;
        const interval = window.setInterval(() => setNow(Date.now()), 1_000);
        return () => window.clearInterval(interval);
    }, [running]);

    React.useEffect(() => {
        const warn = (event: BeforeUnloadEvent) => {
            if (!dirty && saveState !== 'saving') return;
            event.preventDefault();
            event.returnValue = '';
        };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [dirty, saveState]);

    async function request(url: string, method: 'POST' | 'PUT', body: unknown) {
        const response = await fetch(url, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(12_000),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error ?? 'No se pudo completar la acción.');
        return data;
    }

    function persist(value: Draft, revision: number): Promise<void> {
        const job = queue.current.catch(() => {}).then(async () => {
            setSaveState('saving');
            await changeLocal((current) => ({ ...current, work: value }), false);
            if (revision === version.current) {
                setSaveState('pending');
                setDirty(false);
                dirtyRef.current = false;
                setError('');
            }
        }).catch((reason: unknown) => {
            setSaveState('error');
            setError(reason instanceof Error ? reason.message : 'No se pudo guardar el progreso.');
            throw reason;
        });
        queue.current = job;
        return job;
    }

    function edit(value: Draft) {
        setDraft(value);
        setDirty(true);
        dirtyRef.current = true;
        setSaveState('pending');
        setError('');
        void persist(value, ++version.current).catch(() => {});
    }

    async function saveNow() {
        if (!editable) return false;
        try {
            await queue.current;
            if (dirty) await persist(draft, ++version.current);
            return true;
        } catch {
            return false;
        }
    }

    async function start() {
        setBusy(true);
        setError('');
        try {
            const at = arrivalTime ? timeOnDate(date, arrivalTime) : new Date().toISOString();
            const problem = at ? visitTimesIssue(date, at, null) : 'Hora de llegada inválida.';
            if (!at || (arrivalTime && problem)) throw new Error(problem ?? 'Hora de llegada inválida.');
            await changeLocal((current) => ({ ...current, startedAt: at, status: 'in_progress' }));
            setEvents((current) => [...current, { kind: 'arrival', occurredAt: at, actor: null }]);
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : 'No se pudo iniciar la visita.');
        } finally {
            setBusy(false);
        }
    }

    async function pump(action: 'start' | 'stop', at = new Date().toISOString()) {
        setBusy(true);
        setError('');
        try {
            await changeLocal((current) => action === 'start'
                ? { ...current, pumpStartedAt: at, pumpStoppedAt: null }
                : { ...current, pumpStoppedAt: at });
            setNow(Date.now());
            return true;
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : 'No se pudo actualizar la bomba.');
            return false;
        } finally {
            setBusy(false);
        }
    }

    async function complete(leftTime: string) {
        setError('');
        const at = leftTime ? timeOnDate(date, leftTime) : new Date().toISOString();
        const problem = !at ? 'Hora de salida inválida.' : leftTime ? visitTimesIssue(date, startedAt, at) : null;
        if (!at || problem) {
            setError(problem ?? 'Hora de salida inválida.');
            return;
        }
        if (pumpStartedAt && at < pumpStartedAt) {
            setError('La salida no puede ser antes de encender la bomba.');
            return;
        }
        if (pumpStoppedAt && at < pumpStoppedAt) {
            setError('La salida no puede ser antes de apagar la bomba.');
            return;
        }
        setBusy(true);
        if (!(await saveNow()) || (running && !(await pump('stop', at)))) {
            setBusy(false);
            return;
        }
        setBusy(true);
        try {
            await changeLocal((current) => ({ ...current, completedAt: at }));
            setEvents((current) => [...current, { kind: 'departure', occurredAt: at, actor: null }]);
            setClosing(false);
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : 'No se pudo completar la visita.');
        } finally {
            setBusy(false);
        }
    }

    async function correctTimes(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setError('');
        const form = new FormData(event.currentTarget);
        const arrival = String(form.get('arrival') ?? '');
        const departure = String(form.get('departure') ?? '');
        if (!navigator.onLine || localRef.current?.pending) {
            setError('Para corregir horas necesitas conexión y no tener cambios pendientes de sincronizar.');
            return;
        }
        setBusy(true);
        try {
            await request(`/api/panel/visits/${id}/times`, 'PUT', {
                ...(arrival && { startedAt: timeOnDate(date, arrival) }),
                ...(departure && { leftAt: timeOnDate(date, departure) }),
            });
            // La copia local quedó desactualizada; se vuelve a preparar desde el servidor.
            await deleteLocal(userId, id);
            window.location.replace(`/panel/visitas/${id}`);
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : 'No se pudo corregir la hora.');
            setBusy(false);
        }
    }

    // Otra visita abierta suele significar que se olvidó marcar su salida.
    React.useEffect(() => {
        if (status !== 'in_progress') return;
        void listLocal(userId).then((visits) => setStillOpen(visits
            .filter((visit) => visit.id !== id && visit.date === date &&
                visit.status === 'in_progress' && !visit.completedAt)
            .map((visit) => ({ id: visit.id, name: visit.propertyName })))).catch(() => {});
    }, [userId, id, date, status]);

    // Acciones que llegan desde el aviso de GPS o una notificación.
    const action = React.useRef<string | null>(null);
    React.useEffect(() => {
        const url = new URL(window.location.href);
        if (!action.current) action.current = url.searchParams.get('accion');
        if (!action.current || !loaded || !local || local.conflict) return;
        const requested = action.current;
        action.current = null;
        url.searchParams.delete('accion');
        window.history.replaceState(null, '', url);
        if (requested === 'llegada' && status === 'scheduled') void start();
        if (requested === 'cerrar' && status === 'in_progress') setClosing(true);
    }, [loaded, local, status]);

    async function scheduleFollowUp(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setBusy(true);
        setError('');
        try {
            const data = await request(`/api/panel/visits/${id}/follow-up`, 'POST', { date: followUpDate });
            setFollowUp(data.visit);
        } catch (reason) {
            setError(reason instanceof DOMException && reason.name === 'TimeoutError'
                ? 'La red tardó demasiado. Comprueba si el seguimiento ya se agendó antes de volver a pulsar.'
                : reason instanceof Error ? reason.message : 'No se pudo agendar el seguimiento.');
        } finally {
            setBusy(false);
        }
    }

    function toggle(key: VisitChecklistKey) {
        edit({ ...draft, checklist: { ...draft.checklist, [key]: !draft.checklist[key] } });
    }

    return (
        <div className="space-y-5">
            {!loaded && <p role="status">Abriendo visita guardada en el teléfono…</p>}
            {local?.conflict && <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm font-bold text-red-900">
                Conflicto: {local.conflict} La copia local no se borrará. No continúes editando hasta revisar el registro con conexión.
                <div className="mt-2 flex flex-wrap gap-3">
                    <a href={`/panel/visitas/${id}`} target="_blank" rel="noopener noreferrer" className="underline">
                        Comparar con el servidor ↗
                    </a>
                    <button type="button" className="underline" onClick={() => {
                        if (!navigator.onLine || !window.confirm(
                            'Solo descarta la copia local cuando hayas confirmado que TODO el trabajo está en el servidor. No se puede deshacer.',
                        )) return;
                        void deleteLocal(userId, id).then(() => window.location.reload())
                            .catch(() => setError('No se pudo descartar la copia local.'));
                    }}>Ya resolví el conflicto: descartar copia local</button>
                </div>
            </div>}
            {local?.pending && <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-bold text-amber-900">
                {local.completedAt ? 'Salida guardada en el teléfono; pendiente de confirmar en el servidor.' :
                    'Cambios guardados en el teléfono; pendientes de sincronizar.'}
            </p>}
            <p className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                Estado:
                <span aria-live="polite" className={`rounded-full border px-3 py-1 text-xs font-bold ${visitStatusStyle(status)}`}>
                    {visitStatusLabel(status)}
                </span>
            </p>
            {(startedAt || leftAt || events.length > 0) && (
                <section className="rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
                    <h2 className="font-extrabold text-slate-900">Tiempo en la propiedad</h2>
                    <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-slate-700">
                        {startedAt && <p>Llegada: <strong>{formatDateTime(startedAt)}</strong></p>}
                        {leftAt && <p>Salida: <strong>{formatDateTime(leftAt)}</strong></p>}
                        {formatVisitDuration(startedAt, leftAt) && (
                            <p>Duración: <strong>{formatVisitDuration(startedAt, leftAt)}</strong></p>
                        )}
                    </div>
                    <p className="mt-1 text-xs text-slate-500">Horas reales registradas en Costa Rica.</p>
                    {startedAt && (status === 'in_progress' || status === 'completed') && !correcting && (
                        <button type="button" onClick={() => setCorrecting(true)}
                            className="mt-1 min-h-11 text-sm font-bold text-sky-800 underline">Corregir hora</button>
                    )}
                    {startedAt && correcting && (
                        <form onSubmit={correctTimes} className="mt-3 flex flex-wrap items-end gap-3">
                            <label className="text-xs font-bold text-slate-700">Llegada
                                <input type="time" name="arrival" required defaultValue={localTime(startedAt)}
                                    className="mt-1 block h-11 rounded-xl border border-slate-300 px-3 text-sm" />
                            </label>
                            {leftAt && <label className="text-xs font-bold text-slate-700">Salida
                                <input type="time" name="departure" required defaultValue={localTime(leftAt)}
                                    className="mt-1 block h-11 rounded-xl border border-slate-300 px-3 text-sm" />
                            </label>}
                            <button type="submit" disabled={busy} className="panel-btn panel-btn-primary">Guardar hora</button>
                            <button type="button" onClick={() => setCorrecting(false)}
                                className="panel-btn panel-btn-secondary">Cancelar</button>
                        </form>
                    )}
                    {events.length > 0 && (
                        <details className="mt-2 text-xs text-slate-600">
                            <summary className="cursor-pointer font-semibold text-sky-700">Ver historial</summary>
                            <ul className="mt-2 space-y-1">
                                {events.map((entry, index) => (
                                    <li key={`${entry.occurredAt}-${index}`}>
                                        {eventLabels[entry.kind]} · {formatDateTime(entry.occurredAt)}
                                        {entry.actor && ` · ${entry.actor}`}
                                    </li>
                                ))}
                            </ul>
                        </details>
                    )}
                </section>
            )}
            {error && (
                <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-800">
                    {error}
                </div>
            )}
            {status === 'scheduled' && loaded && local && (
                <section className="rounded-2xl border border-sky-200 bg-sky-50 p-5">
                    <p className="mb-4 text-sm text-sky-900">Al llegar a la propiedad, registra la hora para iniciar la parada.</p>
                    <label className="mb-3 flex items-center justify-between gap-3 text-sm font-semibold text-sky-900">
                        ¿Llegaste antes? Hora (vacío = ahora)
                        <input type="time" value={arrivalTime} onChange={(event) => setArrivalTime(event.target.value)}
                            className="h-11 rounded-xl border border-sky-300 bg-white px-3" />
                    </label>
                    <button type="button" onClick={start} disabled={busy}
                        className="panel-btn panel-btn-primary panel-btn-main w-full sm:w-auto">
                        {busy ? 'Registrando…' : 'Marcar llegada'}
                    </button>
                </section>
            )}
            {status === 'completed' && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-sm font-semibold text-emerald-900">
                    {local?.pending ? 'Salida local pendiente de sincronizar. No está confirmada en el servidor.' :
                        'Salida registrada. El trabajo y las horas están disponibles para consulta.'}
                    <a href={`/panel/ruta?date=${date}`} className="mt-3 block font-bold text-sky-800 underline">Volver a la ruta</a>
                </div>
            )}
            {status === 'skipped' && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-700">
                    Visita omitida. Reábrela desde la agenda si necesitas trabajar en ella.
                </div>
            )}
            {status === 'in_progress' && stillOpen.map((visit) => (
                <div key={visit.id} role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm font-semibold text-amber-900">
                    {visit.name} sigue abierta. ¿Olvidaste marcar la salida?
                    <a href={`/panel/visitas/${visit.id}?accion=cerrar`} className="mt-2 block font-bold underline">
                        Cerrarla ahora
                    </a>
                </div>
            ))}
            {(editable || status === 'completed') && (
                <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                    <h2 className="text-lg font-extrabold text-slate-900">Tipos de mantenimiento</h2>
                    <p className="mt-1 text-xs text-slate-500">Selecciona los trabajos realizados en esta parada.</p>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                        {WORK_TYPES.map(({ key, label }) => (
                            <label key={key} className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-800">
                                <input type="checkbox" disabled={!editable} checked={draft.workTypes.includes(key)}
                                    onChange={() => {
                                        const workTypes = draft.workTypes.includes(key)
                                            ? draft.workTypes.filter((type) => type !== key)
                                            : [...draft.workTypes, key];
                                        if (workTypes.length > 0) edit({ ...draft, workTypes });
                                    }}
                                    className="h-5 w-5 shrink-0 accent-sky-700" />
                                {label}
                            </label>
                        ))}
                    </div>
                </section>
            )}

            {(editable || status === 'completed') && <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                <div className="flex items-center justify-between gap-2">
                    <h2 className="text-lg font-extrabold text-slate-900">Mantenimiento</h2>
                    <span className="text-sm font-bold text-sky-700">{completedTasks}/{selectedTasks.length}</span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                    Lista de trabajo provisional; confirmar los pasos con José.
                </p>
                <div className="mt-4 space-y-2">
                    {selectedTasks.map(({ key, label }) => (
                        <label key={key} className="flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-800">
                            <input type="checkbox" disabled={!editable} checked={draft.checklist[key]}
                                onChange={() => toggle(key)} className="h-6 w-6 shrink-0 accent-sky-700" />
                            {label}
                        </label>
                    ))}
                </div>
            </section>}

            {status === 'completed' && !local?.pending && draft.workTypes.includes('flocculation') && (
                <section className="rounded-2xl border border-sky-200 bg-sky-50 p-4 sm:p-5">
                    <h2 className="text-lg font-extrabold text-slate-900">Seguimiento de floculación</h2>
                    {followUp ? (
                        <p className="mt-2 text-sm text-slate-700">
                            Visita programada para {formatLongDate(followUp.scheduledFor)}.{' '}
                            <a href={`/panel/visitas/${followUp.id}`} className="font-bold text-sky-800 underline">
                                Ver visita
                            </a>
                        </p>
                    ) : (
                        <form onSubmit={(event) => void scheduleFollowUp(event)} className="mt-2 space-y-3">
                            <p className="text-sm text-slate-700">
                                Generalmente se revisa al día siguiente; confirma o cambia la fecha.
                            </p>
                            <div className="flex flex-wrap items-end gap-2">
                                <label className="text-sm font-semibold text-slate-700">
                                    Fecha de regreso
                                    <input type="date" required min={addDays(date, 1)} value={followUpDate}
                                        onChange={(event) => setFollowUpDate(event.target.value)}
                                        className="mt-1 block h-12 rounded-xl border border-slate-300 bg-white px-3 text-base" />
                                </label>
                                <button type="submit" disabled={busy} className="panel-btn panel-btn-primary">
                                    {busy ? 'Agendando…' : 'Agendar seguimiento'}
                                </button>
                            </div>
                        </form>
                    )}
                </section>
            )}

            {(editable || status === 'completed') && <VisitProducts
                visitId={id} editable={editable && !!local && !local.conflict}
                initial={initialProducts}
                localEntries={local ? local.products.map((entry, index) => ({
                    id: `base-${index}`, product: entry.product, quantity: String(entry.quantity),
                })).filter((_, index) => !(local.removedProducts ?? []).includes(index))
                    .concat(local.addedProducts.map((entry, index) => ({
                    id: `added-${index}`, product: entry.product, quantity: String(entry.quantity),
                }))) : undefined}
                onLocalChange={local ? async (action) => {
                    if (action.action === 'add') {
                        if (!Number.isFinite(action.quantity) || action.quantity < 0.01 || action.quantity > 100000 ||
                            Math.round(action.quantity * 100) !== action.quantity * 100) throw new Error('Cantidad inválida.');
                        await changeLocal((current) => ({ ...current, addedProducts: [
                            ...current.addedProducts, { product: action.product as ProductKey, quantity: action.quantity },
                        ] }));
                    } else {
                        if (action.productId.startsWith('base-')) {
                            const index = Number(action.productId.slice(5));
                            await changeLocal((current) => ({ ...current, removedProducts: [
                                ...(current.removedProducts ?? []), index,
                            ] }));
                        } else {
                            const index = Number(action.productId.slice(6));
                            await changeLocal((current) => ({
                                ...current, addedProducts: current.addedProducts.filter((_, i) => i !== index),
                            }));
                        }
                    }
                } : undefined} />}

            {(editable || status === 'completed' || initialWaterTasks.length > 0) && <WaterFillWidget initial={initialWaterTasks}
                visitId={id} propertyId={propertyId} propertyName={propertyName}
                canCreate={editable && typeof navigator !== 'undefined' && navigator.onLine && !local?.pending} />}
            {editable && (typeof navigator === 'undefined' || !navigator.onLine || local?.pending) && (
                <p className="text-xs text-amber-900">
                    Las tareas de llaves de llenado y los seguimientos se agendan al volver la conexión
                    y después de confirmar esta visita en el servidor. Usa una alarma del teléfono.
                </p>
            )}

            {(editable || status === 'completed') && <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                <h2 className="text-lg font-extrabold text-slate-900">Temporizador de bomba</h2>
                <p className="mt-1 text-xs text-slate-500">
                    Solo registra tiempo; no controla la bomba. Si José activó los avisos,
                    recibirá un recordatorio a los 30 minutos. Usa también una alarma del teléfono.
                </p>
                <p role="timer" className="my-4 font-mono text-4xl font-extrabold tabular-nums text-slate-900">
                    {pumpStartedAt ? elapsed(pumpStartedAt, pumpStoppedAt, now) : '00:00:00'}
                </p>
                {!pumpStartedAt && editable && (
                    <button type="button" disabled={busy} onClick={() => pump('start')}
                        className="panel-btn panel-btn-primary w-full sm:w-auto">
                        Registrar encendido
                    </button>
                )}
                {running && editable && (
                    <button type="button" disabled={busy} onClick={() => pump('stop')}
                        className="panel-btn w-full bg-amber-600 text-white hover:bg-amber-700 sm:w-auto">
                        Registrar apagado
                    </button>
                )}
                {pumpStoppedAt && <p className="text-sm font-semibold text-emerald-800">Tiempo registrado. Verifica físicamente el estado del equipo.</p>}
            </section>}

            {(editable || status === 'completed') && <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                <div>
                    <label htmlFor="visit-notes" className="block text-sm font-bold text-slate-800">Notas de la visita</label>
                    <textarea id="visit-notes" rows={3} maxLength={2000} disabled={!editable}
                        value={draft.notes} onChange={(event) => edit({ ...draft, notes: event.target.value })}
                        placeholder="Observaciones, mediciones, problemas encontrados…"
                        className="mt-2 w-full rounded-xl border border-slate-300 p-3 text-sm text-slate-900 outline-none focus:border-sky-600 disabled:bg-slate-50" />
                </div>
                {completedTasks < selectedTasks.length && (
                    <div>
                        <label htmlFor="pending-reason" className="block text-sm font-bold text-amber-900">
                            ¿Qué quedó pendiente y por qué? *
                        </label>
                        <textarea id="pending-reason" rows={2} maxLength={1000} disabled={!editable}
                            value={draft.pendingReason} onChange={(event) => edit({ ...draft, pendingReason: event.target.value })}
                            placeholder="Ej.: No se pudo limpiar el filtro porque no había acceso al cuarto de máquinas."
                            className="mt-2 w-full rounded-xl border border-amber-300 p-3 text-sm text-slate-900 outline-none focus:border-amber-600 disabled:bg-slate-50" />
                    </div>
                )}
            </section>}

            {status === 'completed' && <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                <h2 className="text-lg font-extrabold text-slate-900">Antes de salir</h2>
                <ul className="mt-2 space-y-1 text-sm text-slate-700">
                    {EXIT_STEPS.map(({ key, label }) => <li key={key}>{draft.checklist[key] ? '✓' : '—'} {label}</li>)}
                </ul>
            </section>}

            {editable && loaded && local && (
                <div className="sticky bottom-20 z-20 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur lg:bottom-4">
                    <p aria-live="polite" className="mb-2 text-center text-xs font-semibold text-slate-600">
                        Trabajo: {completedTasks}/{selectedTasks.length} ·{' '}
                        {dirty || saveState === 'error' ? saveLabels[saveState] : local.pending ? 'Guardado · pendiente de sincronizar' : 'Confirmado en el servidor'}
                    </p>
                    {saveState === 'error' && <button type="button" onClick={() => void saveNow()}
                        className="panel-btn mb-2 w-full border border-red-300 text-red-800">Reintentar guardado</button>}
                    <button type="button" disabled={busy} onClick={() => { setError(''); setClosing(true); }}
                        className="panel-btn panel-btn-main w-full bg-emerald-700 text-white hover:bg-emerald-800">
                        Cerrar visita
                    </button>
                </div>
            )}
            {editable && closing && (
                <CloseVisitSheet propertyName={propertyName} workTypes={draft.workTypes} checklist={draft.checklist}
                    pendingReason={draft.pendingReason} pumpRunning={running} busy={busy} error={error}
                    onChange={(checklist, pendingReason) => edit({ ...draft, checklist, pendingReason })}
                    onConfirm={(leftTime) => void complete(leftTime)} onClose={() => setClosing(false)} />
            )}
        </div>
    );
}
