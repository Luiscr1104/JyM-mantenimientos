import { GOOGLE_MAPS_API_KEY, GOOGLE_ROUTES_ENABLED, ORS_API_KEY } from 'astro:env/server';
import { estimateRoute, type LatLng } from './geo';
import { orsRoute } from './ors-routes';

export interface RouteOptimization {
    order: number[];
    distanceMeters: number | null;
    durationSeconds: number | null;
    polyline: string | null;
    source: 'ors' | 'google' | 'fallback';
    /** Tramo hasta cada parada, en el mismo orden que `order`. */
    legs: RouteLeg[];
}

export interface RouteLeg {
    distanceMeters: number;
    durationSeconds: number;
}

const ENDPOINT = 'https://routes.googleapis.com/directions/v2:computeRoutes';
const MAX_WAYPOINTS = 25;

export function isGoogleRoutesEnabled(): boolean {
    // El modo estimado es el predeterminado: no genera consumo de Google.
    return GOOGLE_ROUTES_ENABLED === 'true' && Boolean(GOOGLE_MAPS_API_KEY);
}

interface GoogleRoute {
    distanceMeters?: number;
    duration?: string;
    polyline?: { encodedPolyline?: string };
    optimizedIntermediateWaypointIndex?: number[];
    legs?: Array<{ distanceMeters?: number; duration?: string }>;
}

const seconds = (value?: string) => (value ? Number(value.replace('s', '')) : NaN);

function googleLatLng(point: LatLng) {
    return { location: { latLng: { latitude: point.lat, longitude: point.lng } } };
}

async function callGoogle(
    origin: LatLng, stops: LatLng[], suggestedOrder: number[], optimize = true,
): Promise<RouteOptimization> {
    // Google optimiza puntos intermedios, pero necesita un destino fijo.
    // Elegimos la última parada con el orden estimado y optimizamos las anteriores.
    const destinationIndex = suggestedOrder[suggestedOrder.length - 1];
    const intermediateIndices = suggestedOrder.slice(0, -1);
    const response = await fetch(ENDPOINT, {
        method: 'POST',
        signal: AbortSignal.timeout(8_000),
        headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': GOOGLE_MAPS_API_KEY ?? '',
            'X-Goog-FieldMask':
                'routes.distanceMeters,routes.duration,routes.optimizedIntermediateWaypointIndex,routes.polyline.encodedPolyline,routes.legs.distanceMeters,routes.legs.duration',
        },
        body: JSON.stringify({
            origin: googleLatLng(origin),
            destination: googleLatLng(stops[destinationIndex]),
            ...(intermediateIndices.length > 0 && {
                intermediates: intermediateIndices.map((index) => googleLatLng(stops[index])),
            }),
            travelMode: 'DRIVE',
            routingPreference: 'TRAFFIC_UNAWARE',
            optimizeWaypointOrder: optimize && intermediateIndices.length > 1,
            polylineQuality: 'OVERVIEW',
        }),
    });

    if (!response.ok) {
        const detail = await response.text();
        throw new Error(`Google Routes respondió ${response.status}: ${detail.slice(0, 300)}`);
    }

    const data = (await response.json()) as { routes?: GoogleRoute[] };
    const route = data.routes?.[0];

    if (!route) throw new Error('Google Routes no devolvió ninguna ruta.');

    const identity = intermediateIndices.map((_, index) => index);
    const optimized = route.optimizedIntermediateWaypointIndex ?? [];

    const order =
        optimized.length === identity.length &&
        new Set(optimized).size === identity.length &&
        optimized.every((index) => Number.isInteger(index) && index >= 0 && index < identity.length)
            ? optimized.map((index) => intermediateIndices[index])
            : intermediateIndices;

    const duration = seconds(route.duration);
    const legs = (route.legs ?? []).map((leg) => ({
        distanceMeters: leg.distanceMeters ?? 0,
        durationSeconds: seconds(leg.duration) || 0,
    }));

    return {
        order: [...order, destinationIndex],
        distanceMeters: route.distanceMeters ?? null,
        durationSeconds: Number.isFinite(duration) ? duration : null,
        legs: legs.length === stops.length ? legs : [],
        polyline: route.polyline?.encodedPolyline ?? null,
        source: 'google',
    };
}

export async function optimizeRoute(origin: LatLng, stops: LatLng[]): Promise<RouteOptimization> {
    if (stops.length === 0) {
        return { order: [], distanceMeters: 0, durationSeconds: 0, polyline: null, source: 'fallback', legs: [] };
    }

    const estimated = estimateRoute(origin, stops);
    // openrouteservice es gratuito; Google queda como alternativa opcional.
    if (ORS_API_KEY && stops.length <= MAX_WAYPOINTS) {
        try {
            return await orsRoute(ORS_API_KEY, origin, stops, true);
        } catch (error) {
            console.error('[ors-routes] Falló la optimización:', error);
        }
    }
    if (isGoogleRoutesEnabled() && stops.length <= MAX_WAYPOINTS) {
        try {
            return await callGoogle(origin, stops, estimated.order);
        } catch (error) {
            console.error('[google-routes] Falló la optimización, uso línea recta:', error);
        }
    }

    return { ...estimated, polyline: null, source: 'fallback', legs: [] };
}

/** Recorrido por carretera respetando el orden recibido; `null` si Google no está disponible. */
export async function routeForFixedOrder(origin: LatLng, stops: LatLng[]): Promise<RouteOptimization | null> {
    if (stops.length === 0 || stops.length > MAX_WAYPOINTS) return null;
    if (ORS_API_KEY) {
        try {
            return await orsRoute(ORS_API_KEY, origin, stops, false);
        } catch (error) {
            console.error('[ors-routes] No se pudo trazar el orden manual:', error);
        }
    }
    if (!isGoogleRoutesEnabled()) return null;
    try {
        return await callGoogle(origin, stops, stops.map((_, index) => index), false);
    } catch (error) {
        console.error('[google-routes] No se pudo trazar el orden manual:', error);
        return null;
    }
}
