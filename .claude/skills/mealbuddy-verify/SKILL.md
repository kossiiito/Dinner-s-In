---
name: mealbuddy-verify
description: Verifies MealBuddy changes with risk-based TypeScript, diff, Expo configuration, export, and focused scenario checks. Use after implementing app code (src/, supabase/, app.json, native config), before delivery, or when the user asks to validate the app. Not for the promo video pipeline (ad-studio/, advertising/, ad-media/).
---

# Verify MealBuddy Changes

## Workflow

1. Inspect the changed files and identify the affected behavior and risk level.
2. Run `npm run typecheck`.
3. Run `git diff --check`.
4. Perform focused static or scenario checks for the changed behavior:
   - empty and error states;
   - repeated actions and race conditions;
   - account isolation for auth-owned data;
   - safe areas, keyboard behavior, and both themes for UI changes.
5. If `app.json`, Expo config, native modules, assets, or build settings changed, run:
   - `npx expo config --type public`
   - `npx expo export --platform android`
6. If a relevant test or lint script is later added to `package.json`, run it.

## Failure Handling

- Fix failures caused by the current change and rerun the failed check.
- Do not modify unrelated user work merely to make a check green.
- Separate pre-existing failures from introduced failures with concrete file and command evidence.
- Do not claim runtime, device, or platform behavior was tested unless it was actually observed.

## Delivery Report

State:
- checks that passed;
- checks that failed and why;
- checks not run;
- remaining manual verification, especially Android/iOS device behavior.
