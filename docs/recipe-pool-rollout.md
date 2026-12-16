# Recipe pool: rules that hold before rollout

The shared recipe pool serves stored recipes instead of generating a new one with AI. These three rules apply before the pool reaches users.

## 1. A replay re-checks allergens

A pool request carries an `x-idempotency-key`. A retry with the same key replays the recipe recorded for it. The replay can arrive after the user's allergens or the household's profiles have changed, so it passes the same gates as a fresh serve:

- The recipe's status is `probation` or `verified`, and the recipe is not private.
- The recipe's `allergen_groups` do not overlap the user's current blocked groups. These come from the user's own allergens and the combined household and Dinner Share restrictions.
- Allergen text the mapper cannot resolve refuses the serve, as it does on a fresh serve.
- A `probation` recipe goes only to users with no allergens and no family context.
- The text validator (`findAllergenViolations`) passes on the served body.

A key that is already recorded cannot record a second serve. A refused replay therefore returns `pool_empty` with the reason `no_safe_candidates`. That is the same answer a fresh serve gives when every candidate fails, and the client then offers AI generation.

## 2. Pool serves count toward the meal quota

Product decision, 2026-11-25, "for now": a pool serve counts toward the daily meal quota exactly as an AI generation does. The free tier gets 5 a day and 60 a month, plus 15 a month for family-filtered requests. Premium gets 40 a day and 600 a month.

- `record_pool_serve` calls `reserve_metered_usage` in its own transaction. The two paths share the same `meal_generations` counter, the same lock on user and meter, the same limits and the same error body.
- The reservation runs after the replay return and after every refusal: duplicate, wrong recipe, exploration share, or full session. So a replay or a refused serve consumes nothing. A served recipe writes exactly one `succeeded` row, and that row points at its `pool:` cache row.
- A replay is answered even when the quota is now full, the same as an AI replay.
- When the quota is exhausted, the pool path returns the AI path's 429 with `QUOTA_EXCEEDED`. The app shows the quota message and opens the paywall.

## 3. Reports and suppression

The user can report a pool recipe for one of these reasons: `allergen`, `unsafe`, `wrong`, `offensive` or `other`. A report needs an impression, and each user can send at most 10 reports a day.

- **Reporter:** a report hides the recipe for that user immediately and for good. Pool serves exclude every recipe the user has reported.
- **Safety reasons (`allergen`, `unsafe`):** the first report suppresses the recipe for everyone. A wrong allergen or food-safety claim can hurt the next person who cooks the recipe.
- **Other reasons:** the recipe is suppressed after **3 distinct reporters**. With 3, one user, or a pair of accounts, cannot hide a recipe for everyone. Repeat reports from the same user count once.
- Suppression happens when the report is recorded (`record_recipe_interaction`). A row lock on the recipe serializes concurrent reporters. The 15-minute stats cron applies the same rule as a backstop.
- Suppressed recipes leave matching at once. Only a manual review can move a recipe from `suppressed` back to `probation` or `verified`.

## Meal type

A serve only offers recipes whose `meal_types` include the meal the user picked. An untagged recipe matches no picked meal, so the user gets `pool_empty` and can generate with AI instead.

- AI drafts are tagged with the requested meal at ingest, except "Only what I have" drafts, where the pantry can force another meal. Drafts stored before this have no tag and are not served to a meal request; seed recipes without `meal_types` are not either.
- The match RPC cannot filter by meal type, so a meal request asks it for 150 candidates and filters in the Edge Function. If the pool outgrows that, move the filter into `match_pool_candidates`.
- Not filtered by the pool: cuisine, difficulty and servings. A pool recipe keeps its own serving count.

## Release

1. Push migrations `20261125130000_pool_serve_meal_quota` and `20261125140000_pool_report_suppression`.
2. Redeploy `ai-meal-proxy` together with the first migration. The migration drops the unmetered `record_pool_serve` signature, so pool serves on the old function build fail closed until the redeploy.
3. Ship the app build that maps the pool quota error.
