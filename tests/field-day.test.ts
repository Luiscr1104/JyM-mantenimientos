import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LocalVisit } from '../src/lib/automatic-visits';
import { buildDay, type DayExtras } from '../src/lib/field-day';
import { actionRequest, applyWater, sendable, sendActions, type OutboxAction } from '../src/lib/outbox';

const date = '2026-12-13';
const visit = (id: string, change: Partial<LocalVisit> = {}) => ({
    id, date, propertyName: id, status: 'scheduled', startedAt: null, completedAt: null, ...change,
}) as LocalVisit;
const extras = (change: Partial<DayExtras> = {}): DayExtras => ({
    date, route: [], origin: null, polyline: null, done: [], water: [], reminders: [], ...change,
});

test('lo marcado en el teléfono cambia Hoy sin esperar al servidor', () => {
    const day = buildDay([
        visit('a'), visit('b', { status: 'in_progress' }),
        visit('c', { completedAt: `${date}T15:00:00Z` }), visit('ayer', { date: '2026-12-12' }),
    ], extras({ route: ['c', 'a', 'b'] }), date);
    assert.deepEqual(day.pending.map(({ id }) => id), ['b', 'a']);
    assert.deepEqual(day.done.map(({ id }) => id), ['c']);
});

test('el orden sigue la ruta guardada y las llaves abiertas sobreviven al cambio de día', () => {
    const water = [{ id: 'w', propertyId: 'p', propertyName: 'Casa', visitId: null,
        createdAt: `${date}T10:00:00Z`, dueAt: `${date}T10:30:00Z`, delayMinutes: 30 }];
    assert.deepEqual(buildDay([visit('a'), visit('b')], extras({ route: ['b', 'a'] }), date)
        .pending.map(({ id }) => id), ['b', 'a']);
    assert.equal(buildDay([], extras({ date: '2026-12-12', water }), date).water.length, 1);
});

const open: OutboxAction = { type: 'water-open', id: 'llave', visitId: 'v', propertyId: 'p',
    propertyName: 'Casa', minutes: 30, at: `${date}T10:00:00.000Z` };

test('una llave abierta sin señal se ve de inmediato y conserva su hora', () => {
    const [task] = applyWater([], [open]);
    assert.equal(task.dueAt, `${date}T10:30:00.000Z`);
    assert.deepEqual(applyWater([task], [open]).length, 1);
    assert.deepEqual(applyWater([task], [{ type: 'water-close', id: 'llave', at: open.at }]), []);
    assert.deepEqual(actionRequest(open).body, { id: 'llave', minutes: 30, openedAt: open.at, visitId: 'v' });
});

test('la llave de una visita sin sincronizar espera, junto con su cierre', () => {
    const actions: OutboxAction[] = [open, { type: 'water-close', id: 'llave', at: open.at },
        { type: 'reminder-done', id: 'r' }];
    assert.deepEqual(sendable(actions, new Set(['v'])), [actions[2]]);
    assert.deepEqual(sendable(actions, new Set()), actions);
});

test('la cola se conserva sin red o sin sesión y descarta solo lo rechazado', async () => {
    const actions: OutboxAction[] = [{ type: 'reminder-done', id: '1' }, { type: 'reminder-done', id: '2' }];
    const failing = (async () => { throw new Error('sin red'); }) as typeof fetch;
    assert.equal((await sendActions(actions, failing)).sent, 0);
    for (const status of [401, 503]) {
        assert.equal((await sendActions(actions, (async () => new Response('', { status })) as typeof fetch)).sent, 0);
    }
    const rejected = await sendActions(actions,
        (async () => Response.json({ error: 'No existe' }, { status: 404 })) as typeof fetch);
    assert.deepEqual(rejected, { sent: 2, errors: ['No existe', 'No existe'] });
});
