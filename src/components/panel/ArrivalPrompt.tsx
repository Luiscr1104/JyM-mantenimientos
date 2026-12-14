import * as React from 'react';
import { listLocal } from '@/lib/automatic-visits';
import { getToday } from '@/lib/dates';
import { readGeofence, type GeofenceEvent, type GeofenceState, type GeoVisit } from '@/lib/geofence';
import { GPS_SETTING, GPS_SETTING_EVENT } from './GpsSettings';

const CACHE_KEY = 'jym-geo-visits';

/** Con la app abierta, avisa al llegar o salir de una propiedad con visita hoy. */
export default function ArrivalPrompt({ userId }: { userId: string }) {
    const [enabled, setEnabled] = React.useState(false);
    const [event, setEvent] = React.useState<GeofenceEvent | null>(null);
    const visits = React.useRef<GeoVisit[]>([]);
    const state = React.useRef<GeofenceState>({});
    const dismissed = React.useRef(new Set<string>());

    React.useEffect(() => {
        const read = () => setEnabled(localStorage.getItem(GPS_SETTING) === '1');
        read();
        window.addEventListener(GPS_SETTING_EVENT, read);
        return () => window.removeEventListener(GPS_SETTING_EVENT, read);
    }, []);

    React.useEffect(() => {
        if (!enabled || !navigator.geolocation) return;
        let active = true;
        async function refresh() {
            let data: { date: string; visits: GeoVisit[] } | null = null;
            try {
                const response = await fetch('/api/panel/visits/today-geo', {
                    cache: 'no-store', signal: AbortSignal.timeout(10_000),
                });
                if (response.ok) {
                    data = await response.json();
                    localStorage.setItem(CACHE_KEY, JSON.stringify(data));
                }
            } catch { /* Sin red se usa la última lista del día. */ }
            try { data ??= JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null'); } catch { data = null; }
            // El estado guardado en el teléfono es más reciente que el del servidor.
            const local = new Map((await listLocal(userId).catch(() => [])).map((visit) => [visit.id, visit]));
            if (!active) return;
            visits.current = data?.date !== getToday() ? [] : data.visits.flatMap((visit) => {
                const saved = local.get(visit.id);
                if (saved?.completedAt) return [];
                return [{ ...visit, status: saved?.status ?? visit.status }];
            });
        }
        void refresh();
        const interval = window.setInterval(() => void refresh(), 60_000);
        const onChange = () => { setEvent(null); void refresh(); };
        window.addEventListener('jym-visits-changed', onChange);
        const watch = navigator.geolocation.watchPosition(({ coords }) => {
            const result = readGeofence(state.current, visits.current,
                { lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy });
            state.current = result.state;
            const next = result.event;
            if (!next || dismissed.current.has(`${next.type}:${next.visit.id}`)) return;
            setEvent((current) => {
                if (current?.type === next.type && current.visit.id === next.visit.id) return current;
                navigator.vibrate?.(200);
                return next;
            });
        }, () => {}, { enableHighAccuracy: true, maximumAge: 10_000 });
        return () => {
            active = false;
            window.clearInterval(interval);
            window.removeEventListener('jym-visits-changed', onChange);
            navigator.geolocation.clearWatch(watch);
        };
    }, [enabled, userId]);

    if (!enabled || !event) return null;
    const arrival = event.type === 'arrival';
    return (
        <div role="alert" className="fixed inset-x-4 top-20 z-40 mx-auto max-w-md rounded-2xl border border-sky-300 bg-white p-4 shadow-xl lg:top-4">
            <p className="text-sm font-extrabold text-slate-900">
                {arrival ? `Llegaste a ${event.visit.name}` : `Saliste de ${event.visit.name}`}
            </p>
            <div className="mt-3 flex gap-2">
                <a href={`/panel/visitas/${event.visit.id}?accion=${arrival ? 'llegada' : 'cerrar'}`}
                    className="panel-btn panel-btn-primary flex-1">
                    {arrival ? 'Marcar llegada' : 'Cerrar visita'}
                </a>
                <button type="button" className="panel-btn panel-btn-secondary" onClick={() => {
                    dismissed.current.add(`${event.type}:${event.visit.id}`);
                    setEvent(null);
                }}>Ahora no</button>
            </div>
        </div>
    );
}
