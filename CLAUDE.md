# CLAUDE.md

## Project overview

This repo has two surfaces. Keep their rules apart.

| Surface | Paths |
|---|---|
| Mobile app: Dinner's In / MealBuddy (Expo + Supabase) | `src/`, `supabase/`, `assets/`, `app.json`, `eas.json`, `scripts/gen_ingredient_seed.ts`, `scripts/ingest_seed_recipes.ts`, `scripts/sql/` |
| Promo video pipeline (Remotion, Blender, Python compositors) | `ad-studio/`, `advertising/`, `ad-media/`, `scripts/make_social_ad.py`, `scripts/make_6pm_pulse.py` |

`web-home/` and `web-home-preview/` are separate Vite landing pages. `graphify-out/GRAPH_REPORT.md` is a generated code map.

## Session discipline

- At session start, read `ACTIVE_TASK.md`. Work on one feature or bug per session.
- Keep the `ACTIVE_TASK.md` checklist in sync as you work, without being asked: tick `[x]` a sub-task the moment it is finished and verified, and add newly planned sub-tasks as `[ ]` as soon as the plan is agreed. Edit only the checklist lines in that moment; leave Decisions and Next Step for wrap-up.
- When asked to wrap up or hand off, update `ACTIVE_TASK.md` with completed sub-tasks, decisions and gotchas, and the immediate next step.
- Keep `ACTIVE_TASK.md` under 50 lines. Do not put code blocks or historical logs in it.

## Core app rules (`src/`, `supabase/`)

- The stack is Expo SDK 58, React Native 0.88.1, React 19.3, and strict TypeScript.
- Navigation is React Navigation 7 in `src/app/navigation`. Never introduce Expo Router or a second navigation system.
- Keep features in `src/features`, shared code in `src/shared`, and providers and navigation in `src/app`.
- Read the relevant screen, hook, types, state, API, and navigation definitions before editing.
- Keep screens to composition and interaction. Put reusable UI in `src/shared/ui` or the owning feature. Put business logic in hooks or services.
- Make the smallest complete change. Do not refactor unrelated code, add speculative abstractions, or rewrite whole files for local edits.
- Preserve existing behavior unless the request changes it. Verify assumptions from the repo and state any uncertainty.
- Do not replace Supabase Auth, React Navigation, Zustand, React Query, or the theme system.
- Use explicit types. Avoid `any`, ignored errors, invented APIs, unsafe casts, and silent failures.
- Provide loading, empty, error, and offline states where the workflow needs them. Destructive user actions need clear confirmation.

## Dependencies and verification

- Do not add or upgrade a dependency without approval. Before proposing one, explain its purpose, check Expo compatibility, and check whether existing code is enough.
- Verify third-party APIs against the installed version or official docs. Never invent imports, signatures, or parameters.
- Comments explain non-obvious reasons and constraints, not what the code says or the task history.
- After app code changes, run the `mealbuddy-verify` skill. Fix failures your change caused. Do not silently rewrite unrelated failures.
- After a significant change, run `ponytail-review` on it without being asked, after `mealbuddy-verify`. Significant means a new feature or phase, a new migration or RPC, an Edge Function change, or anything touching auth, privacy, quota, allergens, or data writes. Skip it for small edits.
- Use the `ponytail` skill's smallest-change approach by default. Never cut validation, privacy, security, or allergen checks for brevity.
- Run `ponytail-audit` only when the user asks for it.
- Match verification to risk, and check the edge cases that matter: empty input, boundaries, failures, repeated or concurrent actions.
- Report exactly what was and was not verified. Type-checking is not functional testing. Never claim a check passed without evidence.
- Keep the working tree scoped to the request. Never overwrite unrelated uncommitted work.

## Test-driven development

- For new functionality and bug fixes in `src/` and `supabase/`, write the failing test first, run it, and show that it fails for the right reason. Then implement until it passes, then refactor with the test green.
- Use the runner that fits: Deno tests for Edge Function and `_shared` modules, pgTAP (`supabase test db <file>`) for migrations and RPCs, Jest for hooks, services and screen logic.
- A bug fix starts with a test that reproduces the bug.
- Skip test-first only for pure styling or layout, copy changes, config, and glue that has no logic. Say so in one line when you skip.
- If a runner cannot execute in this environment (for example default `npm test` under the Deno layout), use a temporary focused config, say that the red step was run that way, and delete the config afterward. Never claim a red or green result that was not run.
- Cover the edge cases that matter in the test list before coding: empty input, boundaries, failures, repeated or concurrent actions.

## Never without explicit request

- Creating git commits or pushing.
- External deployments: `supabase db push`, function deploys, EAS builds, or secret changes. Use the `supabase-release` skill when one is requested.
- Full video renders. See `.claude/rules/promo-video.md`.

## Routing index

Rules in `.claude/rules/` load only when Claude works on files that match their `paths:`.

| File | Applies to | Covers |
|---|---|---|
| `rules/react-native-ui.md` | `src/**/*.{ts,tsx}` | RN components, navigation, theme, accessibility |
| `rules/ui-ux-standards.md` | `src/**/*.tsx` | Copy, 4px scale, `AppText`, `PrimaryButton`, `Skeleton`, NativeWind not wired |
| `rules/state-and-data.md` | `src/**/*.{ts,tsx}` | Zustand vs React Query ownership, persistence, account isolation |
| `rules/supabase-security.md` | `supabase/**`, `src/shared/api/**`, auth/family/nutrition/preferences features | Secrets, RLS, migrations, Edge Functions |
| `rules/promo-video.md` | `ad-studio/**`, `advertising/**`, `ad-media/**`, `scripts/make_*.py` | Still-frame verification, motion standards, grocery data consistency |

| Skill | Use when |
|---|---|
| `mealbuddy-verify` | After app code changes and before delivery |
| `android-native-rebuild` | Native module or config changes, Fabric crashes, rebuilding Android |
| `supabase-release` | Linking, migrations, function deploys, schema-cache errors (only on request) |
