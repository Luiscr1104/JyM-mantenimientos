# JyM Mantenimientos — guía para Claude

Sitio público + panel interno (PWA) de una empresa de mantenimiento de piscinas
en La Fortuna / San Carlos, Costa Rica. Usuarios del panel: Luis y José (ambos
rol `owner`). Todo el producto (UI, mensajes de error, comentarios) va en
**español de Costa Rica**. Zona horaria: `America/Costa_Rica`.

El README tiene el detalle funcional (voz, offline, eWeLink, cron, Fase 3).
Leer solo la sección necesaria, no el archivo completo.

## Stack
Astro 5 SSR (`output: 'server'`) + adaptador Vercel · React 19 islas · Tailwind 4
· componentes estilo shadcn en `src/components/ui` · Supabase (Auth + Postgres)
· Drizzle ORM · Zod 4 · Leaflet · web-push · Groq Whisper + Piper (TTS en el
teléfono). Node 24, **pnpm** (no npm/yarn). Alias `@/*` → `src/*`.

## Comandos
- `pnpm dev` — copia binarios Piper a `public/piper/` y arranca en :4321.
- `pnpm check` — tipos Astro/TS. Ejecutar tras cambios.
- Tests: `pnpm exec tsx --test tests/<archivo>.test.ts` (node:test +
  assert/strict). Todos: `pnpm exec tsx --test tests/*.test.ts`.
- `pnpm build` — build de producción.
- `pnpm db:generate` / `pnpm db:migrate` — migraciones Drizzle en `drizzle/`.

## Arquitectura
- `src/pages/` — páginas públicas (`index`, `blog`), panel (`panel/*`), auth.
- `src/pages/api/panel/**` — endpoints del panel. Patrón habitual:
  `readJsonOrForm` → esquema Zod de `@/lib/validation` (`firstError`) → función
  de `@/server/*` → `json()` de `@/lib/http`; `console.error('[area.accion]',
  error)` y mensaje genérico en español. Los de formularios también responden
  con redirect 303.
- `src/server/` — consultas/mutaciones Drizzle y servicios (solo servidor).
- `src/lib/` — lógica reutilizable (fechas, rutas, reportes, voz, offline).
  Preferir poner lógica pura nueva aquí para poder testearla.
- `src/db/schema.ts` — tablas. `src/db/index.ts` usa
  `DIRECT_URL || DATABASE_URL`, `max: 1`.
- `src/middleware.ts` — protege `/panel` y `/api/panel`; requiere usuario
  Supabase **y** fila en `profiles`. `locals.user`, `locals.profile.role`.
- Env tipadas en `astro.config.mjs` (`envField`); importar desde
  `astro:env/server` / `astro:env/client`. Variable nueva → agregarla al schema,
  a `.env.example` y a la tabla del README.
- `public/sw.js` — service worker de la PWA (modo offline).
- Offline «primero el teléfono»: `/panel` (`components/panel/field/`) no consulta
  la base en el servidor; lee IndexedDB (visitas, `lib/automatic-visits.ts`),
  `lib/field-day.ts` y la cola `lib/outbox.ts`. El panel de oficina está en
  `/panel/resumen`. Al cambiar las cachés del SW, subir `CACHE` y `PAGES` juntas.
- ⚠️ `pnpm add`/`install` re-resuelve las dependencias con `latest` (p. ej. sube
  `@astrojs/react` de versión mayor): revisar `git diff pnpm-lock.yaml`.
- `astro.config.mjs` tiene `checkOrigin` + `allowedDomains`: cuidado al tocar
  formularios POST / CSRF.

## Base de datos — reglas
- RLS activo **sin políticas**: todo acceso a datos va por Drizzle en el servidor.
- Cambios de esquema: editar `schema.ts` → `pnpm db:generate` → revisar el SQL.
  La migración se aplica **antes** de desplegar el código que la usa.
- ⚠️ `.env.local` apunta a la **base de producción**. No ejecutar
  `db:migrate`, `seed:*`, `cron:*` ni escrituras sin confirmación explícita.

## Entorno y despliegue
- Vercel: equipo `luiscr1104s-projects`, proyecto `jym-mantenimientos`.
  Producción: jym-mantenimientos.vercel.app / jymmantenimientos.com.
  **Push a `main` despliega a producción.**
- `vercel env pull` no trae las variables tipo *Secret* (GROQ, EWELINK_*,
  VAPID_PRIVATE_KEY, CRON_SECRET): no son legibles. `CRON_SECRET` está también
  en Supabase Vault (`jym_reminders_cron_secret`).
- Cron de avisos: Supabase `pg_cron`, job `jym-reminders` (cada minuto) →
  `GET /api/cron/reminders` con Bearer `CRON_SECRET`. No cambiar
  `VAPID_PRIVATE_KEY` en producción (rompe suscripciones existentes).
- Nunca imprimir valores de secretos ni commitear `.env*`.

## Convenciones
- Indentación 4 espacios, comillas simples, TS estricto.
- Commits: título corto en inglés, imperativo (p. ej. "Fix eWeLink form origin
  checks behind Vercel").
- Fechas: usar helpers de `@/lib/dates` / `@/lib/format` (zona Costa Rica),
  no `new Date()` crudo para días calendario.
