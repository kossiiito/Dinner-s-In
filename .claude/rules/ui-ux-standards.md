---
paths:
  - "src/**/*.tsx"
---

# UI/UX standards

Apply when creating or restyling React Native UI. Leave business logic, state, and API calls unchanged. Do not change tab identity, order, labels, or navigation.

## Copy and icons

- Delete filler such as "Here is your list" or "Tap below to continue". A title plus the control is enough.
- Replace an obvious text action with an Ionicons icon from `@expo/vector-icons`. Keep `accessibilityLabel` and a 44×44 hit target.
- Keep confirmation on destructive actions. Keep legal, allergen, quota, and error text. Do not iconify meaning that is not obvious.

## Spacing

Use a 4px scale only. Do not use arbitrary values such as `p-[17px]`, `margin: 13`, or one-off paddings.

- Screen inset: `p-4` or `spacing.lg` (16)
- Related stack: `gap-3` or `spacing.md` (12)
- Tight group: `gap-2` or `spacing.sm` (8)
- Hairline: `p-1` or `spacing.xs` (4)

Stay on themed `StyleSheet` and `src/shared/theme` unless the user asks for NativeWind or the file already uses `className`. NativeWind is installed but not wired into Babel or Metro. Do not add `className`, and do not change `babel.config.js`, only to restyle a screen.

Align with flexbox. Prefer `gap` or token spacing over mixed margins.

## Buttons

One primary action per view. Reuse `PrimaryButton` before adding a new control.

- Primary: solid fill, semibold label, pill radius (`rounded-full` / `radius.pill`), soft shadow (`subtleShadow` or `shadow-sm`).
- Secondary: outlined, quiet fill.
- Ghost: text only, no fill and no border.
- Minimum hit area 44×44. Icon-only controls need an accessibility label.

## Polish

- Depth is one level: `subtleShadow` or `cardShadow`, or `shadow-sm` / `shadow-md` only when NativeWind is actually active. Do not nest cards.
- Type goes through `AppText`: `title` for screen titles, `subtitle` for section and card headers, `cardTitle` for list-item names, `body` for content, and `muted` / `meta` / `caption` for secondary copy. Only `typography.ts` sets `fontFamily`; do not add `fontWeight` to a variant that has a custom family. Use palette tokens so light and dark both stay readable.
- Overlays may use `expo-blur` with the existing Android `dimezisBlurView` fallback. Do not add a native module for blur.
- Content loading uses `Skeleton`. A button's pending state may keep `ActivityIndicator`.
- Empty states need a short title, one next action, and an optional icon. Do not leave a blank region.
