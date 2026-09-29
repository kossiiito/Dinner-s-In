import React, { createContext, useContext, useEffect, useRef } from 'react';
import { Animated, useWindowDimensions } from 'react-native';
import { useIsFocused, useNavigationState } from '@react-navigation/native';

type TabTransitionContextValue = {
  requestedDirection: React.MutableRefObject<number | null>;
  markTabPress: (targetIndex: number) => void;
};

const TabTransitionContext = createContext<TabTransitionContextValue | null>(null);

export function TabTransitionProvider({ children }: { children: React.ReactNode }) {
  const requestedDirection = useRef<number | null>(null);

  const value = {
    requestedDirection,
    markTabPress: (targetIndex: number) => {
      requestedDirection.current = targetIndex;
    },
  };

  return <TabTransitionContext.Provider value={value}>{children}</TabTransitionContext.Provider>;
}

export function useTabTransitionDirection(): (targetIndex: number) => void {
  const context = useContext(TabTransitionContext);
  return context?.markTabPress ?? (() => undefined);
}

export function TabScreenTransition({ children }: { children: React.ReactNode }) {
  const isFocused = useIsFocused();
  const currentIndex = useNavigationState((state) => state.index);
  const { width } = useWindowDimensions();
  const context = useContext(TabTransitionContext);
  const translateX = useRef(new Animated.Value(0)).current;
  const hasFocused = useRef(false);
  const previousIndex = useRef(currentIndex);

  useEffect(() => {
    if (!isFocused) return;

    const requestedTarget = context?.requestedDirection.current;
    const requestedDirection =
      requestedTarget == null ? null : requestedTarget > currentIndex ? 1 : requestedTarget < currentIndex ? -1 : 0;
    if (requestedTarget != null) {
      context!.requestedDirection.current = null;
    }

    const direction = requestedDirection ?? (currentIndex > previousIndex.current ? 1 : currentIndex < previousIndex.current ? -1 : 0);
    previousIndex.current = currentIndex;

    if (!hasFocused.current && direction === 0) {
      hasFocused.current = true;
      return;
    }
    hasFocused.current = true;
    if (direction === 0) return;

    translateX.stopAnimation();
    translateX.setValue(direction * width);
    Animated.timing(translateX, {
      toValue: 0,
      duration: 240,
      useNativeDriver: true,
    }).start();
  }, [context, currentIndex, isFocused, translateX, width]);

  return (
    <Animated.View style={{ flex: 1, overflow: 'hidden', transform: [{ translateX }] }}>
      {children}
    </Animated.View>
  );
}
