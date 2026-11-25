import { isOfflineError, resolveViewState } from '@/shared/utils/viewState';

describe('resolveViewState', () => {
  test('data wins over a background refetch and over a stale error', () => {
    expect(resolveViewState({ isLoading: true, error: new Error('x'), hasData: true })).toBe('data');
  });

  test('loading before the first result', () => {
    expect(resolveViewState({ isLoading: true, error: null, hasData: false })).toBe('loading');
  });

  test('a retry in flight shows loading, not the previous error', () => {
    expect(resolveViewState({ isLoading: true, error: new Error('x'), hasData: false })).toBe('loading');
  });

  test('a failed load is an error, never an empty result', () => {
    expect(resolveViewState({ isLoading: false, error: 'boom', hasData: false })).toBe('error');
  });

  test('empty only after a successful load', () => {
    expect(resolveViewState({ isLoading: false, error: null, hasData: false })).toBe('empty');
    expect(resolveViewState({ isLoading: false, error: undefined, hasData: false })).toBe('empty');
  });
});

describe('isOfflineError', () => {
  test.each([
    new Error('Network request failed'),
    new Error('Failed to fetch'),
    // PostgREST errors are plain objects, not Error instances.
    { message: 'TypeError: Network request failed' },
    // What formatSupabaseNetworkError turns the two above into.
    'Cannot reach Supabase (Network request failed). Check the URL.',
  ])('detects %p', (error) => {
    expect(isOfflineError(error)).toBe(true);
  });

  test.each([new Error('permission denied'), { code: '42501' }, '', null, undefined])(
    'leaves %p as a generic error',
    (error) => {
      expect(isOfflineError(error)).toBe(false);
    },
  );
});
