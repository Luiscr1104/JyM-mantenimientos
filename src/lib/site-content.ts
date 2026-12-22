/**
 * Contenido del sitio público (ES/EN). Módulo puro: lo usan las páginas,
 * el JSON-LD y el sitemap (astro.config.mjs), así que no importar con `@/`.
 * Solo afirmaciones verificables: nada de cifras ni reseñas inventadas.
 */

export type Lang = 'es' | 'en';
export type PageKind = 'home' | 'service' | 'report';

export const SITE_URL = 'https://jymmantenimientos.com';

export const BUSINESS = {
    name: 'JyM Mantenimientos',
    phone: '+506 7102-9497',
    phoneHref: 'tel:+50671029497',
    whatsapp: '50671029497',
    email: 'jymmantenimientoscr@gmail.com',
    locality: 'La Fortuna',
    region: 'Alajuela',
    country: 'CR',
    geo: { latitude: 10.4709, longitude: -84.6453 },
    opens: '07:00',
    closes: '17:00',
    /** Enlace del perfil de Google Maps; al tenerlo aparece la sección de reseñas. */
    mapsUrl: null as string | null,
    social: [
        'https://facebook.com/jymmantenimientos',
        'https://instagram.com/jymmantenimientos',
    ],
} as const;

export const ZONE_NAMES = ['La Fortuna', 'Arenal', 'El Tanque'] as const;

export type Faq = { q: string; a: string };
export type Section = { heading: string; body: string[]; list?: string[] };

export type PageText = {
    path: string;
    /** Nombre corto para menús y migas de pan. */
    nav: string;
    title: string;
    description: string;
    h1: string;
    lead: string;
    whatsapp: string;
    sections: Section[];
    faqs: Faq[];
};

export type Page = { key: string; kind: PageKind; es: PageText; en: PageText };

export const PAGES: Page[] = [
    {
        key: 'home',
        kind: 'home',
        es: {
            path: '/',
            nav: 'Inicio',
            title: 'Mantenimiento de Piscinas en La Fortuna, San Carlos | JyM',
            description:
                'Limpieza y mantenimiento de piscinas en La Fortuna y alrededores del Volcán Arenal. Cada visita queda registrada con tareas y productos. Cotice por WhatsApp.',
            h1: 'Mantenimiento de piscinas en La Fortuna de San Carlos',
            lead: 'Limpiamos y cuidamos su piscina, y cada visita queda por escrito: qué se hizo y qué productos se aplicaron.',
            whatsapp: 'Hola JyM, tengo una piscina en La Fortuna y quiero cotizar.',
            sections: [
                {
                    heading: 'Lo que le pasa a una piscina en La Fortuna',
                    body: [
                        'La lluvia frecuente diluye el cloro, cambia el pH y arrastra tierra y hojas al agua. Una piscina que se veía bien el lunes puede amanecer turbia el jueves.',
                        'La vegetación cerca del volcán es parte del encanto, y también llena las canastas rápido. Por eso revisamos canastas, filtro y bomba en cada visita.',
                    ],
                },
                {
                    heading: 'Pensado para hospedaje turístico',
                    body: [
                        'Buena parte de las piscinas de La Fortuna son de alquiler vacacional. Coordinamos las visitas alrededor de las entradas y salidas de sus huéspedes.',
                    ],
                },
            ],
            faqs: [
                {
                    q: '¿Cada cuánto hay que dar mantenimiento a una piscina en San Carlos?',
                    a: 'Para la mayoría de piscinas recomendamos al menos una visita por semana. Con las lluvias de la zona, o si la piscina se usa mucho (por ejemplo en alquiler vacacional), conviene dos.',
                },
                {
                    q: '¿Qué incluye una visita?',
                    a: 'Revisión de la piscina y los equipos, retiro de residuos, limpieza de canastas, la limpieza que corresponda, revisión del agua y verificación del filtro y la bomba.',
                },
                {
                    q: '¿Los químicos están incluidos?',
                    a: 'El plan Premium incluye los productos químicos. Para el plan Standard, en la cotización le indicamos cómo se manejan.',
                },
                {
                    q: '¿Cómo sé que sí llegaron a mi piscina?',
                    a: 'Registramos cada visita en nuestro propio sistema. Le podemos entregar un reporte con la fecha, las tareas realizadas y los productos usados.',
                },
                {
                    q: 'Mi piscina está verde, ¿la pueden recuperar?',
                    a: 'Sí. Primero revisamos el equipo y el estado del agua, y según eso se hace un tratamiento de choque, floculación y aspirado.',
                },
                {
                    q: '¿Atienden fuera del centro de La Fortuna?',
                    a: 'Sí, atendemos La Fortuna y sus alrededores, incluyendo Arenal y El Tanque. Envíenos la ubicación por WhatsApp y le confirmamos.',
                },
                {
                    q: '¿Pueden venir después de un aguacero fuerte?',
                    a: 'Escríbanos por WhatsApp. Coordinamos una visita adicional según la ruta del día.',
                },
            ],
        },
        en: {
            path: '/en',
            nav: 'Home',
            title: 'Pool Maintenance in La Fortuna, Costa Rica | JyM',
            description:
                'Pool cleaning and maintenance in La Fortuna and around Arenal Volcano. Every visit is logged with tasks and products. Get a quote on WhatsApp.',
            h1: 'Pool maintenance in La Fortuna, Costa Rica',
            lead: 'We clean and look after your pool, and every visit is written down: what was done and which products were added.',
            whatsapp: 'Hi JyM, I have a pool in La Fortuna and would like a quote.',
            sections: [
                {
                    heading: 'What happens to a pool in La Fortuna',
                    body: [
                        'Frequent rain dilutes chlorine, shifts pH and washes soil and leaves into the water. A pool that looked fine on Monday can be cloudy by Thursday.',
                        'The lush vegetation near the volcano is part of the charm, and it also fills the baskets fast. That is why we check baskets, filter and pump on every visit.',
                    ],
                },
                {
                    heading: 'Built around tourist stays',
                    body: [
                        'Many pools in La Fortuna belong to vacation rentals. We schedule visits around your guests’ check-ins and check-outs.',
                    ],
                },
            ],
            faqs: [
                {
                    q: 'How often does a pool need service in the Arenal area?',
                    a: 'Most pools need at least one visit a week. With the local rain, or if the pool gets heavy use (vacation rentals, for example), two visits work better.',
                },
                {
                    q: 'What does a visit include?',
                    a: 'Pool and equipment check, debris removal, basket cleaning, the cleaning the pool needs, a water check, and filter and pump verification.',
                },
                {
                    q: 'Are chemicals included?',
                    a: 'The Premium plan includes chemical products. For the Standard plan, your quote explains how they are handled.',
                },
                {
                    q: 'I do not live in Costa Rica. How do I know the visit happened?',
                    a: 'We log every visit in our own system and can send you a report with the date, the tasks completed and the products used.',
                },
                {
                    q: 'My pool is green. Can you recover it?',
                    a: 'Yes. We first check the equipment and the water, then apply shock treatment, flocculation and vacuuming as needed.',
                },
                {
                    q: 'Do you work outside downtown La Fortuna?',
                    a: 'Yes, we cover La Fortuna and its surroundings, including Arenal and El Tanque. Send us the location on WhatsApp and we will confirm.',
                },
                {
                    q: 'Do you speak English?',
                    a: 'You can write to us in English on WhatsApp.',
                },
            ],
        },
    },
    {
        key: 'airbnb',
        kind: 'service',
        es: {
            path: '/piscinas-airbnb-alquiler-vacacional',
            nav: 'Airbnb y alquiler',
            title: 'Mantenimiento de Piscinas para Airbnb en La Fortuna | JyM',
            description:
                'Piscinas listas para cada check-in en La Fortuna y San Carlos. Visitas coordinadas con sus reservas y reporte para anfitriones y property managers.',
            h1: 'Piscinas listas para cada huésped de su Airbnb',
            lead: 'Para anfitriones y administradores que no pueden estar en cada propiedad revisando el agua.',
            whatsapp: 'Hola JyM, administro propiedades de alquiler con piscina y quiero cotizar.',
            sections: [
                {
                    heading: 'Coordinado con sus reservas',
                    body: ['Comparta su calendario de entradas y salidas y acomodamos las visitas para que la piscina se vea bien cuando llega el huésped.'],
                },
                {
                    heading: 'Varias propiedades, un solo orden',
                    body: ['Cada propiedad tiene su propio registro, sus instrucciones de acceso y la forma de dejar los equipos.'],
                    list: [
                        'Tareas marcadas en cada visita',
                        'Productos aplicados con su cantidad',
                        'Reporte sin datos internos, listo para reenviar al dueño',
                    ],
                },
            ],
            faqs: [
                {
                    q: '¿Sirve si el dueño vive fuera del país?',
                    a: 'Sí. El reporte de visitas permite demostrarle al dueño qué se hizo en su propiedad.',
                },
                {
                    q: '¿Pueden avisar si ven un problema con la bomba o el filtro?',
                    a: 'Sí. Revisamos los equipos en cada visita y le avisamos lo que veamos.',
                },
            ],
        },
        en: {
            path: '/en/vacation-rental-pool-service',
            nav: 'Vacation rentals',
            title: 'Vacation Rental Pool Service in La Fortuna, Costa Rica | JyM',
            description:
                'Guest-ready pools in La Fortuna and San Carlos. Visits scheduled around your bookings, with reports for hosts, owners and property managers.',
            h1: 'Guest-ready pools for your vacation rental',
            lead: 'For hosts and property managers who cannot be at every property checking the water.',
            whatsapp: 'Hi JyM, I manage rental properties with pools and would like a quote.',
            sections: [
                {
                    heading: 'Scheduled around your bookings',
                    body: ['Share your check-in and check-out calendar and we arrange visits so the pool looks right when guests arrive.'],
                },
                {
                    heading: 'Several properties, one system',
                    body: ['Each property has its own history, access instructions and equipment settings to leave behind.'],
                    list: [
                        'Tasks checked off on every visit',
                        'Products added, with quantities',
                        'A clean report you can forward to the owner',
                    ],
                },
            ],
            faqs: [
                {
                    q: 'Does it work if the owner lives abroad?',
                    a: 'Yes. The visit report shows the owner what was done at their property.',
                },
                {
                    q: 'Will you tell me about pump or filter problems?',
                    a: 'Yes. We check the equipment on every visit and let you know what we see.',
                },
            ],
        },
    },
    {
        key: 'green',
        kind: 'service',
        es: {
            path: '/recuperar-piscina-verde',
            nav: 'Piscina verde',
            title: '¿Piscina Verde? Recuperación en La Fortuna y San Carlos | JyM',
            description:
                'Recuperamos piscinas verdes o turbias en La Fortuna y San Carlos: revisión del equipo, tratamiento de choque, floculación y aspirado.',
            h1: 'Recuperamos su piscina verde o turbia',
            lead: 'Mándenos una foto por WhatsApp y le decimos qué se necesita.',
            whatsapp: 'Hola JyM, mi piscina está verde. Les envío una foto.',
            sections: [
                {
                    heading: 'Por qué se pone verde',
                    body: ['Casi siempre son algas: falta de cloro, lluvia acumulada o una bomba y un filtro que no están trabajando lo suficiente.'],
                },
                {
                    heading: 'Qué hacemos',
                    body: ['El tiempo depende del estado del agua y del equipo; a veces hace falta más de una visita.'],
                    list: [
                        'Revisar bomba, filtro y estado del agua',
                        'Retirar hojas y sedimento',
                        'Aplicar tratamiento de choque',
                        'Flocular y aspirar el fondo',
                        'Lavar el filtro y volver a revisar el agua',
                    ],
                },
            ],
            faqs: [
                {
                    q: '¿Hay que vaciar la piscina?',
                    a: 'Normalmente no. Primero se intenta recuperar el agua.',
                },
                {
                    q: '¿Cuánto cuesta?',
                    a: 'Depende del tamaño y del estado. Con una foto y las medidas aproximadas le damos una primera idea.',
                },
            ],
        },
        en: {
            path: '/en/green-pool-cleanup',
            nav: 'Green pool',
            title: 'Green Pool Cleanup in La Fortuna & San Carlos | JyM',
            description:
                'We recover green or cloudy pools in La Fortuna and San Carlos: equipment check, shock treatment, flocculation and vacuuming.',
            h1: 'We bring green or cloudy pools back',
            lead: 'Send us a photo on WhatsApp and we will tell you what it needs.',
            whatsapp: 'Hi JyM, my pool is green. I am sending a photo.',
            sections: [
                {
                    heading: 'Why pools turn green',
                    body: ['It is almost always algae: low chlorine, rainwater, or a pump and filter that are not running enough.'],
                },
                {
                    heading: 'What we do',
                    body: ['Timing depends on the water and the equipment; sometimes it takes more than one visit.'],
                    list: [
                        'Check pump, filter and water condition',
                        'Remove leaves and sediment',
                        'Apply shock treatment',
                        'Flocculate and vacuum the floor',
                        'Backwash the filter and check the water again',
                    ],
                },
            ],
            faqs: [
                { q: 'Do you have to drain the pool?', a: 'Usually not. We try to recover the water first.' },
                {
                    q: 'How much does it cost?',
                    a: 'It depends on size and condition. With a photo and rough measurements we can give you a first idea.',
                },
            ],
        },
    },
    {
        key: 'report',
        kind: 'report',
        es: {
            path: '/reporte-de-cada-visita',
            nav: 'Reporte de visitas',
            title: 'Mantenimiento de Piscinas con Reporte de Cada Visita | JyM',
            description:
                'Usamos nuestro propio sistema para registrar cada visita a su piscina: tareas realizadas, productos aplicados y revisión al salir.',
            h1: 'Cada visita a su piscina queda registrada',
            lead: 'Creamos nuestro propio sistema de visitas para no depender de la memoria ni de un “ya pasamos”.',
            whatsapp: 'Hola JyM, me interesa el mantenimiento con reporte de visitas.',
            sections: [
                {
                    heading: 'Qué anotamos',
                    body: ['En la propiedad, desde el teléfono, incluso sin señal:'],
                    list: [
                        'Llegada y salida',
                        'Lista de tareas de la visita',
                        'Productos aplicados y su cantidad',
                        'Verificación de equipos, herramientas y accesos al salir',
                    ],
                },
                {
                    heading: 'Qué recibe usted',
                    body: ['Un reporte con la fecha, la propiedad, las tareas realizadas y los productos usados. Las notas internas y los datos de acceso nunca salen en él.'],
                },
            ],
            faqs: [
                { q: '¿El reporte tiene costo aparte?', a: 'Pídalo al cotizar y le explicamos cómo y cada cuánto se entrega.' },
            ],
        },
        en: {
            path: '/en/visit-reports',
            nav: 'Visit reports',
            title: 'Pool Service With a Report for Every Visit | JyM',
            description:
                'We built our own system to log every pool visit: tasks completed, products added and a check before leaving.',
            h1: 'Every visit to your pool is logged',
            lead: 'We built our own visit system so nobody has to rely on memory or a “we stopped by”.',
            whatsapp: 'Hi JyM, I am interested in pool service with visit reports.',
            sections: [
                {
                    heading: 'What we record',
                    body: ['At the property, from the phone, even without signal:'],
                    list: [
                        'Arrival and departure',
                        'The visit’s task list',
                        'Products added and quantities',
                        'Equipment, tools and access check before leaving',
                    ],
                },
                {
                    heading: 'What you get',
                    body: ['A report with the date, property, tasks completed and products used. Internal notes and access details never appear in it.'],
                },
            ],
            faqs: [
                { q: 'Does the report cost extra?', a: 'Ask when you request your quote and we will explain how and how often it is delivered.' },
            ],
        },
    },
];

export const UI = {
    es: {
        htmlLang: 'es-CR',
        ogLocale: 'es_CR',
        ogImage: '/og-image.jpg',
        switchLabel: 'English',
        skip: 'Saltar al contenido',
        menu: 'Menú',
        zones: 'Zonas',
        services: 'Servicios',
        blog: 'Blog',
        call: 'Llamar',
        whatsapp: 'WhatsApp',
        quote: 'Pedir cotización',
        hours: 'Lunes a sábado, 7:00 a. m. a 5:00 p. m.',
        zonesTitle: 'Trabajamos en La Fortuna de San Carlos y alrededores',
        zonesIntro: 'Atendemos La Fortuna y sus alrededores: Arenal, El Tanque y zonas cercanas. Escríbanos la ubicación de su piscina y le confirmamos la visita.',
        servicesTitle: 'Qué hacemos en su piscina',
        stepsTitle: 'Cómo empezamos',
        plansTitle: 'Planes',
        plansIntro: 'El precio final depende del tamaño y el estado de la piscina.',
        faqTitle: 'Preguntas frecuentes',
        moreTitle: 'Le puede interesar',
        reviewsTitle: 'Reseñas en Google',
        reviewsBody: 'Lea lo que opinan nuestros clientes o cuente su experiencia.',
        reviewsLink: 'Ver reseñas en Google Maps',
        contactTitle: 'Pida su cotización',
        contactBody: 'Díganos dónde está la piscina y qué necesita. También puede escribirnos directo por WhatsApp.',
        footerAbout: 'Mantenimiento de piscinas en La Fortuna y San Carlos, Costa Rica.',
        rights: 'Todos los derechos reservados.',
        trust: [
            { icon: 'clipboard', title: 'Reporte de cada visita', text: 'Tareas hechas y productos aplicados, por escrito.' },
            { icon: 'clock', title: 'Lunes a sábado', text: 'Visitas fijas, de 7:00 a. m. a 5:00 p. m.' },
            { icon: 'pin', title: 'La Fortuna y alrededores', text: 'Arenal, El Tanque y zonas cercanas.' },
        ],
        areasLabel: 'Zonas que atendemos',
        beforeAfterTitle: 'De agua verde a agua clara',
        beforeAfterIntro: 'Así se ve una recuperación: el antes y el después de cada trabajo.',
        before: 'Antes',
        after: 'Después',
        planCta: 'Cotizar este plan',
        planBadge: 'Más completo',
        planMessage: 'Hola JyM, me interesa el plan',
        contactNextTitle: 'Qué pasa después',
        contactNext: ['Revisamos su mensaje el mismo día hábil.', 'Le escribimos por WhatsApp o le llamamos.', 'Coordinamos una visita para ver la piscina y cotizar.'],
        moreCta: 'Ver más',
        nav: { services: 'Servicios', plans: 'Planes', steps: 'Cómo trabajamos', faq: 'Preguntas' },
        specialTitle: 'Servicios especiales',
        reportTitle: 'Cada visita queda por escrito',
        reportBody: 'Al terminar, usted puede ver qué se hizo en su piscina y qué productos se aplicaron. Ideal si no vive en la propiedad o administra varias.',
        reportLink: 'Ver cómo funciona el reporte',
        specialIntro: 'Más detalle para cada caso.',
        eyebrows: { hero: 'Mantenimiento de piscinas · San Carlos', zones: 'Cobertura', services: 'Servicios', results: 'Resultados', steps: 'Proceso', plans: 'Planes', faq: 'Dudas', contact: 'Contacto', report: 'Transparencia' },
    },
    en: {
        htmlLang: 'en',
        ogLocale: 'en_US',
        ogImage: '/og-image-en.jpg',
        switchLabel: 'Español',
        skip: 'Skip to content',
        menu: 'Menu',
        zones: 'Areas',
        services: 'Services',
        blog: 'Blog (ES)',
        call: 'Call',
        whatsapp: 'WhatsApp',
        quote: 'Request a quote',
        hours: 'Monday to Saturday, 7:00 am to 5:00 pm',
        zonesTitle: 'We work in La Fortuna de San Carlos and around',
        zonesIntro: 'We serve La Fortuna and its surroundings: Arenal, El Tanque and nearby areas. Send us your pool’s location and we will confirm a visit.',
        servicesTitle: 'What we do for your pool',
        stepsTitle: 'How we start',
        plansTitle: 'Plans',
        plansIntro: 'The final price depends on the size and condition of your pool.',
        faqTitle: 'Frequently asked questions',
        moreTitle: 'You may also like',
        reviewsTitle: 'Google reviews',
        reviewsBody: 'Read what clients say or share your experience.',
        reviewsLink: 'See reviews on Google Maps',
        contactTitle: 'Request your quote',
        contactBody: 'Tell us where the pool is and what you need. You can also message us on WhatsApp.',
        footerAbout: 'Pool maintenance in La Fortuna and San Carlos, Costa Rica.',
        rights: 'All rights reserved.',
        trust: [
            { icon: 'clipboard', title: 'A report for every visit', text: 'Tasks done and products added, in writing.' },
            { icon: 'clock', title: 'Monday to Saturday', text: 'Regular visits, 7:00 am to 5:00 pm.' },
            { icon: 'pin', title: 'La Fortuna and around', text: 'Arenal, El Tanque and nearby areas.' },
        ],
        areasLabel: 'Areas we serve',
        beforeAfterTitle: 'From green water to clear water',
        beforeAfterIntro: 'This is what a recovery looks like: before and after each job.',
        before: 'Before',
        after: 'After',
        planCta: 'Quote this plan',
        planBadge: 'Most complete',
        planMessage: 'Hi JyM, I am interested in the plan',
        contactNextTitle: 'What happens next',
        contactNext: ['We read your message the same business day.', 'We reach you on WhatsApp or by phone.', 'We set a visit to see the pool and quote.'],
        moreCta: 'See more',
        nav: { services: 'Services', plans: 'Plans', steps: 'How we work', faq: 'Questions' },
        specialTitle: 'Specialized services',
        reportTitle: 'Every visit is written down',
        reportBody: 'When we finish, you can see what was done in your pool and which products were added. Ideal if you do not live on the property or manage several.',
        reportLink: 'See how the report works',
        specialIntro: 'More detail for each case.',
        eyebrows: { hero: 'Pool maintenance · San Carlos', zones: 'Coverage', services: 'Services', results: 'Results', steps: 'Process', plans: 'Plans', faq: 'Questions', contact: 'Contact', report: 'Transparency' },
    },
} as const;

export const SERVICES = {
    es: [
        { name: 'Limpieza', text: 'Superficie, paredes, línea de agua y fondo, más canastas.' },
        { name: 'Balance del agua', text: 'Revisión de pH, cloro y alcalinidad, y aplicación de los productos necesarios.' },
        { name: 'Filtro y bomba', text: 'Verificación del equipo, lavado de filtro y cambio de arena cuando corresponde.' },
        { name: 'Recuperación', text: 'Agua verde o turbia: tratamiento de choque, floculación y aspirado.' },
        { name: 'Hidrolavado', text: 'Aceras y alrededores de la piscina a presión.' },
    ],
    en: [
        { name: 'Cleaning', text: 'Surface, walls, waterline and floor, plus baskets.' },
        { name: 'Water balance', text: 'pH, chlorine and alkalinity check, and the products the water needs.' },
        { name: 'Filter and pump', text: 'Equipment check, filter backwash and sand replacement when due.' },
        { name: 'Recovery', text: 'Green or cloudy water: shock treatment, flocculation and vacuuming.' },
        { name: 'Pressure washing', text: 'Walkways and pool surroundings.' },
    ],
} as const;

export const STEPS = {
    es: [
        { name: 'Nos escribe', text: 'Por WhatsApp o con el formulario: zona, tipo de propiedad y una foto si puede.' },
        { name: 'Vemos la piscina', text: 'Revisamos tamaño, estado del agua y equipo, y le pasamos la cotización.' },
        { name: 'Visitas fijas', text: 'Acordamos días y acceso. Cada visita queda registrada.' },
    ],
    en: [
        { name: 'You write to us', text: 'On WhatsApp or with the form: area, property type and a photo if you can.' },
        { name: 'We see the pool', text: 'We check size, water and equipment, and send you a quote.' },
        { name: 'Regular visits', text: 'We agree on days and access. Every visit is logged.' },
    ],
} as const;

export const PLANS = {
    es: [
        {
            name: 'Standard',
            price: 'A cotizar',
            frequency: '1 visita por semana',
            features: ['Limpieza de superficie', 'Aspirado de fondo', 'Limpieza de canastas', 'Revisión de equipos', 'Informe de visita'],
        },
        {
            name: 'Premium',
            price: '₡90 000 por mes',
            frequency: '2 visitas por semana',
            features: ['Todo lo del plan Standard', 'Productos químicos incluidos', 'Balance químico avanzado', 'Lavado de filtro', 'Cepillado de paredes', 'Atención prioritaria'],
        },
    ],
    en: [
        {
            name: 'Standard',
            price: 'Quoted per pool',
            frequency: '1 visit per week',
            features: ['Surface cleaning', 'Floor vacuuming', 'Basket cleaning', 'Equipment check', 'Visit report'],
        },
        {
            name: 'Premium',
            price: '₡90,000 per month',
            frequency: '2 visits per week',
            features: ['Everything in Standard', 'Chemical products included', 'Advanced water balancing', 'Filter backwash', 'Wall brushing', 'Priority attention'],
        },
    ],
} as const;

/** Ejemplo ilustrativo con el mismo formato del reporte al cliente del panel. */
export const SAMPLE_REPORT = {
    es: {
        label: 'Ejemplo de reporte de visita',
        property: 'Casa en La Fortuna',
        date: 'Martes, visita completada',
        tasksTitle: 'Tareas realizadas',
        tasks: ['Revisar piscina y equipos', 'Retirar residuos y limpiar canastas', 'Limpieza de la piscina', 'Revisar el agua', 'Verificar filtro y bomba'],
        productsTitle: 'Productos aplicados',
        products: [['Cloro granulado', '300 g'], ['Pastilla de cloro', '2 unidades']],
    },
    en: {
        label: 'Sample visit report',
        property: 'House in La Fortuna',
        date: 'Tuesday, visit completed',
        tasksTitle: 'Tasks completed',
        tasks: ['Check pool and equipment', 'Remove debris, clean baskets', 'Clean the pool', 'Check the water', 'Verify filter and pump'],
        productsTitle: 'Products added',
        products: [['Granular chlorine', '300 g'], ['Chlorine tablet', '2 units']],
    },
} as const;

export const FORM = {
    es: {
        name: 'Nombre',
        phone: 'Teléfono o WhatsApp',
        email: 'Correo (opcional)',
        zone: 'Zona',
        zoneOther: 'Otra zona cercana',
        propertyType: 'Tipo de propiedad',
        types: ['Casa', 'Airbnb o alquiler vacacional', 'Hotel o condominio'],
        message: '¿Qué necesita su piscina? (opcional)',
        placeholder: 'Por ejemplo: piscina pequeña, necesito una visita semanal.',
        submit: 'Recibir cotización',
        sending: 'Enviando…',
        ok: 'Recibimos su solicitud. Le escribiremos hoy o el próximo día hábil al teléfono que indicó.',
        error: 'No se pudo enviar. Revise los datos o escríbanos por WhatsApp.',
    },
    en: {
        name: 'Name',
        phone: 'Phone or WhatsApp',
        email: 'Email (optional)',
        zone: 'Area',
        zoneOther: 'Other nearby area',
        propertyType: 'Property type',
        types: ['House', 'Airbnb or vacation rental', 'Hotel or condo'],
        message: 'What does your pool need? (optional)',
        placeholder: 'For example: small pool, I need a weekly visit.',
        submit: 'Get my quote',
        sending: 'Sending…',
        ok: 'We got your request. We will contact you today or the next business day at the number you gave.',
        error: 'It could not be sent. Check your details or message us on WhatsApp.',
    },
} as const;

type Photo = { label: string; alt: string };
type PagePhotos = { hero: Photo; sections: Photo[] };

/**
 * Marcadores de imagen por página (ver PhotoSlot.astro). `label` dice qué foto va;
 * `alt` es el texto alternativo SEO que se usará con la foto real.
 */
export const PHOTOS: Record<Lang, Record<string, PagePhotos>> = {
    es: {
        home: {
            hero: { label: 'Piscina limpia de una villa en La Fortuna, con el volcán al fondo', alt: 'Piscina limpia y cristalina en una villa de La Fortuna, San Carlos' },
            sections: [
                { label: 'Técnico limpiando canastas bajo la lluvia', alt: 'Técnico de JyM limpiando las canastas de una piscina en La Fortuna' },
                { label: 'Piscina lista para huéspedes', alt: 'Piscina lista para huéspedes en un alojamiento turístico de La Fortuna' },
            ],
        },
        airbnb: {
            hero: { label: 'Piscina de Airbnb lista para el check-in', alt: 'Piscina de alquiler vacacional limpia para el check-in en La Fortuna' },
            sections: [
                { label: 'Calendario de reservas y visita coordinada', alt: 'Visita de mantenimiento de piscina coordinada con las reservas de un Airbnb' },
                { label: 'Varias propiedades en un solo plan', alt: 'Mantenimiento de piscinas de varias propiedades de alquiler en San Carlos' },
            ],
        },
        green: {
            hero: { label: 'Piscina verde antes del tratamiento', alt: 'Piscina con agua verde antes de la recuperación en San Carlos' },
            sections: [
                { label: 'Agua verde de cerca', alt: 'Agua de piscina verde por falta de cloro y filtrado' },
                { label: 'Tratamiento de choque y aspirado', alt: 'Técnico aspirando el fondo de una piscina durante su recuperación' },
            ],
        },
        report: {
            hero: { label: 'Cliente leyendo el reporte de visita en el teléfono', alt: 'Cliente revisando el reporte de visita de mantenimiento de su piscina' },
            sections: [
                { label: 'Lista de tareas de una visita', alt: 'Lista de tareas realizadas en una visita de mantenimiento de piscina' },
                { label: 'Productos aplicados registrados', alt: 'Registro de productos químicos aplicados en una piscina' },
            ],
        },
    },
    en: {
        home: {
            hero: { label: 'Clean villa pool in La Fortuna with the volcano behind', alt: 'Clean, clear villa pool in La Fortuna, San Carlos, Costa Rica' },
            sections: [
                { label: 'Technician cleaning baskets in the rain', alt: 'JyM technician cleaning pool baskets in La Fortuna' },
                { label: 'Pool ready for guests', alt: 'Pool ready for guests at a tourist lodging in La Fortuna' },
            ],
        },
        airbnb: {
            hero: { label: 'Airbnb pool ready for check-in', alt: 'Clean vacation rental pool ready for check-in in La Fortuna' },
            sections: [
                { label: 'Booking calendar and scheduled visit', alt: 'Pool maintenance visit scheduled around Airbnb bookings' },
                { label: 'Several properties on one plan', alt: 'Pool maintenance for several rental properties in San Carlos' },
            ],
        },
        green: {
            hero: { label: 'Green pool before treatment', alt: 'Green pool water before recovery in San Carlos' },
            sections: [
                { label: 'Close-up of green water', alt: 'Green pool water caused by low chlorine and poor filtering' },
                { label: 'Shock treatment and vacuuming', alt: 'Technician vacuuming the floor of a pool during recovery' },
            ],
        },
        report: {
            hero: { label: 'Client reading the visit report on a phone', alt: 'Client checking the maintenance report for their pool' },
            sections: [
                { label: 'Task list from a visit', alt: 'List of tasks completed during a pool maintenance visit' },
                { label: 'Logged products', alt: 'Log of chemical products added to a pool' },
            ],
        },
    },
};

/** Fotos del hero (src/assets/hero-*.webp). Alt neutro: no afirma una ubicación. */
export const HERO_ALT: Record<Lang, { volcan: string; tecnico: string }> = {
    es: {
        volcan: 'Técnico limpiando el fondo de una piscina en un jardín con vista a la montaña',
        tecnico: 'Técnico recogiendo hojas de una piscina limpia con una red',
    },
    en: {
        volcan: 'Technician vacuuming a pool in a garden with a mountain view',
        tecnico: 'Technician skimming leaves from a clean pool with a net',
    },
};

export const MAP_PHOTO: Record<Lang, Photo> = {
    es: { label: 'Mapa de La Fortuna y alrededores', alt: 'Mapa de la zona de servicio: La Fortuna, Arenal y El Tanque, San Carlos' },
    en: { label: 'Map of La Fortuna and surroundings', alt: 'Service area map: La Fortuna, Arenal and El Tanque, San Carlos' },
};

export const BEFORE_AFTER: Record<Lang, Array<{ title: string; before: Photo; after: Photo }>> = {
    es: [
        {
            title: 'Piscina verde',
            before: { label: 'Piscina verde antes del tratamiento', alt: 'Piscina verde antes de la recuperación en La Fortuna, San Carlos' },
            after: { label: 'La misma piscina con agua clara', alt: 'La misma piscina con agua clara tras el tratamiento en La Fortuna' },
        },
        {
            title: 'Fondo y paredes',
            before: { label: 'Fondo con sedimento y hojas', alt: 'Fondo de piscina con sedimento y hojas antes de la limpieza' },
            after: { label: 'Fondo limpio y aspirado', alt: 'Fondo de piscina limpio y aspirado en La Fortuna' },
        },
        {
            title: 'Canastas y filtro',
            before: { label: 'Canasta llena de residuos', alt: 'Canasta de piscina llena de hojas y residuos' },
            after: { label: 'Canasta y filtro limpios', alt: 'Canasta y filtro de piscina limpios tras la visita' },
        },
    ],
    en: [
        {
            title: 'Green pool',
            before: { label: 'Green pool before treatment', alt: 'Green pool before recovery in La Fortuna, San Carlos' },
            after: { label: 'Same pool with clear water', alt: 'Same pool with clear water after treatment in La Fortuna' },
        },
        {
            title: 'Floor and walls',
            before: { label: 'Floor with sediment and leaves', alt: 'Pool floor with sediment and leaves before cleaning' },
            after: { label: 'Clean, vacuumed floor', alt: 'Clean, vacuumed pool floor in La Fortuna' },
        },
        {
            title: 'Baskets and filter',
            before: { label: 'Basket full of debris', alt: 'Pool basket full of leaves and debris' },
            after: { label: 'Clean basket and filter', alt: 'Clean pool basket and filter after the visit' },
        },
    ],
};

export function whatsappUrl(message: string): string {
    return `https://wa.me/${BUSINESS.whatsapp}?text=${encodeURIComponent(message)}`;
}

/** Sin barra final (salvo la raíz): la misma forma en canonical, hreflang y sitemap. */
export function cleanPath(path: string): string {
    return path.length > 1 ? path.replace(/\/+$/, '') : '/';
}

export function absoluteUrl(path: string): string {
    return `${SITE_URL}${cleanPath(path)}`;
}

export function findPage(path: string): { page: Page; lang: Lang } | null {
    const target = cleanPath(path);
    for (const page of PAGES) {
        if (page.es.path === target) return { page, lang: 'es' };
        if (page.en.path === target) return { page, lang: 'en' };
    }
    return null;
}

export function pageByKey(key: string): Page {
    const page = PAGES.find((item) => item.key === key);
    if (!page) throw new Error(`Página desconocida: ${key}`);
    return page;
}
