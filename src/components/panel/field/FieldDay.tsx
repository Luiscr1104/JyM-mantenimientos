import * as React from 'react';
import VisitWorkspace from '@/components/panel/VisitWorkspace';
import WaterFillWidget from '@/components/panel/WaterFillWidget';
import { listLocal, type LocalVisit } from '@/lib/automatic-visits';
import { buildDay, readDayExtras, type DayExtras, type DayVisit } from '@/lib/field-day';
import { applyWater, enqueue, flushOutbox, OUTBOX_EVENT, readOutbox } from '@/lib/outbox';
import { formatLongDate, getToday } from '@/lib/dates';
import { formatDistance, formatDuration, formatTime, visitStatusLabel, visitStatusStyle } from '@/lib/format';
import { decodePolyline, googleMapsStopUrl } from '@/lib/geo';
import { workTypesLabel } from '@/lib/visit-types';

const RouteMap = React.lazy(() => import('@/components/panel/RouteMap'));

interface Snapshot { visits: LocalVisit[]; extras: DayExtras | null }

function useHash() {
    const [hash, setHash] = React.useState(window.location.hash);
    React.useEffect(() => {
        const change = () => setHash(window.location.hash);
        window.addEventListener('hashchange', change);
        return () => window.removeEventListener('hashchange', change);
    }, []);
    return hash;
}

function useSnapshot(userId: string) {
    const [snapshot, setSnapshot] = React.useState<Snapshot | null>(null);
    React.useEffect(() => {
        let active = true;
        const load = () => {
            void listLocal(userId).catch(() => []).then((visits) => {
                if (active) setSnapshot({ visits, extras: readDayExtras(userId) });
            });
        };
        load();
        const events = ['jym-visits-changed', OUTBOX_EVENT, 'focus'];
        events.forEach((name) => window.addEventListener(name, load));
        return () => {
            active = false;
            events.forEach((name) => window.removeEventListener(name, load));
        };
    }, [userId]);
    return snapshot;
}

function times(visit: DayVisit) {
    return [visit.startedAt && `Llegada ${formatTime(visit.startedAt)}`,
        visit.leftAt && `Salida ${formatTime(visit.leftAt)}`].filter(Boolean).join(' · ');
}

function Stop({ visit, index, featured }: { visit: DayVisit; index: number; featured: boolean }) {
    const current = visit.status === 'in_progress';
    const hasLocation = visit.lat != null && visit.lng != null;
    return (
        <li className={`min-w-0 overflow-hidden rounded-2xl border border-l-4 bg-white shadow-sm ${featured
            ? current ? 'border-amber-200 border-l-amber-500' : 'border-sky-200 border-l-sky-600'
            : 'border-slate-200 border-l-transparent'}`}>
            <details className="group" name="today-stops">
                <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 px-3 py-2.5 sm:px-4 [&::-webkit-details-marker]:hidden">
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold ${featured
                        ? current ? 'bg-amber-600 text-white' : 'bg-sky-700 text-white' : 'bg-slate-100 text-slate-600'}`}>
                        {index + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-extrabold text-slate-900 sm:text-base">{visit.name}</span>
                        <span className="mt-0.5 block truncate text-xs text-slate-500">{visit.clientName}</span>
                    </span>
                    <span className={`shrink-0 rounded-full border px-2 py-1 text-[11px] font-bold ${featured && !current
                        ? 'border-sky-200 bg-sky-50 text-sky-800' : visitStatusStyle(visit.status)}`}>
                        {featured && !current ? 'Siguiente' : visitStatusLabel(visit.status)}
                    </span>
                    <span className="shrink-0 text-lg leading-none text-sky-700 transition-transform group-open:rotate-180" aria-hidden="true">⌄</span>
                </summary>
                <div className="border-t border-slate-100 px-4 pb-4 pt-3 sm:px-5">
                    {visit.startedAt && <p className="mb-3 text-xs text-slate-600">{times(visit)}</p>}
                    <div className={`grid gap-2 ${hasLocation ? 'grid-cols-2' : 'grid-cols-1'}`}>
                        <a href={`#visita/${visit.id}`} className="panel-btn panel-btn-primary min-h-11 w-full">
                            {current ? 'Continuar visita' : 'Abrir visita'}
                        </a>
                        {hasLocation && (
                            <a href={googleMapsStopUrl({ lat: visit.lat!, lng: visit.lng! })} target="_blank"
                                rel="noopener noreferrer" className="panel-btn panel-btn-secondary min-h-11 w-full">Navegar</a>
                        )}
                    </div>
                </div>
            </details>
        </li>
    );
}

function routeSummary(extras: DayExtras | null) {
    if (extras?.routeSource === 'manual') return 'Orden ajustado manualmente.';
    if (extras?.distanceMeters != null && extras.durationSeconds != null) {
        return `Ruta calculada · ${formatDistance(extras.distanceMeters)} · ${formatDuration(extras.durationSeconds)} de recorrido${extras.routeSource === 'fallback' ? ' (estimado)' : ''}.`;
    }
    return extras?.route.length ? 'Ruta lista.' : 'Organiza el recorrido para empezar.';
}

function DayCard({ date, extras, pending, done }: {
    date: string; extras: DayExtras | null; pending: number; done: number;
}) {
    const total = pending + done;
    const finished = total > 0 && pending === 0;
    const percent = total ? Math.round((done / total) * 100) : 0;
    const accent = finished ? 'text-emerald-800' : 'text-sky-800';
    return (
        <section className={`relative overflow-hidden rounded-3xl border bg-gradient-to-br via-white to-white p-5 shadow-sm sm:p-7 ${finished
            ? 'border-emerald-200 from-emerald-50' : 'border-sky-200 from-sky-50'}`}>
            <span className={`pointer-events-none absolute -right-12 -top-16 h-44 w-44 rounded-full ${finished
                ? 'bg-emerald-100/60' : 'bg-sky-100/70'}`} aria-hidden="true"></span>
            <div className="relative">
                <p className={`text-xs font-extrabold uppercase tracking-wider ${accent}`}>Tu jornada</p>
                <h2 className="mt-2 pr-6 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                    {finished ? 'Jornada completada'
                        : total > 0 ? `Te ${pending === 1 ? 'queda' : 'quedan'} ${pending} ${pending === 1 ? 'visita' : 'visitas'}`
                            : extras ? 'No hay visitas para hoy' : 'Agenda sin descargar'}
                </h2>
                <p className="mt-2 text-sm text-slate-600">
                    {finished ? 'No quedan visitas pendientes hoy.'
                        : total > 0 ? routeSummary(extras)
                            : extras ? 'Agrega una visita o revisa las sugerencias en el resumen.'
                                : 'Todavía no se ha descargado la agenda de hoy. Se intentará apenas haya señal.'}
                </p>
                {total > 0 && (
                    <div className="mt-6 max-w-2xl rounded-2xl border border-white bg-white/80 p-4 shadow-sm sm:p-5">
                        <div className="flex flex-wrap items-end justify-between gap-2">
                            <p className="text-sm font-semibold text-slate-700">Visitas completadas</p>
                            <p className="text-xl font-extrabold text-slate-900">{done} <span className="text-sm font-semibold text-slate-500">de {total}</span></p>
                        </div>
                        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar"
                            aria-label="Visitas completadas hoy" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
                            <div className={`h-full rounded-full ${finished ? 'bg-emerald-600' : 'bg-sky-600'}`} style={{ width: `${percent}%` }}></div>
                        </div>
                        <p className="mt-2 text-xs font-medium text-slate-500">{percent}% de las visitas de hoy</p>
                    </div>
                )}
                <div className="mt-5 flex flex-wrap items-center gap-2">
                    {pending > 0 && <a href="#ruta" className="panel-btn panel-btn-primary w-full sm:w-auto">Ver ruta</a>}
                    <a href={`/panel/agenda?date=${date}`} className="panel-btn panel-btn-secondary w-full sm:w-auto">
                        {total === 0 ? 'Agregar visita' : finished ? 'Ver agenda' : 'Editar agenda'}
                    </a>
                    <a href="/panel/reportes" className={`inline-flex min-h-12 items-center px-2 text-sm font-bold hover:underline ${accent}`}>
                        Reporte semanal →
                    </a>
                </div>
            </div>
        </section>
    );
}

function Today({ userId, snapshot, showMap }: { userId: string; snapshot: Snapshot; showMap: boolean }) {
    const date = getToday();
    const day = buildDay(snapshot.visits, snapshot.extras, date);
    const extras = snapshot.extras?.date === date ? snapshot.extras : null;
    const actions = readOutbox(userId);
    const water = applyWater(day.water, actions);
    const reminders = day.reminders.filter((reminder) =>
        !actions.some((action) => action.type === 'reminder-done' && action.id === reminder.id));
    const [map, setMap] = React.useState(showMap);
    React.useEffect(() => { if (showMap) setMap(true); }, [showMap]);

    const origin = extras?.origin ?? null;
    const stops = day.pending.filter((visit) => visit.status === 'scheduled' && visit.lat != null && visit.lng != null)
        .map((visit, index) => ({ order: index + 1, lat: visit.lat!, lng: visit.lng!, label: visit.name }));
    const polyline = origin && extras?.polyline
        ? decodePolyline(extras.polyline)
        : stops.map((stop) => [stop.lat, stop.lng] as [number, number]);

    async function done(id: string) {
        enqueue(userId, { type: 'reminder-done', id });
        if (navigator.onLine) await flushOutbox(userId).catch(() => {});
    }

    return (
        <div className="space-y-5">
            <header>
                <h1 className="text-2xl font-extrabold text-slate-900">Hoy</h1>
                <p className="text-sm text-slate-600">{formatLongDate(date)}</p>
            </header>

            <section className="rounded-2xl border border-sky-200 bg-white p-4 shadow-sm sm:p-5">
                <h2 className="text-lg font-extrabold text-slate-900">Mis recordatorios</h2>
                {reminders.length > 0 ? (
                    <ul className="mt-3 space-y-2">
                        {reminders.map((reminder) => (
                            <li key={reminder.id} className="flex items-center justify-between gap-3 rounded-xl bg-sky-50 p-3">
                                <div className="min-w-0">
                                    <p className="break-words font-semibold text-slate-900">{reminder.title}</p>
                                    <p className="text-xs text-slate-600">
                                        {reminder.dueDate === date ? 'Hoy' : `Pendiente del ${reminder.dueDate}`}
                                        {reminder.dueAt ? ` · ${formatTime(reminder.dueAt)}` : ''}
                                    </p>
                                </div>
                                <button type="button" onClick={() => void done(reminder.id)}
                                    aria-label={`Marcar como hecho: ${reminder.title}`}
                                    className="min-h-11 shrink-0 rounded-lg bg-sky-700 px-3 text-sm font-bold text-white">Hecho</button>
                            </li>
                        ))}
                    </ul>
                ) : <p className="mt-2 text-sm text-slate-500">
                    {extras ? 'Sin recordatorios pendientes para hoy.' : 'Recordatorios sin descargar todavía.'}
                </p>}
            </section>

            {water.length > 0 && <WaterFillWidget compact initial={day.water} />}

            <DayCard date={date} extras={extras} pending={day.pending.length} done={day.done.length} />

            {day.pending.length > 0 && (
                <section>
                    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                        <h2 className="text-lg font-extrabold text-slate-900">Paradas por atender</h2>
                        <span className="text-xs font-semibold text-slate-500">{day.pending.length} por atender</span>
                    </div>
                    <ul className="space-y-2">
                        {day.pending.map((visit, index) =>
                            <Stop key={visit.id} visit={visit} index={index} featured={index === 0} />)}
                    </ul>
                </section>
            )}

            {stops.length > 0 && (
                <div id="ruta">
                    {map ? (
                        navigator.onLine ? (
                            <React.Suspense fallback={<p className="text-sm text-slate-500">Abriendo mapa…</p>}>
                                <RouteMap stops={stops} base={origin} polyline={polyline} height={280}
                                    estimated={!extras?.polyline} />
                            </React.Suspense>
                        ) : <p className="text-sm text-slate-500">El mapa necesita señal. «Navegar» abre tu aplicación de mapas.</p>
                    ) : <button type="button" onClick={() => setMap(true)} className="panel-btn panel-btn-secondary w-full">
                        Ver mapa de la ruta
                    </button>}
                </div>
            )}

            {day.done.length > 0 && (
                <details className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 shadow-sm sm:p-5">
                    <summary className="min-h-11 cursor-pointer font-extrabold text-emerald-900">
                        Visitas completadas ({day.done.length})
                    </summary>
                    <ul className="mt-2 space-y-2">
                        {day.done.map((visit) => (
                            <li key={visit.id}>
                                <a href={`#visita/${visit.id}`} className="block rounded-xl bg-white p-3">
                                    <span className="font-bold text-slate-900">{visit.name}</span>
                                    <span className="block text-xs text-slate-600">{times(visit)}</span>
                                </a>
                            </li>
                        ))}
                    </ul>
                </details>
            )}

            <nav className="flex flex-wrap gap-x-5 text-sm font-bold text-sky-800">
                <a href={`/panel/ruta?date=${date}`} className="flex min-h-11 items-center">Cambiar orden de la ruta</a>
                <a href="/panel/resumen" className="flex min-h-11 items-center">Resumen y sugerencias</a>
            </nav>
        </div>
    );
}

function Visit({ userId, id, snapshot }: { userId: string; id: string; snapshot: Snapshot }) {
    const visit = snapshot.visits.find((entry) => entry.id === id);
    // Se fija al abrir: VisitWorkspace sigue los cambios por su cuenta.
    const [opened, setOpened] = React.useState(visit);
    React.useEffect(() => { if (visit && !opened) setOpened(visit); }, [visit, opened]);

    if (!opened) {
        return (
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-700">
                <a href="#" className="font-bold text-sky-800">← Hoy</a>
                <p>Esta visita no está guardada en el teléfono.</p>
                <a href={`/panel/visitas/${id}?servidor=1`} className="panel-btn panel-btn-primary">Abrir con conexión</a>
            </div>
        );
    }

    const water = (snapshot.extras?.water ?? []).filter((task) =>
        task.propertyId === opened.propertyId || task.visitId === id);
    return (
        <div className="mx-auto max-w-3xl space-y-4">
            <header>
                <a href="#" className="inline-flex min-h-11 items-center text-sm font-bold text-sky-800">← Hoy</a>
                <h1 className="text-2xl font-extrabold text-slate-900">{opened.propertyName}</h1>
                <p className="text-sm text-slate-600">{[opened.clientName, opened.address].filter(Boolean).join(' · ')}</p>
                <p className="text-xs font-semibold text-sky-800">{workTypesLabel(opened.work.workTypes)}</p>
            </header>
            {(opened.gateCode || opened.accessNotes || opened.pumpNotes) && (
                <section className="rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-700">
                    {opened.gateCode && <p><strong>Portón:</strong> {opened.gateCode}</p>}
                    {opened.accessNotes && <p><strong>Acceso:</strong> {opened.accessNotes}</p>}
                    {opened.pumpNotes && <p><strong>Bomba:</strong> {opened.pumpNotes}</p>}
                </section>
            )}
            <VisitWorkspace key={id} id={id} userId={userId} date={opened.date}
                propertyId={opened.propertyId ?? ''} propertyName={opened.propertyName}
                initialProducts={[]} initialWaterTasks={water} initialFollowUp={null} initialEvents={[]}
                initial={{
                    status: opened.completedAt ? 'completed' : opened.status,
                    workTypes: opened.work.workTypes, startedAt: opened.startedAt,
                    completedAt: opened.completedAt, leftAt: opened.completedAt,
                    checklist: opened.work.checklist, notes: opened.work.notes,
                    pendingReason: opened.work.pendingReason,
                    pumpStartedAt: opened.pumpStartedAt, pumpStoppedAt: opened.pumpStoppedAt,
                }} />
            <a href={`/panel/visitas/${id}?servidor=1`} className="flex min-h-11 items-center text-sm font-bold text-sky-800">
                Más detalles y equipos (necesita señal) →
            </a>
        </div>
    );
}

export default function FieldDay({ userId }: { userId: string }) {
    const hash = useHash();
    const snapshot = useSnapshot(userId);
    if (!snapshot) return <p role="status">Abriendo el día guardado en el teléfono…</p>;
    const id = /^#visita\/([0-9a-f-]{36})$/.exec(hash)?.[1];
    return id
        ? <Visit key={id} userId={userId} id={id} snapshot={snapshot} />
        : <Today userId={userId} snapshot={snapshot} showMap={hash === '#ruta'} />;
}
