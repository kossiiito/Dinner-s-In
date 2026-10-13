import {
  PROFILE_ALLERGY_PRESETS,
  PROFILE_LIKE_PRESETS,
  addCustomTag,
  hydrateTags,
  parseProfileAge,
  removeTag,
  sanitizeProfileAgeInput,
  toggleTag,
} from '@/features/family/profileTags';

describe('profile tags', () => {
  test('toggles a preset on and off, including a different case', () => {
    expect(toggleTag([], 'Peanuts')).toEqual(['Peanuts']);
    expect(toggleTag(['Peanuts', 'Soy'], 'Peanuts')).toEqual(['Soy']);
    expect(toggleTag(['peanuts'], 'Peanuts')).toEqual([]);
  });

  test('trims, collapses whitespace, and caps a custom tag at 40 characters', () => {
    expect(addCustomTag([], '  soy   sauce  ', PROFILE_ALLERGY_PRESETS)).toEqual({
      ok: true,
      values: ['soy sauce'],
      added: true,
    });
    expect(addCustomTag([], '   ', PROFILE_LIKE_PRESETS)).toEqual({ ok: false, reason: 'empty' });
    expect(addCustomTag([], `${'a'.repeat(40)}   `, PROFILE_LIKE_PRESETS)).toEqual({
      ok: true,
      values: ['a'.repeat(40)],
      added: true,
    });
    expect(addCustomTag([], 'a'.repeat(41), PROFILE_LIKE_PRESETS)).toEqual({ ok: false, reason: 'too_long' });
  });

  test('dedupes custom text against presets and existing tags without regard to case', () => {
    expect(addCustomTag([], ' pasta ', PROFILE_LIKE_PRESETS)).toEqual({
      ok: true,
      values: ['Pasta'],
      added: true,
    });
    expect(addCustomTag(['Pasta'], 'PASTA', PROFILE_LIKE_PRESETS)).toEqual({
      ok: true,
      values: ['Pasta'],
      added: false,
    });
    expect(addCustomTag(['Soy sauce'], 'soy sauce', PROFILE_ALLERGY_PRESETS)).toEqual({
      ok: true,
      values: ['Soy sauce'],
      added: false,
    });
  });

  test('loads comma-separated values as preset and custom chips', () => {
    expect(hydrateTags(['peanuts, soy sauce', 'Peanuts', '  spicy   food '], PROFILE_ALLERGY_PRESETS)).toEqual([
      'Peanuts',
      'soy sauce',
      'spicy food',
    ]);
  });

  test('removes a custom tag by the same spelling ignoring case', () => {
    expect(removeTag(['soy sauce', 'Peanuts'], 'Soy Sauce')).toEqual(['Peanuts']);
  });
});

describe('parseProfileAge', () => {
  test('allows an empty age and one decimal place inside the kind range', () => {
    expect(parseProfileAge('   ', 'baby')).toEqual({ ok: true, value: null });
    expect(parseProfileAge('0,5', 'child')).toEqual({ ok: true, value: 0.5 });
    expect(parseProfileAge('18', 'baby')).toEqual({ ok: true, value: 18 });
    expect(parseProfileAge('120', 'adult_guest')).toEqual({ ok: true, value: 120 });
  });

  test('keeps digits and one decimal, and drops text past the kind limit', () => {
    expect(sanitizeProfileAgeInput('', 'child')).toBe('');
    expect(sanitizeProfileAgeInput('age 4', 'child')).toBe('4');
    expect(sanitizeProfileAgeInput('0,5', 'baby')).toBe('0.5');
    expect(sanitizeProfileAgeInput('4.', 'child')).toBe('4.');
    expect(sanitizeProfileAgeInput('4.55', 'baby')).toBe('4.5');
    expect(sanitizeProfileAgeInput('-1', 'child')).toBe('1');
    expect(sanitizeProfileAgeInput('19', 'baby')).toBe('1');
    expect(sanitizeProfileAgeInput('18.1', 'child')).toBe('18.');
    expect(sanitizeProfileAgeInput('121', 'adult_guest')).toBe('12');
    expect(sanitizeProfileAgeInput('120.5', 'adult_guest')).toBe('120.');
  });

  test('rejects negatives, extra decimals, and ages past the kind limit', () => {
    expect(parseProfileAge('-1', 'child').ok).toBe(false);
    expect(parseProfileAge('abc', 'child').ok).toBe(false);
    expect(parseProfileAge('4.', 'child').ok).toBe(false);
    expect(parseProfileAge('4.55', 'baby').ok).toBe(false);
    expect(parseProfileAge('18.1', 'child').ok).toBe(false);
    expect(parseProfileAge('121', 'adult_guest').ok).toBe(false);
    expect(parseProfileAge('19', 'baby').ok).toBe(false);
  });
});
