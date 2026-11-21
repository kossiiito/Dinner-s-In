---
paths:
  - "src/**/*.{ts,tsx}"
---

# React Native UI

- This is a native mobile app. Never use HTML elements, browser CSS, DOM APIs, semantic HTML advice, or web-only UI libraries.
- Use functional components and top-level hooks. Avoid unnecessary renders and subscriptions.
- Use React Native components and `SafeAreaView` from `react-native-safe-area-context` where appropriate.
- Use `FlatList` for potentially long lists with stable keys and inexpensive `renderItem` work.
- Use typed React Navigation route definitions. Do not hardcode routes or change tab identity, order, labels, or behavior incidentally.
- Reuse tokens from `src/shared/theme` for colors, spacing, typography, radii, and shadows.
- Follow the existing themed `StyleSheet` convention. NativeWind is installed but not wired into Babel or Metro; do not replace existing styling with `className` unless the user asks or the file already uses it.
- Visual copy, the 4px spacing scale, button hierarchy, depth, and empty or loading states follow `.claude/rules/ui-ux-standards.md`.
- Treat light and dark mode as separate palettes; preserve surface, border, text, and semantic-status contrast.
- Inline styles are reserved for dynamic, animated, platform-specific, or library-required values.
- Give images explicit dimensions and an appropriate resize mode. Store local assets under `assets`; never embed large base64 images.
- Keep layouts responsive across phone sizes, orientation constraints, safe areas, and keyboard interaction.
- Add accessibility labels, hints, roles, selected/disabled states, and practical touch targets to custom controls.
- Do not communicate status by color alone. Respect reduced-motion needs when adding nonessential animation.
