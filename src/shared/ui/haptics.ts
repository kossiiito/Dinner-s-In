// Lazy import keeps expo-haptics out of the startup path and out of environments without it.
export function lightImpact(): void {
  void import('expo-haptics')
    .then((Haptics) => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light))
    .catch(() => undefined);
}
