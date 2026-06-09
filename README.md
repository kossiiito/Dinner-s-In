# Cooking Assistant — Monorepo App (Expo + Supabase)

Cross-platform cooking assistant scaffold: **Expo SDK 54**, TypeScript, **React Navigation** (stack + tabs), **Zustand** (local/persisted), **TanStack React Query** (server hooks pattern), **Supabase** client stub, premium **dark/light** theme.

## Prerequisites

- Node 20+ (LTS recommended)
- `npm` (ships with Node)
- For iOS simulators: macOS + Xcode (or Expo Go on device)
- For Android: Android Studio / device with USB debugging

## Quick start

```bash
cd c:\appdev
cp .env.example .env   # fill EXPO_PUBLIC_SUPABASE_* when ready
npm install
npm run start
```

Press `a` / `i` for Android / iOS after Metro boots.

## Scripts

| Command | Purpose |
|---------|---------|
| `npm run start` | Expo dev server |
| `npm run android` | Start on Android |
| `npm run ios` | Start on iOS (macOS) |
| `npm run web` | Web experiment (not primary target) |
| `npm run typecheck` | `tsc --noEmit` |

## Environment variables

See `.env.example`. **Never** commit real keys. Mobile ships only `EXPO_PUBLIC_*` values.

## Supabase (optional local)

1. Install [Supabase CLI](https://supabase.com/docs/guides/cli).  
2. From repo root: `supabase link` (remote) **or** `supabase start` (Docker local).  
3. Apply SQL: `supabase db push` / `supabase migration up` (per CLI version).  
4. Edge Functions deploy: `supabase functions deploy ai-meal-proxy` (after wiring secrets).

Initial schema: `supabase/migrations/20250514000000_initial_schema.sql`.

## Product / engineering spec

Single source of truth for investors + eng: `docs/PRODUCT_AND_ENGINEERING.md` (25 sections: architecture, AI, pricing, ads, compliance, roadmap).

## Billing & ads notes

- Billing interfaces: `src/services/billing/` (RevenueCat-shaped stub).  
- AdMob (`expo-ads-admob`) requires a **dev client / EAS build** for full native ads — see product doc §14 before adding the dependency to keep Expo Go compatibility predictable.

## Folder layout

```
src/
  app/                 # App shell, navigation, providers
  features/            # auth, pantry, suggestions, planner, shopping, favorites, settings, onboarding, home
  shared/              # ui, api, analytics, storage, theme
  services/            # billing, future integrations
supabase/
  migrations/          # Postgres schema + RLS
  functions/ai-meal-proxy/  # Edge stub for OpenAI proxy + metering
```

## Compliance reminders

Linked copy + checklist live in **Settings** screen and the product doc (COPPA, nutrition disclaimer, Sign in with Apple parity, restore purchases).

## Troubleshooting

- If Metro cannot resolve `@/*` imports, ensure `tsconfig.json` paths match this repo and restart Metro with cache clear: `npx expo start -c`.
- Run `npm run typecheck` before shipping a release candidate.
