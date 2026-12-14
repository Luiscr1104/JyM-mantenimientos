import { haversineMeters, type LatLng } from './geo';

export const ARRIVAL_RADIUS_METERS = 120;
export const DEPARTURE_RADIUS_METERS = 250;
export const MAX_ACCURACY_METERS = 100;
/** Lecturas seguidas necesarias para no reaccionar a un salto del GPS. */
export const REQUIRED_READINGS = 2;

export interface GeoVisit extends LatLng {
    id: string;
    name: string;
    status: 'scheduled' | 'in_progress';
}

export interface Reading extends LatLng {
    accuracy: number;
}

export interface GeofenceEvent {
    type: 'arrival' | 'departure';
    visit: GeoVisit;
}

export type GeofenceState = Record<string, number>;

/** Cuenta lecturas consecutivas dentro (llegada) o fuera (salida) de cada propiedad. */
export function readGeofence(
    state: GeofenceState, visits: GeoVisit[], reading: Reading,
): { state: GeofenceState; event: GeofenceEvent | null } {
    if (!(reading.accuracy <= MAX_ACCURACY_METERS)) return { state, event: null };
    const next: GeofenceState = {};
    let event: (GeofenceEvent & { distance: number }) | null = null;
    for (const visit of visits) {
        const distance = haversineMeters(reading, visit);
        const type = visit.status === 'scheduled' ? 'arrival' : 'departure';
        const matches = type === 'arrival'
            ? distance <= ARRIVAL_RADIUS_METERS : distance >= DEPARTURE_RADIUS_METERS;
        if (!matches) continue;
        next[visit.id] = (state[visit.id] ?? 0) + 1;
        if (next[visit.id] < REQUIRED_READINGS) continue;
        // La salida pendiente tiene prioridad; entre llegadas gana la más cercana.
        if (!event || (type === 'departure' && event.type === 'arrival') ||
            (type === event.type && distance < event.distance)) event = { type, visit, distance };
    }
    return { state: next, event: event && { type: event.type, visit: event.visit } };
}
