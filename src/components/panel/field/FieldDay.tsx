import * as React from 'react';
import VisitWorkspace from '@/components/panel/VisitWorkspace';
import WaterFillWidget from '@/components/panel/WaterFillWidget';
import { listLocal, type LocalVisit } from '@/lib/automatic-visits';
import { buildDay, readDayExtras, type DayExtras, type DayVisit } from '@/lib/field-day';
import { applyWater, enqueue, flushOutbox, OUTBOX_EVENT, readOutbox } from '@/lib/outbox';
import { formatLongDate, getToday } from '@/lib/dates';
import { formatTime } from '@/lib/format';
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

function Stop({ visit, index }: { visit: DayVisit; index: number }) {
    const current = visit.status === 'in_progress';
    return (
        <li className={`rounded-2xl border bg-white p-4 shadow-sm ${current || index === 0
            ? 'border-sky-300 ring-1 ring-sky-100' : 'border-slate-200'}`}>
            <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-700 text-sm font-extrabold text-white">
                    {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                    <p className="truncate font-extrabold text-slate-900">{visit.name}</p>
                    <p className="truncate text-sm text-slate-600">{visit.clientName}</p>
                    {current && <p className="text-xs font-bold text-sky-800">Visita en curso · {times(visit)}</p>}
                </div>
            </div>
            <div className={`mt-3 grid gap-2 ${visit.lat != null && visit.lng != null ? 'grid-cols-2' : 'grid-cols-1'}`}>
                <a href={`#visita/${visit.id}`} className="panel-btn min-h-12 bg-emerald-700 text-white hover:bg-emerald-800">
                    {current ? 'Continuar' : 'Abrir visita'}
                </a>
                {visit.lat != null && visit.lng != null && (
                    <a href={googleMapsStopUrl({ lat: visit.lat, lng: visit.lng })} target="_blank"
                        rel="noopener noreferrer" className="panel-btn panel-btn-secondary min-h-12">Navegar</a>
                )}
            </div>
        </li>
    );
}

function Today({ userId, snapshot, showMap }: { userId: string; snapshot: Snapshot; showMap: boolean }) {
    const date = getToday();
    const day = buildDay(snapshot.visits, snapshot.extras, date);
    const actions = readOutbox(userId);
    const water = applyWater(day.water, actions);
    const reminders = day.reminders.filter((reminder) =>
        !actions.some((action) => action.type === 'reminder-done' && action.id === reminder.id));
    const [map, setMap] = React.useState(showMap);
    React.useEffect(() => { if (showMap) setMap(true); }, [showMap]);

    const origin = snapshot.extras?.date === date ? snapshot.extras.origin : null;
    const stops = day.pending.filter((visit) => visit.status === 'scheduled' && visit.lat != null && visit.lng != null)
        .map((visit, index) => ({ order: index + 1, lat: visit.lat!, lng: visit.lng!, label: visit.name }));
    const polyline = origin && snapshot.extras?.polyline
        ? decodePolyline(snapshot.extras.polyline)
        : stops.map((stop) => [stop.lat, stop.lng] as [number, number]);
    const total = day.pending.length + day.done.length;

    async function done(id: string) {
        enqueue(userId, { type: 'reminder-done', id });
        if (navigator.onLine) await flushOutbox(userId).catch(() => {});
    }

    return (
        <div className="space-y-5">
            <header>
                <h1 className="text-2xl font-extrabold text-slate-900">Hoy</h1>
                <p className="text-sm text-slate-600">{formatLongDate(date)}
                    {total > 0 && ` · ${day.done.length} de ${total} completadas`}</p>
            </header>

            {reminders.length > 0 && (
                <ul className="space-y-2">
                    {reminders.map((reminder) => (
                        <li key={reminder.id} className="flex items-center justify-between gap-3 rounded-xl border border-sky-200 bg-white p-3">
                            <p className="min-w-0 break-words font-semibold text-slate-900">{reminder.title}
                                {reminder.dueAt && <span className="block text-xs text-slate-600">{formatTime(reminder.dueAt)}</span>}
                            </p>
                            <button type="button" onClick={() => void done(reminder.id)}
                                className="min-h-11 shrink-0 rounded-lg bg-sky-700 px-3 text-sm font-bold text-white">Hecho</button>
                        </li>
                    ))}
                </ul>
            )}

            {water.length > 0 && <WaterFillWidget compact initial={day.water} />}

            {day.pending.length > 0 ? (
                <ul className="space-y-3">
                    {day.pending.map((visit, index) => <Stop key={visit.id} visit={visit} index={index} />)}
                </ul>
            ) : (
                <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-center text-sm text-slate-600">
                    {total > 0 ? 'Jornada completada.'
                        : snapshot.extras?.date === date ? 'No hay visitas programadas para hoy.'
                            : 'Todavía no se ha descargado la agenda de hoy. Se intentará apenas haya señal.'}
                </p>
            )}

            {stops.length > 0 && (map ? (
                navigator.onLine ? (
                    <React.Suspense fallback={<p className="text-sm text-slate-500">Abriendo mapa…</p>}>
                        <RouteMap stops={stops} base={origin} polyline={polyline} height={280}
                            estimated={!snapshot.extras?.polyline} />
                    </React.Suspense>
                ) : <p className="text-sm text-slate-500">El mapa necesita señal. «Navegar» abre tu aplicación de mapas.</p>
            ) : <button type="button" onClick={() => setMap(true)} className="panel-btn panel-btn-secondary w-full">
                Ver mapa de la ruta
            </button>)}

            {day.done.length > 0 && (
                <details className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
                    <summary className="min-h-11 cursor-pointer font-extrabold text-emerald-900">
                        Completadas ({day.done.length})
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
                <a href={`/panel/agenda?date=${date}`} className="flex min-h-11 items-center">Editar agenda</a>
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
