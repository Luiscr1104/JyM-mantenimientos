import * as React from 'react';
import { ArrowUpDown, BarChart3, CalendarDays, ChevronRight, LayoutDashboard, Map as MapIcon, type LucideIcon } from 'lucide-react';
import VisitWorkspace from '@/components/panel/VisitWorkspace';
import WaterFillWidget from '@/components/panel/WaterFillWidget';
import { listLocal, type LocalVisit } from '@/lib/automatic-visits';
import { buildDay, readDayExtras, type DayExtras, type DayVisit } from '@/lib/field-day';
import { applyWater, enqueue, flushOutbox, OUTBOX_EVENT, readOutbox } from '@/lib/outbox';
import { formatLongDate, getToday } from '@/lib/dates';
import { formatDistance, formatDuration, formatTime } from '@/lib/format';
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

function routeSummary(extras: DayExtras | null) {
    if (extras?.routeSource === 'manual') return 'Orden ajustado manualmente.';
    if (extras?.distanceMeters != null && extras.durationSeconds != null) {
        return `Ruta calculada · ${formatDistance(extras.distanceMeters)} · ${formatDuration(extras.durationSeconds)} de recorrido${extras.routeSource === 'fallback' ? ' (estimado)' : ''}.`;
    }
    return extras?.route.length ? 'Ruta lista.' : 'Organiza el recorrido para empezar.';
}

const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700';

function navigateUrl(visit: DayVisit) {
    return visit.lat != null && visit.lng != null ? googleMapsStopUrl({ lat: visit.lat, lng: visit.lng }) : null;
}

function DayHeader({ date, done, pending }: { date: string; done: number; pending: number }) {
    const total = done + pending;
    return (
        <header>
            <div className="flex items-baseline justify-between gap-3">
                <h1 className="text-2xl font-extrabold text-slate-900">Hoy</h1>
                {total > 0 && <p className="text-sm font-bold text-slate-700">{done} de {total} {total === 1 ? 'visita' : 'visitas'}</p>}
            </div>
            <p className="text-sm text-slate-600">{formatLongDate(date)}</p>
            {total > 0 && (
                <div className="mt-3 flex gap-1" role="progressbar" aria-label="Visitas completadas hoy"
                    aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
                    {Array.from({ length: total }, (_, index) => (
                        <span key={index} className={`h-2 flex-1 rounded-full ${index < done ? 'bg-emerald-600' : 'bg-slate-200'}`}></span>
                    ))}
                </div>
            )}
        </header>
    );
}

/** Lo único que importa en la calle: a cuál piscina ir y cómo llegar. */
function NextStop({ visit, gateCode, date, extras, done }: {
    visit: DayVisit | undefined; gateCode?: string | null; date: string; extras: DayExtras | null; done: number;
}) {
    if (!visit) {
        const finished = done > 0;
        return (
            <section className={`rounded-2xl border p-5 ${finished ? 'border-emerald-200 bg-emerald-50' : 'border-slate-200 bg-white'}`}>
                <h2 className="text-xl font-extrabold text-slate-900">
                    {finished ? 'Jornada completada' : extras ? 'No hay visitas para hoy' : 'Agenda sin descargar'}
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                    {finished ? 'No quedan visitas pendientes hoy.'
                        : extras ? 'Agrega una visita o revisa las sugerencias en el resumen.'
                            : 'Todavía no se ha descargado la agenda de hoy. Se intentará apenas haya señal.'}
                </p>
                <a href={`/panel/agenda?date=${date}`} className="panel-btn panel-btn-secondary mt-4 w-full sm:w-auto">
                    {finished ? 'Ver agenda' : 'Agregar visita'}
                </a>
            </section>
        );
    }

    const current = visit.status === 'in_progress';
    const url = navigateUrl(visit);
    return (
        <section aria-label={current ? 'Visita en curso' : 'Siguiente parada'}
            className={`rounded-2xl border border-l-8 bg-white p-4 shadow-md sm:p-5 ${current
                ? 'border-amber-300 border-l-amber-500' : 'border-sky-200 border-l-sky-700'}`}>
            <p className={`text-sm font-bold ${current ? 'text-amber-800' : 'text-sky-800'}`}>
                {current ? `En curso${visit.startedAt ? ` · ${times(visit)}` : ''}` : 'Siguiente parada'}
            </p>
            <h2 className="mt-1 break-words text-[1.75rem] font-extrabold leading-tight tracking-tight text-slate-900">{visit.name}</h2>
            {visit.clientName && <p className="mt-1 break-words text-[15px] text-slate-600">{visit.clientName}</p>}
            {gateCode && <p className="mt-2 text-[15px] text-slate-900">Portón: <strong className="text-xl">{gateCode}</strong></p>}
            <div className={`mt-4 grid gap-2 ${url ? 'min-[360px]:grid-cols-2' : ''}`}>
                {url && (
                    <a href={url} target="_blank" rel="noopener noreferrer"
                        className="panel-btn panel-btn-main panel-btn-primary w-full">Navegar</a>
                )}
                <a href={`#visita/${visit.id}`}
                    className={`panel-btn panel-btn-main w-full px-3 ${url ? 'panel-btn-secondary' : 'panel-btn-primary'}`}>
                    {current ? 'Continuar visita' : 'Abrir visita'}
                </a>
            </div>
        </section>
    );
}

function Reminders({ reminders, loaded, date, onDone }: {
    reminders: DayExtras['reminders']; loaded: boolean; date: string; onDone: (id: string) => void;
}) {
    return (
        <section>
            <h2 className="text-lg font-extrabold text-slate-900">Mis recordatorios</h2>
            {reminders.length === 0 ? (
                <p className="mt-2 rounded-2xl border border-slate-200 bg-white px-3 py-4 text-sm text-slate-500">
                    {loaded ? 'Sin recordatorios pendientes para hoy.' : 'Recordatorios sin descargar todavía.'}
                </p>
            ) : (
                <ul className="mt-2 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
                    {reminders.map((reminder) => (
                        <li key={reminder.id} className="flex items-center justify-between gap-3 px-3 py-2">
                            <div className="min-w-0">
                                <p className="break-words text-[15px] font-semibold text-slate-900">{reminder.title}</p>
                                <p className="text-[13px] text-slate-600">
                                    {reminder.dueDate === date ? 'Hoy' : `Pendiente del ${reminder.dueDate}`}
                                    {reminder.dueAt ? ` · ${formatTime(reminder.dueAt)}` : ''}
                                </p>
                            </div>
                            <button type="button" onClick={() => onDone(reminder.id)}
                                aria-label={`Marcar como hecho: ${reminder.title}`}
                                className={`panel-btn panel-btn-secondary min-h-11 shrink-0 ${focusRing}`}>Hecho</button>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

const toolClass = `panel-btn panel-btn-secondary min-h-16 flex-1 flex-col gap-1 px-2 text-center text-[13px] ${focusRing}`;

function MoreLink({ href, icon: Icon, title, hint }: { href: string; icon: LucideIcon; title: string; hint: string }) {
    return (
        <a href={href} className={`flex min-h-16 items-center gap-3 px-3 py-2 hover:bg-slate-50 ${focusRing}`}>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
                <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-bold text-slate-900">{title}</span>
                <span className="block text-[13px] text-slate-600">{hint}</span>
            </span>
            <ChevronRight className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
        </a>
    );
}

/** Un punto de la línea del recorrido: hecha, siguiente, en curso o pendiente. */
function RouteStop({ visit, number, next, last }: { visit: DayVisit; number: number; next: boolean; last: boolean }) {
    const done = visit.status === 'completed';
    const current = visit.status === 'in_progress';
    const url = done || next ? null : navigateUrl(visit);
    const node = done ? 'bg-emerald-600 text-white'
        : current ? 'bg-amber-500 text-slate-900'
            : next ? 'bg-sky-700 text-white' : 'border-2 border-sky-300 bg-white text-sky-900';
    const detail = done ? times(visit)
        : [current ? 'En curso' : next ? 'Siguiente' : null, visit.clientName].filter(Boolean).join(' · ');
    return (
        <li className="relative flex items-center gap-3">
            {!last && <span className="absolute left-[15px] top-1/2 h-full w-0.5 bg-sky-200" aria-hidden="true"></span>}
            <span className={`relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${node}`}
                aria-hidden="true">{done ? '✓' : number}</span>
            <a href={`#visita/${visit.id}`} className={`flex min-h-14 min-w-0 flex-1 flex-col justify-center rounded-xl px-2 py-1.5 ${focusRing} ${next || current
                ? current ? 'bg-amber-50' : 'bg-sky-50' : ''}`}>
                <span className={`truncate text-[15px] font-bold ${done ? 'text-slate-500' : 'text-slate-900'}`}>{visit.name}</span>
                <span className={`text-[13px] text-slate-600 ${done ? '' : 'truncate'}`}>
                    {done && <span className="sr-only">Completada. </span>}
                    {detail}
                </span>
            </a>
            {url && (
                <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`Navegar a ${visit.name}`}
                    className="panel-btn panel-btn-secondary min-h-11 shrink-0 px-3">Navegar</a>
            )}
        </li>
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

    const completed = [...day.done].sort((a, b) => (a.leftAt ?? '').localeCompare(b.leftAt ?? ''));
    const route = [...completed, ...day.pending];
    const next = day.pending[0];
    const gateCode = snapshot.visits.find((visit) => visit.id === next?.id)?.gateCode;

    const origin = extras?.origin ?? null;
    const stops = day.pending.filter((visit) => visit.status === 'scheduled' && visit.lat != null && visit.lng != null)
        .map((visit) => ({ order: route.indexOf(visit) + 1, lat: visit.lat!, lng: visit.lng!, label: visit.name }));
    const polyline = origin && extras?.polyline
        ? decodePolyline(extras.polyline)
        : stops.map((stop) => [stop.lat, stop.lng] as [number, number]);

    async function done(id: string) {
        enqueue(userId, { type: 'reminder-done', id });
        if (navigator.onLine) await flushOutbox(userId).catch(() => {});
    }

    return (
        <div className="mx-auto max-w-3xl space-y-5">
            <DayHeader date={date} done={day.done.length} pending={day.pending.length} />
            <NextStop visit={next} gateCode={gateCode} date={date} extras={extras} done={day.done.length} />
            <Reminders reminders={reminders} loaded={extras != null} date={date} onDone={(id) => void done(id)} />
            {water.length > 0 && <WaterFillWidget compact initial={day.water} />}

            {route.length > 0 && (
                <section>
                    <h2 className="text-lg font-extrabold text-slate-900">Ruta del día</h2>
                    {day.pending.length > 0 && <p className="text-[13px] text-slate-600">{routeSummary(extras)}</p>}
                    <ol className="mt-3 space-y-2">
                        {route.map((visit, index) => <RouteStop key={visit.id} visit={visit} number={index + 1}
                            next={visit.id === next?.id} last={index === route.length - 1} />)}
                    </ol>
                </section>
            )}

            <div id="ruta" className="space-y-2">
                <div className="flex gap-2">
                    {stops.length > 0 && !map && (
                        <button type="button" onClick={() => setMap(true)} className={toolClass}>
                            <MapIcon className="h-5 w-5 text-sky-700" aria-hidden="true" />
                            Ver mapa
                        </button>
                    )}
                    <a href={`/panel/ruta?date=${date}`} className={toolClass}>
                        <ArrowUpDown className="h-5 w-5 text-sky-700" aria-hidden="true" />
                        Reordenar
                    </a>
                    <a href={`/panel/agenda?date=${date}`} className={toolClass}>
                        <CalendarDays className="h-5 w-5 text-sky-700" aria-hidden="true" />
                        Editar agenda
                    </a>
                </div>
                {stops.length > 0 && map && (navigator.onLine ? (
                    <React.Suspense fallback={<p className="text-sm text-slate-500">Abriendo mapa…</p>}>
                        <RouteMap stops={stops} base={origin} polyline={polyline} height={280}
                            estimated={!extras?.polyline} />
                    </React.Suspense>
                ) : <p className="text-sm text-slate-500">El mapa necesita señal. «Navegar» abre tu aplicación de mapas.</p>)}
            </div>

            <nav aria-label="Más del panel" className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <MoreLink href="/panel/resumen" icon={LayoutDashboard} title="Resumen y sugerencias" hint="Recordatorios, bombas y vista general" />
                <MoreLink href="/panel/reportes" icon={BarChart3} title="Reporte semanal" hint="Lo hecho durante la semana" />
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
