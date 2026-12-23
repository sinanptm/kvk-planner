# KvK Appointment Planner

KvK appointment sign-ups and schedule for our Kingshot alliance. Next.js (App Router) + Tailwind + shadcn/ui, with Convex for the database and server functions.

## Pages

| Page | Path |
| --- | --- |
| Sign-up (home) | `/` |
| Public schedule | `/schedule` |
| Admin | `/admin` |

## Development

```bash
pnpm install
pnpm convex dev   # keeps Convex functions in sync, writes .env.local
pnpm dev          # http://localhost:3000
```

Set the admin password on the Convex deployment (dashboard → Settings → Environment Variables, or):

```bash
pnpm convex env set ADMIN_PASSWORD 'your-password'
```

## Layout

- `src/app/` — routes (`/`, `/schedule`, `/admin`)
- `src/components/kvk/` — planner UI; `src/components/site-nav.tsx` links every page
- `convex/kvk/` — Convex functions; `convex/schema.ts` holds all tables
- `convex/lib/kvk.ts` — ranking and auto-assign logic (shared with the browser)

## Deploying

A push to `main` makes Vercel build the website only. If anything in `convex/` changed, deploy it from your computer first:

```bash
pnpm convex deploy    # updates the production Convex functions
git push origin main  # updates the website
```

Vercel uses the normal build command and needs one environment variable, `NEXT_PUBLIC_CONVEX_URL`, set to the production Convex URL. Local work uses the dev deployment in `.env.local`.
