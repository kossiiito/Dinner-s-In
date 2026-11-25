import { formatSupabaseNetworkError, readEdgeFunctionErrorMessage } from '@/shared/api/supabaseErrors';

// A configured project, so the formatter reaches the error itself.
jest.mock('@/shared/api/env', () => ({
  env: { supabaseUrl: 'https://ref.supabase.co', supabaseAnonKey: 'test-anon-key' },
}));

const generic = 'Edge Function returned a non-2xx status code';

describe('readEdgeFunctionErrorMessage', () => {
  test('reads a quota code when clone() throws', async () => {
    const message = await readEdgeFunctionErrorMessage(
      {
        message: generic,
        context: {
          clone() {
            throw new Error('clone is not implemented');
          },
          json: async () => ({ error: 'daily_quota_exceeded' }),
        },
      },
      null,
      'Failed to generate suggestion',
    );

    expect(message).toBe('daily_quota_exceeded');
  });

  test('reads JSON from the cloned body and leaves the original unread', async () => {
    const original = {
      json: jest.fn(async () => {
        throw new Error('original should stay unread');
      }),
      clone() {
        return { json: async () => ({ error: 'monthly_quota_exceeded' }) };
      },
    };

    const message = await readEdgeFunctionErrorMessage(
      { message: generic, context: original },
      null,
      'Failed to generate suggestion',
    );

    expect(message).toBe('monthly_quota_exceeded');
    expect(original.json).not.toHaveBeenCalled();
  });

  test('falls back to the status message when the body has no error code', async () => {
    const message = await readEdgeFunctionErrorMessage(
      {
        message: generic,
        context: { json: async () => ({ ok: false }) },
      },
      null,
      'Failed to generate suggestion',
    );

    expect(message).toBe(generic);
  });

  test('prefers an error field already present on data', async () => {
    const message = await readEdgeFunctionErrorMessage(
      { message: generic },
      { error: 'ingredients_required' },
      'Failed to generate suggestion',
    );

    expect(message).toBe('ingredients_required');
  });

  test('uses the fallback when nothing readable is present', async () => {
    await expect(readEdgeFunctionErrorMessage(null, null, 'Failed to scan receipt')).resolves.toBe(
      'Failed to scan receipt',
    );
  });
});

describe('formatSupabaseNetworkError', () => {
  // postgrest-js returns plain objects, not Error instances.
  test('keeps the message of a PostgREST error object', () => {
    expect(formatSupabaseNetworkError({ message: 'permission denied', code: '42501' })).toBe(
      'permission denied',
    );
  });

  test('recognises a network failure inside a PostgREST error object', () => {
    expect(formatSupabaseNetworkError({ message: 'TypeError: Network request failed' })).toMatch(
      /Cannot reach Supabase/,
    );
  });
});
