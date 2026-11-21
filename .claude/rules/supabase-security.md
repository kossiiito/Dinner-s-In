---
paths:
  - "supabase/**/*"
  - "src/shared/api/**/*"
  - "src/features/{auth,family,nutrition,preferences}/**/*"
---

# Supabase and Security

- Never expose service-role keys, AI provider keys, RevenueCat secrets, webhook secrets, or other private credentials in the mobile bundle.
- Only intentionally public `EXPO_PUBLIC_*` values may be client-visible. Do not log tokens, secrets, nutrition details, or allergy data.
- Keep AI calls, privileged database operations, webhook verification, and third-party secret handling in Supabase Edge Functions.
- Validate, normalize, and bound all untrusted input at the server boundary. Return typed, useful errors without leaking internals.
- Preserve Row Level Security and explicit ownership or membership checks. Client-side filtering is not authorization.
- Scope mutations by authenticated ownership where applicable, and select only fields required by the client.
- Use atomic database functions or transactions when partial completion would corrupt state.
- Add forward migrations for schema changes; do not edit already-applied migrations. Keep compatibility and rollback impact in mind.
- Keep database response types and normalization aligned with migrations and function payloads.
- Preserve password, OTP, OAuth, recovery, idle-timeout, deep-link, and account-deletion flows unless explicitly changing them.
- Keep account-scoped Zustand state and React Query caches isolated across auth boundaries.
- Never expose one household member's pantry or private profile data to another without an explicit authorized feature contract.
- Treat nutrition and allergy data as sensitive. Preserve allergen validation and health disclaimers.
- Verify webhook signatures before processing and design handlers for retries and idempotency.
- Deployment is an external mutation: perform it only when explicitly requested and use the `supabase-release` skill.
