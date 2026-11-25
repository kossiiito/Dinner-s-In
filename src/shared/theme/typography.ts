export const typography = {
  // Lora's typo metrics at 26px need 33.28px. A 32px line box clips descenders on Android.
  title: { fontSize: 26, fontFamily: 'Lora_600SemiBold', lineHeight: 34 },
  hero: { fontSize: 26, fontFamily: 'Lora_600SemiBold', lineHeight: 34 },
  subtitle: { fontSize: 18, fontFamily: 'Lora_600SemiBold', lineHeight: 24 },
  body: { fontSize: 16, fontWeight: '400' as const, lineHeight: 22 },
  // Cook mode step text, read at arm's length from the counter.
  cookStep: { fontSize: 24, fontWeight: '400' as const, lineHeight: 34 },
  button: { fontSize: 16, fontWeight: '600' as const, lineHeight: 22 },
  input: { fontSize: 16, fontWeight: '400' as const, lineHeight: 22 },
  tab: { fontSize: 12, fontWeight: '600' as const, lineHeight: 16 },
  chip: { fontSize: 14, fontWeight: '500' as const, lineHeight: 18 },
  badge: { fontSize: 12, fontWeight: '600' as const, lineHeight: 16 },
  cardTitle: { fontSize: 17, fontWeight: '600' as const, lineHeight: 23 },
  meta: { fontSize: 14, fontWeight: '400' as const, lineHeight: 20 },
  caption: { fontSize: 13, fontWeight: '400' as const, lineHeight: 18 },
  label: { fontSize: 14, fontWeight: '600' as const, lineHeight: 18 },
  emphasis: { fontSize: 16, fontWeight: '700' as const, lineHeight: 22 },
  captionStrong: { fontSize: 13, fontWeight: '700' as const, lineHeight: 18 },
} as const;
