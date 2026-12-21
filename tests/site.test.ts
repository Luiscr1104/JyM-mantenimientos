import assert from 'node:assert/strict';
import test from 'node:test';
import { leadMessage } from '../src/lib/lead-message';
import { pageSchema, serializeJsonLd } from '../src/lib/schema-org';
import { leadInputSchema } from '../src/lib/validation';
import { BUSINESS, PAGES, absoluteUrl, findPage, type Lang } from '../src/lib/site-content';

const entries = PAGES.flatMap((page) => (['es', 'en'] as Lang[]).map((lang) => ({ page, lang, text: page[lang] })));

test('cada página tiene rutas, títulos y descripciones únicos', () => {
    for (const field of ['path', 'title', 'description', 'h1'] as const) {
        const values = entries.map(({ text }) => text[field]);
        assert.equal(new Set(values).size, values.length, field);
    }
});

test('títulos y descripciones caben en el resultado de Google', () => {
    for (const { text } of entries) {
        assert.ok(text.title.length <= 65, `${text.path}: título de ${text.title.length}`);
        assert.ok(text.description.length <= 165, `${text.path}: descripción de ${text.description.length}`);
    }
});

test('las rutas en inglés cuelgan de /en', () => {
    for (const { lang, text } of entries) {
        assert.equal(text.path === '/en' || text.path.startsWith('/en/'), lang === 'en', text.path);
    }
});

test('findPage y absoluteUrl toleran la barra final', () => {
    assert.equal(findPage('/en/')?.page.key, 'home');
    assert.equal(findPage('/blog'), null);
    assert.equal(absoluteUrl('/en/'), 'https://jymmantenimientos.com/en');
    assert.equal(absoluteUrl('/'), 'https://jymmantenimientos.com/');
});

test('el JSON-LD lleva el mismo teléfono en todas las páginas y no puede cerrar el script', () => {
    for (const { page, lang } of entries) {
        const [business] = pageSchema(page, lang)['@graph'] as Array<{ telephone?: string }>;
        assert.equal(business.telephone, BUSINESS.phone);
    }
    assert.ok(!serializeJsonLd({ name: '</script>' }).includes('</script>'));
});

test('zona y tipo de propiedad quedan en el mensaje del lead', () => {
    const base = { message: 'Necesito limpieza', zone: '', propertyType: '', lang: 'es' as const };
    assert.equal(leadMessage(base), 'Necesito limpieza');
    assert.equal(
        leadMessage({ ...base, zone: 'Muelle', propertyType: 'Casa', lang: 'en' }),
        'Zona: Muelle\nPropiedad: Casa\nIdioma: inglés\n\nNecesito limpieza',
    );
});

test('el formulario público acepta un lead sin correo', () => {
    const parsed = leadInputSchema.safeParse({
        name: 'Ana', phone: '88887777', email: '', message: 'Piscina pequeña, visita semanal',
        zone: 'Muelle', propertyType: 'Casa', lang: 'es', website: '',
    });
    assert.ok(parsed.success);
});

test('el mensaje del lead es opcional y siempre queda algo legible en el panel', () => {
    const parsed = leadInputSchema.safeParse({ name: 'Ana', phone: '88887777', zone: 'Muelle', propertyType: 'Casa', lang: 'es', website: '' });
    assert.ok(parsed.success);
    assert.equal(leadMessage(parsed.data), 'Zona: Muelle\nPropiedad: Casa');
    assert.equal(leadMessage({ message: '', zone: '', propertyType: '' }), 'Solicitud de cotización desde el sitio web.');
});
