import * as React from 'react';

export const GPS_SETTING = 'jym-gps-arrival';
export const GPS_SETTING_EVENT = 'jym-gps-setting';

export default function GpsSettings() {
    const [enabled, setEnabled] = React.useState(false);
    const [message, setMessage] = React.useState('');
    React.useEffect(() => setEnabled(localStorage.getItem(GPS_SETTING) === '1'), []);

    function save(value: boolean) {
        localStorage.setItem(GPS_SETTING, value ? '1' : '0');
        setEnabled(value);
        window.dispatchEvent(new Event(GPS_SETTING_EVENT));
    }

    function toggle() {
        setMessage('');
        if (enabled) return save(false);
        if (!navigator.geolocation) return setMessage('Este dispositivo no ofrece ubicación.');
        // Pide el permiso en este momento, con el toque de la persona.
        navigator.geolocation.getCurrentPosition(() => save(true),
            () => setMessage('No se concedió el permiso de ubicación. Actívalo en los ajustes del teléfono.'),
            { timeout: 15_000 });
    }

    return (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-extrabold text-slate-900">Detectar llegada con GPS</h2>
            <p className="mt-1 text-sm text-slate-600">
                Propone marcar la llegada o la salida en este teléfono. Solo funciona con la app abierta en pantalla.
            </p>
            <label className="mt-3 flex min-h-11 items-center gap-3 text-sm font-semibold text-slate-800">
                <input type="checkbox" checked={enabled} onChange={toggle} className="h-6 w-6 accent-sky-700" />
                Activado en este teléfono
            </label>
            {message && <p role="alert" className="mt-2 text-sm font-semibold text-amber-800">{message}</p>}
        </section>
    );
}
