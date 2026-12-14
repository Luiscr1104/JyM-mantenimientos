import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readGeofence, type GeoVisit } from '../src/lib/geofence';
import { forgottenVisitAlerts, type AlertVisit } from '../src/lib/notification-policy';
import { timeOnDate, visitTimesIssue } from '../src/lib/visit-time';
import { emptyChecklist, getCompletionIssue, markAllDone } from '../src/lib/visit-work';
import { runAgent, saidEverythingDone, STUCK_MESSAGE, wasSaid, type ToolCall } from '../src/lib/voice-agent';

const home: GeoVisit = { id: 'a', name: 'Casa', lat: 10.47, lng: -84.64, status: 'scheduled' };
const near = { lat: 10.4701, lng: -84.64, accuracy: 20 };

test('la llegada exige dos lecturas precisas y la salida más distancia', () => {
    const first = readGeofence({}, [home], near);
    assert.equal(first.event, null);
    assert.equal(readGeofence(first.state, [home], near).event?.type, 'arrival');
    assert.equal(readGeofence(first.state, [home], { ...near, accuracy: 500 }).event, null);
    const open = [{ ...home, status: 'in_progress' as const }];
    const middle = { lat: 10.4715, lng: -84.64, accuracy: 20 }; // ~167 m: ni llegó ni se fue
    assert.deepEqual(readGeofence({}, open, middle).state, {});
    const far = { lat: 10.475, lng: -84.64, accuracy: 20 };
    assert.equal(readGeofence(readGeofence({}, open, far).state, open, far).event?.type, 'departure');
});

test('el cron avisa visitas abiertas, saltadas y el resumen de las 5 p. m.', () => {
    const base = { date: '2026-12-10', name: 'Casa' };
    const visits: AlertVisit[] = [
        { ...base, id: '1', status: 'scheduled', orderIndex: 0, startedAt: null },
        { ...base, id: '2', status: 'in_progress', orderIndex: 1, startedAt: new Date('2026-12-10T15:00:00Z') },
    ];
    const kinds = (now: string) => forgottenVisitAlerts(visits, '2026-12-10', new Date(now)).map((alert) => alert.kind);
    assert.deepEqual(kinds('2026-12-10T16:00:00Z'), ['skipped_stop']);
    assert.deepEqual(kinds('2026-12-10T17:00:00Z'), ['skipped_stop', 'open_visit']);
    assert.ok(kinds('2026-12-10T23:00:00Z').includes('day_summary'));
    assert.deepEqual(forgottenVisitAlerts([{ ...visits[0], date: '2026-12-20' }], '2026-12-10',
        new Date('2026-12-10T23:30:00Z')), []);
});

test('las horas corregidas respetan el día, el orden y no van al futuro', () => {
    const at = (time: string) => timeOnDate('2026-12-10', time)!;
    const now = Date.parse('2026-12-10T22:00:00Z');
    assert.equal(at('09:10'), '2026-12-10T15:10:00.000Z');
    assert.equal(timeOnDate('2026-12-10', '25:00'), null);
    assert.equal(visitTimesIssue('2026-12-10', at('09:00'), at('10:00'), now), null);
    assert.match(visitTimesIssue('2026-12-10', at('10:00'), at('09:00'), now)!, /después/);
    assert.match(visitTimesIssue('2026-12-11', at('09:00'), null, now)!, /mismo día/);
    assert.match(visitTimesIssue('2026-12-10', at('20:00'), null, now)!, /futuro/);
});

test('«Todo hecho» deja la visita lista y una excepción exige motivo', () => {
    const done = markAllDone(emptyChecklist(), ['routine']);
    assert.equal(getCompletionIssue(done, null, false, ['routine']), null);
    assert.match(getCompletionIssue({ ...done, filter: false }, null, false, ['routine'])!, /pendientes/);
});

const call = (name: string): ToolCall => ({ id: '1', type: 'function', function: { name, arguments: '{}' } });

test('una propuesta corta el turno sin ejecutar nada más', async () => {
    let rounds = 0;
    const result = await runAgent({
        system: '', history: [], text: 'cerrá lo de Olga',
        chat: async () => { rounds += 1; return { tool_calls: [call('cerrar_visita')] }; },
        runTool: async () => ({ proposal: 'propuesta' }),
    });
    assert.deepEqual(result, { proposal: 'propuesta' });
    assert.equal(rounds, 1);
});

test('el agente no repite preguntas ni encadena más de dos', async () => {
    const ask = (content: string, previous: string[]) => runAgent({
        system: '', text: 'eh', history: previous.map((entry) => ({ role: 'assistant' as const, content: entry })),
        chat: async () => ({ content }), runTool: async () => ({ result: null }),
    });
    assert.deepEqual(await ask('¿Cuál casa?', ['¿Cuál casa?']), { message: STUCK_MESSAGE, expectsReply: false, stuck: true });
    assert.deepEqual(await ask('¿Qué día?', ['¿Cuál?', '¿Esa?']), { message: STUCK_MESSAGE, expectsReply: false, stuck: true });
    assert.deepEqual(await ask('¿Qué día?', ['¿Cuál?']), { message: '¿Qué día?', expectsReply: true, stuck: false });
});

test('solo acepta nombres dichos y un «todo» explícito', () => {
    assert.ok(wasSaid('casa de Olga', [], 'cerrá lo de Olga'));
    assert.ok(!wasSaid('Bill', [], 'cerrá lo de Olga'));
    assert.ok(wasSaid('Bill', [{ role: 'assistant', content: '¿Bill u Olga?' }], 'la primera'));
    assert.ok(saidEverythingDone(['todo listo']));
    assert.ok(!saidEverythingDone(['cerrá la visita de Olga']));
});
