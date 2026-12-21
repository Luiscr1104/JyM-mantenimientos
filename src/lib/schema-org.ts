import { BUSINESS, SITE_URL, ZONE_NAMES, absoluteUrl, pageByKey, type Lang, type Page } from './site-content';

const BUSINESS_ID = `${SITE_URL}/#negocio`;

export function businessSchema() {
    return {
        '@type': ['LocalBusiness', 'HomeAndConstructionBusiness'],
        '@id': BUSINESS_ID,
        name: BUSINESS.name,
        url: SITE_URL,
        image: `${SITE_URL}/og-image.jpg`,
        logo: `${SITE_URL}/brand-icon-512.png`,
        telephone: BUSINESS.phone,
        email: BUSINESS.email,
        address: {
            '@type': 'PostalAddress',
            addressLocality: BUSINESS.locality,
            addressRegion: BUSINESS.region,
            addressCountry: BUSINESS.country,
        },
        geo: { '@type': 'GeoCoordinates', ...BUSINESS.geo },
        areaServed: ZONE_NAMES.map((name) => ({ '@type': 'Place', name: `${name}, San Carlos, Costa Rica` })),
        openingHoursSpecification: {
            '@type': 'OpeningHoursSpecification',
            dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
            opens: BUSINESS.opens,
            closes: BUSINESS.closes,
        },
        knowsAbout: ['Mantenimiento de piscinas', 'Limpieza de piscinas', 'Pool maintenance'],
        sameAs: [...BUSINESS.social, ...(BUSINESS.mapsUrl ? [BUSINESS.mapsUrl] : [])],
        ...(BUSINESS.mapsUrl ? { hasMap: BUSINESS.mapsUrl } : {}),
    };
}

export function pageSchema(page: Page, lang: Lang) {
    const text = page[lang];
    const url = absoluteUrl(text.path);
    const graph: object[] = [businessSchema()];

    if (page.kind !== 'home') {
        const home = pageByKey('home')[lang];
        graph.push({
            '@type': 'BreadcrumbList',
            itemListElement: [home, text].map((item, index) => ({
                '@type': 'ListItem',
                position: index + 1,
                name: item.nav,
                item: absoluteUrl(item.path),
            })),
        });
        graph.push({
            '@type': 'Service',
            name: text.h1,
            description: text.description,
            url,
            provider: { '@id': BUSINESS_ID },
            areaServed: ZONE_NAMES.map((name) => ({ '@type': 'Place', name })),
        });
    }

    if (text.faqs.length > 0) {
        graph.push({
            '@type': 'FAQPage',
            mainEntity: text.faqs.map((faq) => ({
                '@type': 'Question',
                name: faq.q,
                acceptedAnswer: { '@type': 'Answer', text: faq.a },
            })),
        });
    }

    return { '@context': 'https://schema.org', '@graph': graph };
}

/** Seguro para incrustar dentro de <script>: no puede cerrar la etiqueta. */
export function serializeJsonLd(schema: object): string {
    return JSON.stringify(schema).replace(/</g, '\\u003c');
}
