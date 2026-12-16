# Dinner's In

A mobile cooking assistant that answers "what's for dinner?" with the food you already have. Scan a grocery receipt, keep track of your pantry, and get recipes that fit your diet, your time and the people at your table.

**Status:** version 1.0 is being tested on TestFlight before its App Store release. A TestFlight invite is available on request.

## What it does

- Reads a photo or PDF of a grocery receipt and fills the pantry after you confirm the items.
- Generates recipes from the pantry by meal type, time, difficulty and cuisine.
- Checks recipes against the user's allergies, diet and dislikes.
- Walks through a recipe step by step with timers, then removes the used ingredients from the pantry.
- Household profiles and shared dinners, shopping list, favorites, optional nutrition log.
- Free tier with ads and quotas, Premium subscription through the App Store and Google Play.

## Stack

| Layer | Choice |
|---|---|
| App | Expo SDK 58, React Native 0.88, React 19, strict TypeScript |
| Navigation and state | React Navigation 7, Zustand for local state, TanStack Query for server data |
| Backend | Supabase: Postgres with row level security, Auth, Storage, Edge Functions (Deno) |
| AI | OpenAI, called only from Edge Functions |
| Services | RevenueCat (billing), AdMob with consent handling, Sentry |

## Engineering notes

- **No secrets in the app.** AI keys and webhook secrets live in Edge Functions.
- **Quotas are enforced on the server.** Usage is reserved in the database before a paid AI call, so parallel requests cannot go over the limit.
- **Row level security** is enabled on the tables created by the migrations.
- **AI output is not trusted.** Recipes are normalized and checked for allergens before they reach the user. This is a help to the user, not a safety guarantee.
- **Prompts are measured.** `scripts/eval_recipe_adherence.ts` checks real model output against the requested meal type, diet and time.
- **Privacy.** Receipt images are not stored, usage statistics are opt-in, and accounts can be deleted from inside the app.

## Tests

About 550 Jest tests for the app, 300 Deno tests for the Edge Functions and 15 pgTAP suites for the database.

```bash
npm run typecheck
npm test
```

## How it was built

Built by one developer working with AI coding agents. The agents follow written project rules (`CLAUDE.md` and `.claude/rules/`): small changes, a failing test before new logic, verification before delivery, and a review after risky changes. The commit history shows how the product grew.

## Layout

```
src/app/         app shell, navigation, providers
src/features/    one folder per feature (pantry, receipt, suggestions, cookMode, family, ...)
src/shared/      UI kit, API clients, theme, storage
supabase/
  migrations/    Postgres schema, RLS, database functions
  functions/     Edge Functions: recipes, receipts, billing webhook, account deletion
  tests/         pgTAP
```

## Running it

You need your own Supabase project.

```bash
cp .env.example .env    # fill in the EXPO_PUBLIC_SUPABASE_* values
npm install
npm run start
```

Ads, purchases and some other native modules need a development build rather than Expo Go.

## Rights

Source is published for review. All rights reserved.
