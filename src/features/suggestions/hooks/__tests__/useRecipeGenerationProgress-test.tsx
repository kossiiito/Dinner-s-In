import { renderHook } from '@testing-library/react-native';

import {
  useRecipeGenerationProgress,
  type RecipeGenerationPhase,
} from '@/features/suggestions/hooks/useRecipeGenerationProgress';

let mockRendering = false;
const mockRenderWrites: number[] = [];

jest.mock('react-native-reanimated', () => {
  const React = require('react');
  return {
    useSharedValue: (initial: number) =>
      React.useState(() => {
        let current = initial;
        return {
          get value() {
            return current;
          },
          set value(next: number) {
            if (mockRendering) mockRenderWrites.push(next);
            current = next;
          },
        };
      })[0],
  };
});

describe('useRecipeGenerationProgress shared value', () => {
  beforeEach(() => {
    mockRenderWrites.length = 0;
  });

  test('resets on phase changes without writing during render', async () => {
    const { result, rerender, unmount } = await renderHook(
      (phase: RecipeGenerationPhase) => {
        mockRendering = true;
        const state = useRecipeGenerationProgress(phase);
        mockRendering = false;
        return state;
      },
      { initialProps: 'idle' as RecipeGenerationPhase },
    );

    for (const phase of ['pending', 'error', 'pending', 'success', 'idle'] as const) {
      await rerender(phase);
    }

    expect(mockRenderWrites).toEqual([]);
    expect(result.current.progress.value).toBe(0);
    await unmount();
  });
});
