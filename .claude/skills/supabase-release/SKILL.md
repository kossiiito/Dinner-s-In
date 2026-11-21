---
name: supabase-release
description: Safely prepares and performs MealBuddy Supabase migration and Edge Function releases. Use when the user asks to link, push migrations, deploy functions, inspect deployment status, or diagnose PostgREST schema-cache errors.
---

# Release MealBuddy Supabase Changes

Target project ref: `iccwrdeixqywifqsjiet`.

## Safety Gate

- Treat linking, database pushes, function deployments, secret changes, and SQL execution as external mutations.
- Inspect the target, diff, migration order, function name, and expected compatibility first.
- Execute an external mutation only when the user explicitly requested it.
- Never print, commit, or move secrets into client-visible variables.

## Workflow

1. Review relevant migrations and Edge Function changes.
2. Check that authorization, ownership, input validation, typed errors, retries, and idempotency are preserved.
3. Confirm new schema changes use a new forward migration rather than editing deployed history.
4. Link only when needed:
   `npx supabase link --project-ref iccwrdeixqywifqsjiet`
5. Push requested migrations:
   `npx supabase db push`
6. Deploy only the requested function:
   `npx supabase functions deploy <function-name> --project-ref iccwrdeixqywifqsjiet`
7. Verify remote migration and function status after mutation.
8. For a PostgREST schema-cache mismatch, verify the exact function signature before requesting:
   `notify pgrst, 'reload schema';`

## Reporting

Report the exact target, commands executed, resulting versions or migration state, and any checks requiring a real authenticated client.
