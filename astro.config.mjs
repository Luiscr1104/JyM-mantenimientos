// @ts-check
import { defineConfig, envField } from 'astro/config';

import tailwindcss from '@tailwindcss/vite';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import vercel from '@astrojs/vercel';
import { absoluteUrl, findPage } from './src/lib/site-content.ts';

// https://astro.build/config
export default defineConfig({
    site: 'https://jymmantenimientos.com',
    output: 'server',
    adapter: vercel(),
    // Las miniaturas de Facebook caducan: se descargan y optimizan en el build.
    image: {
        remotePatterns: [{ protocol: 'https', hostname: '**.fbcdn.net' }],
    },
    security: {
        // Conservar CSRF y confiar solo en el host público que reenvía Vercel.
        checkOrigin: true,
        allowedDomains: [{ hostname: 'jymmantenimientos.com' }],
    },
    vite: {
        plugins: [tailwindcss()],
    },

    integrations: [
        react(),
        sitemap({
            filter: (page) => {
                const path = new URL(page).pathname;
                return !['/panel', '/auth', '/api'].some(
                    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
                );
            },
            // Las rutas ES/EN tienen slugs distintos: los pares salen del contenido.
            serialize(item) {
                const path = new URL(item.url).pathname;
                const found = findPage(path);
                const url = absoluteUrl(path);
                if (!found) return { ...item, url };
                const { es, en } = found.page;
                return {
                    ...item,
                    url,
                    links: [
                        { lang: 'es-CR', url: absoluteUrl(es.path) },
                        { lang: 'en', url: absoluteUrl(en.path) },
                        { lang: 'x-default', url: absoluteUrl(es.path) },
                    ],
                };
            },
        }),
    ],

    env: {
        schema: {
            // Cliente
            PUBLIC_SUPABASE_URL: envField.string({ context: 'client', access: 'public' }),
            PUBLIC_SUPABASE_PUBLISHABLE_KEY: envField.string({ context: 'client', access: 'public' }),

            // Servidor
            SUPABASE_SECRET_KEY: envField.string({ context: 'server', access: 'secret', optional: true }),
            DATABASE_URL: envField.string({ context: 'server', access: 'secret' }),
            DIRECT_URL: envField.string({ context: 'server', access: 'secret', optional: true }),
            APP_URL: envField.string({ context: 'server', access: 'public', default: 'http://localhost:4321' }),
            APP_TIMEZONE: envField.string({ context: 'server', access: 'public', default: 'America/Costa_Rica' }),

            // Fase 2 / 3 (opcionales por ahora)
            GOOGLE_MAPS_API_KEY: envField.string({ context: 'server', access: 'secret', optional: true }),
            ORS_API_KEY: envField.string({ context: 'server', access: 'secret', optional: true }),
            GOOGLE_ROUTES_ENABLED: envField.string({ context: 'server', access: 'secret', optional: true }),
            PUBLIC_VAPID_PUBLIC_KEY: envField.string({ context: 'client', access: 'public', optional: true }),
            VAPID_PRIVATE_KEY: envField.string({ context: 'server', access: 'secret', optional: true }),
            VAPID_SUBJECT: envField.string({ context: 'server', access: 'secret', optional: true }),
            EWELINK_APP_ID: envField.string({ context: 'server', access: 'secret', optional: true }),
            EWELINK_APP_SECRET: envField.string({ context: 'server', access: 'secret', optional: true }),
            GROQ_API_KEY: envField.string({ context: 'server', access: 'secret', optional: true }),
            GROQ_TRANSCRIBE_MODEL: envField.string({ context: 'server', access: 'secret', optional: true }),
        },
    },
});
