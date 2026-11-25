import { Ionicons } from '@expo/vector-icons';
import { BottomTabBarHeightCallbackContext, type BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { BlurView } from 'expo-blur';
import React, { useContext, useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { MainTabParamList } from '@/app/navigation/types';
import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { FLOATING_TAB_ISLAND_HEIGHT, floatingTabBarBottomOffset } from '@/shared/ui/useFloatingTabBarInset';

type TabIconName = React.ComponentProps<typeof Ionicons>['name'];

const TAB_ICONS: Record<keyof MainTabParamList, { active: TabIconName; inactive: TabIconName }> = {
  Home: { active: 'home', inactive: 'home-outline' },
  Pantry: { active: 'basket', inactive: 'basket-outline' },
  Suggestions: { active: 'bulb', inactive: 'bulb-outline' },
  Family: { active: 'people', inactive: 'people-outline' },
  More: { active: 'ellipsis-horizontal', inactive: 'ellipsis-horizontal' },
};

const PILL = 'rgba(200, 90, 50, 0.16)';
const PILL_INSET = spacing.xs;
const LIGHT_GLASS = 'rgba(255, 255, 255, 0.12)';
const LIGHT_EDGE = 'rgba(255, 255, 255, 0.72)';
const NAVY_GLASS = 'rgba(15, 23, 42, 0.2)';
const DARK_EDGE = 'rgba(255, 255, 255, 0.14)';
// Cooler than palette.textMuted so inactive tabs stay legible over the blurred island.
const INACTIVE_DARK = '#A9C0CE';
// Warm near-black shadow tint; the island floats over cream backgrounds.
const ISLAND_SHADOW = '#1A1008';

function isTabName(name: string): name is keyof MainTabParamList {
  return name in TAB_ICONS;
}

function labelFor(options: BottomTabBarProps['descriptors'][string]['options'], routeName: string): string {
  if (typeof options.tabBarLabel === 'string') return options.tabBarLabel;
  if (typeof options.title === 'string') return options.title;
  return routeName;
}

export function MainTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const onHeightChange = useContext(BottomTabBarHeightCallbackContext);
  const bottomOffset = floatingTabBarBottomOffset(insets.bottom);
  const { palette, scheme } = useAppTheme();
  const isDark = scheme === 'dark';
  const activeColor = isDark ? palette.brassLight : palette.primary;
  const inactiveColor = isDark ? INACTIVE_DARK : palette.textMuted;
  const isGlass = Platform.OS === 'ios';
  // The card surface keeps the solid (Android) island distinct from the dark screen background.
  const solidColor = palette.card;
  const solidElevation = isDark ? 8 : 3;
  const glass = isDark ? NAVY_GLASS : LIGHT_GLASS;
  const blurIntensity = isDark ? 72 : 56;
  const edgeColor = isDark ? DARK_EDGE : LIGHT_EDGE;
  const [rowWidth, setRowWidth] = useState(0);
  const offset = useSharedValue(0);
  const tabCount = state.routes.length;
  const tabWidth = tabCount > 0 && rowWidth > 0 ? rowWidth / tabCount : 0;

  useEffect(() => {
    onHeightChange?.(bottomOffset + FLOATING_TAB_ISLAND_HEIGHT);
  }, [bottomOffset, onHeightChange]);

  useEffect(() => {
    if (tabWidth <= 0) return;
    offset.value = withSpring(state.index * tabWidth, {
      damping: 20,
      stiffness: 220,
      mass: 0.6,
    });
  }, [offset, state.index, tabWidth]);

  const pillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: offset.value }],
  }));

  return (
    <View pointerEvents="box-none" style={[styles.overlay, { bottom: bottomOffset }]}>
      <View
        style={[
          styles.shadow,
          {
            backgroundColor: isGlass ? 'transparent' : solidColor,
            shadowOpacity: isDark ? 0.4 : 0.08,
            shadowRadius: isDark ? 16 : 12,
            shadowOffset: { width: 0, height: isDark ? 8 : 4 },
            elevation: isGlass ? 0 : solidElevation,
          },
        ]}
      >
        <View
          style={[
            styles.island,
            {
              backgroundColor: isGlass ? 'transparent' : solidColor,
              borderWidth: isGlass || isDark ? 1 : 0,
              borderColor: edgeColor,
            },
          ]}
        >
          {isGlass ? (
            <BlurView
              intensity={blurIntensity}
              tint={isDark ? 'dark' : 'light'}
              style={StyleSheet.absoluteFill}
            />
          ) : null}
          {isGlass ? <View pointerEvents="none" style={[styles.tint, { backgroundColor: glass }]} /> : null}
          <View
            style={styles.row}
            onLayout={(event) => setRowWidth(event.nativeEvent.layout.width)}
          >
            {tabWidth > 0 ? (
              <Animated.View
                pointerEvents="none"
                style={[styles.pill, pillStyle, { width: tabWidth - PILL_INSET * 2 }]}
              />
            ) : null}
            {state.routes.map((route, index) => {
              const focused = state.index === index;
              const options = descriptors[route.key].options;
              const label = labelFor(options, route.name);
              const icons = isTabName(route.name) ? TAB_ICONS[route.name] : TAB_ICONS.Home;
              const color = focused ? activeColor : inactiveColor;

              const onPress = () => {
                const event = navigation.emit({
                  type: 'tabPress',
                  target: route.key,
                  canPreventDefault: true,
                });
                if (!focused && !event.defaultPrevented) {
                  navigation.navigate(route.name, route.params);
                }
              };

              return (
                <Pressable
                  key={route.key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: focused }}
                  accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
                  onPress={onPress}
                  style={({ pressed }) => [styles.tab, { opacity: pressed ? 0.82 : 1 }]}
                >
                  <Ionicons name={focused ? icons.active : icons.inactive} size={24} color={color} />
                  <Text numberOfLines={1} style={[styles.label, { color }]}>
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    backgroundColor: 'transparent',
    zIndex: 10,
  },
  shadow: {
    borderRadius: 32,
    shadowColor: ISLAND_SHADOW,
  },
  island: {
    height: FLOATING_TAB_ISLAND_HEIGHT,
    borderRadius: 32,
    overflow: 'hidden',
  },
  tint: {
    ...StyleSheet.absoluteFill,
  },
  row: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  pill: {
    position: 'absolute',
    top: spacing.xs,
    bottom: spacing.xs,
    left: PILL_INSET,
    borderRadius: 999,
    backgroundColor: PILL,
  },
  tab: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  label: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
  },
});
