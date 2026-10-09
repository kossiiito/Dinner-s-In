import { getSupabase } from '@/shared/api/supabase';
import { sampleMealRecipe } from '@/test/fixtures/mealRecipe';
import { functionsInvoke } from '@/test/mocks/supabase';

describe('Supabase test boundary', () => {
  test('resolves queries and recipe generation from mocks', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch');
    const client = getSupabase();

    const { data, error } = await client.from('pantry_items').select('*').eq('user_id', 'user-1');
    const invoked = await client.functions.invoke('ai-meal-proxy', {
      body: { ingredients: ['eggs'] },
    });

    expect(data).toEqual([]);
    expect(error).toBeNull();
    expect(invoked.data).toEqual(sampleMealRecipe);
    expect(functionsInvoke).toHaveBeenCalledWith('ai-meal-proxy', { body: { ingredients: ['eggs'] } });
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
