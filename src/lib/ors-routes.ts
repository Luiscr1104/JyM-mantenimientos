import type { LatLng } from './geo';

// openrouteservice (HeiGIT): clave gratuita, datos de OpenStreetMap.
const BASE = 'https://api.heigit.org/openrouteservice/v2';

/** Orden de paradas (sin regreso) con menor tiempo. El índice 0 de la matriz es el origen. */
export function bestOpenOrder(durations: Array<Array<number | null>>): number[] {
    const cost = (order: number[]) => order.reduce(
        (total, stop, index) => total + (durations[index ? order[index - 1] + 1 : 0][stop + 1] ?? 1e9), 0);
    const pending = durations.slice(1).map((_, index) => index);
    let order: number[] = [];
    while (pending.length) {
        const from = order.length ? order[order.length - 1] + 1 : 0;
        let best = 0;
        for (let index = 1; index < pending.length; index += 1) {
            if ((durations[from][pending[index] + 1] ?? 1e9) < (durations[from][pending[best] + 1] ?? 1e9)) best = index;
        }
        order.push(...pending.splice(best, 1));
    }
    // Mejora local: mover una parada o invertir un tramo mientras acorte el recorrido.
    for (let improved = true; improved;) {
        improved = false;
        for (let i = 0; i < order.length; i += 1) {
            for (let j = 0; j < order.length; j += 1) {
                if (i === j) continue;
                const moved = [...order];
                moved.splice(j, 0, ...moved.splice(i, 1));
                const reversed = i < j ? [...order.slice(0, i), ...order.slice(i, j + 1).reverse(), ...order.slice(j + 1)] : order;
                for (const candidate of [moved, reversed]) {
                    if (cost(candidate) < cost(order) - 0.5) {
                        order = candidate;
                        improved = true;
                    }
                }
            }
        }
    }
    return order;
}

interface Directions {
    routes?: Array<{
        summary?: { distance?: number; duration?: number };
        segments?: Array<{ distance?: number; duration?: number }>;
        geometry?: string;
    }>;
}

export async function orsRoute(
    key: string, origin: LatLng, stops: LatLng[], optimize: boolean, request: typeof fetch = fetch,
) {
    async function post<T>(path: string, body: unknown): Promise<T> {
        const response = await request(`${BASE}${path}`, {
            method: 'POST',
            signal: AbortSignal.timeout(8_000),
            headers: { 'Content-Type': 'application/json', Authorization: key },
            body: JSON.stringify(body),
        });
        if (!response.ok) {
            throw new Error(`openrouteservice respondió ${response.status}: ${(await response.text()).slice(0, 300)}`);
        }
        return response.json() as Promise<T>;
    }

    const position = ({ lat, lng }: LatLng) => [lng, lat];
    let order = stops.map((_, index) => index);
    if (optimize && stops.length > 1) {
        const matrix = await post<{ durations?: Array<Array<number | null>> }>(
            '/matrix/driving-car', { locations: [origin, ...stops].map(position), metrics: ['duration'] });
        if (matrix.durations?.length !== stops.length + 1) throw new Error('openrouteservice no devolvió los tiempos.');
        order = bestOpenOrder(matrix.durations);
    }
    const coordinates = [origin, ...order.map((index) => stops[index])].map(position);
    const data = await post<Directions>('/directions/driving-car', {
        coordinates,
        // Fincas rurales: aceptar la carretera más cercana aunque esté lejos del marcador.
        radiuses: coordinates.map(() => -1),
    });
    const route = data.routes?.[0];
    if (!route?.geometry) throw new Error('openrouteservice no devolvió ninguna ruta.');
    const legs = (route.segments ?? []).map((segment) => ({
        distanceMeters: Math.round(segment.distance ?? 0),
        durationSeconds: Math.round(segment.duration ?? 0),
    }));
    return {
        order,
        distanceMeters: Math.round(route.summary?.distance ?? 0),
        durationSeconds: Math.round(route.summary?.duration ?? 0),
        polyline: route.geometry,
        source: 'ors' as const,
        legs: legs.length === stops.length ? legs : [],
    };
}
