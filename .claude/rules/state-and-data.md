---
paths:
  - "src/**/*.{ts,tsx}"
---

# State and Data Ownership

- Keep ephemeral UI state in the nearest component with React state.
- Use Zustand only for client-owned state shared across screens or unrelated components.
- Keep server state in TanStack React Query or the established API hook. Do not duplicate fetched data into Zustand.
- Model stores as explicit typed state plus named actions; avoid anonymous setters exposed to components.
- Subscribe to the smallest useful Zustand slice. Use shallow comparison when selecting multiple values.
- Keep derived values in pure selectors or helpers unless persistence is genuinely required.
- Persist only serializable state that must survive relaunch. Use `partialize`, versions, and migrations for nontrivial persisted data.
- Never persist secrets, auth tokens, raw sensitive data, promises, timers, or native handles.
- Scope or clear account-owned state when the authenticated user changes. Preserve MealBuddy's existing account isolation.
- Use functional updates when the next value depends on current state; never mutate nested state directly.
- Use stable React Query keys. After mutations, update or invalidate the relevant queries instead of maintaining stale copies.
- Parallelize independent requests when safe; keep dependent operations sequential and explicit.
- Represent async workflows with clear loading, success, and error behavior. Never swallow errors.
- Keep optimistic updates reversible and restore previous data when a mutation fails.
