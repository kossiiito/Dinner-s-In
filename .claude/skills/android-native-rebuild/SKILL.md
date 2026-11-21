---
name: android-native-rebuild
description: Rebuilds and validates MealBuddy's Android development client after Expo native dependency or configuration changes. Use for native-module changes, Fabric crashes, expo-blur issues, emulator storage failures, or requests to rebuild Android.
---

# Rebuild MealBuddy Android

## Preflight

1. Identify the native dependency or configuration change.
2. Verify the package version is compatible with Expo SDK 57.
3. Run the relevant steps from `mealbuddy-verify`, including:
   - `npm run typecheck`
   - `npx expo config --type public`
4. Confirm an emulator or device is available and has sufficient storage.

## Local Development Build

Run:

`npx expo run:android`

Use a new development build after adding or changing native modules; restarting Metro alone is insufficient.

For a remote development build, only when explicitly requested, run:

`eas build --profile development --platform android`

## MealBuddy Blur Checks

- Verify `expo-blur` uses a static import.
- On Android, test `experimentalBlurMethod="dimezisBlurView"` and the translucent fallback on the rebuilt client.
- Check Fabric logs for native rendering crashes.
- Confirm the overlay covers the screen and bottom navigation while the anchored FAB does not shift.
- Verify outside-tap blocking/closing and option animation on a real rebuilt client.

## Storage Failure

If Android reports insufficient internal storage, stop the build and ask the user to use Android Studio Device Manager → emulator menu → Wipe Data, then retry. Wiping emulator data is destructive and must not be performed implicitly.

## Report

Separate build success from runtime UI success. Include the device/emulator tested, observed crash logs, and any remaining physical-device or iOS checks.
