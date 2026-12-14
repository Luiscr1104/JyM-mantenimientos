import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bestOpenOrder, orsRoute } from '../src/lib/ors-routes';

test('ordena por tiempo de carretera y no por el orden recibido', () => {
    // Origen, A, B, C: lo más corto es C → A → B.
    assert.deepEqual(bestOpenOrder([
        [0, 50, 90, 10], [50, 0, 10, 20], [90, 10, 0, 80], [10, 20, 80, 0],
    ]), [2, 0, 1]);
});

test('envía longitud antes que latitud y devuelve los tramos', async () => {
    const calls: Array<{ url: string; body: any }> = [];
    const fake = (async (url: string, init: RequestInit) => {
        calls.push({ url, body: JSON.parse(String(init.body)) });
        return new Response(JSON.stringify(url.includes('matrix')
            ? { durations: [[0, 100, 10], [100, 0, 10], [10, 10, 0]] }
            : { routes: [{ geometry: 'abc', summary: { distance: 1200.4, duration: 90 },
                segments: [{ distance: 500, duration: 40 }, { distance: 700, duration: 50 }] }] }));
    }) as typeof fetch;
    const result = await orsRoute('clave', { lat: 10, lng: -84 },
        [{ lat: 11, lng: -85 }, { lat: 12, lng: -86 }], true, fake);
    assert.deepEqual(result.order, [1, 0]);
    assert.equal(result.distanceMeters, 1200);
    assert.equal(result.legs.length, 2);
    assert.deepEqual(calls[1].body.coordinates, [[-84, 10], [-86, 12], [-85, 11]]);
});
