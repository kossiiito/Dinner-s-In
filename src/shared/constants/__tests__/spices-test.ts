import {
  isImplicitlyAvailable,
  knownSpiceIds,
  spiceLabelsForIds,
  withCommonSpices,
} from '@/shared/constants/spices';

describe('isImplicitlyAvailable', () => {
  test('treats water, salt, black pepper, and cooking oil as always available', () => {
    expect(isImplicitlyAvailable('Salt', [])).toBe(true);
    expect(isImplicitlyAvailable('sea salt', [])).toBe(true);
    expect(isImplicitlyAvailable('Black pepper', [])).toBe(true);
    expect(isImplicitlyAvailable('cracked pepper', [])).toBe(true);
    expect(isImplicitlyAvailable('pepper', [])).toBe(true);
    expect(isImplicitlyAvailable('Water', [])).toBe(true);
    expect(isImplicitlyAvailable('olive oil', [])).toBe(true);
    expect(isImplicitlyAvailable('sunflower oil', [])).toBe(true);
    expect(isImplicitlyAvailable('Oil', [])).toBe(true);
  });

  test('keeps bell pepper, red pepper, and unrelated oils on the shopping list', () => {
    expect(isImplicitlyAvailable('bell pepper', [])).toBe(false);
    expect(isImplicitlyAvailable('red pepper', [])).toBe(false);
    expect(isImplicitlyAvailable('peppers', [])).toBe(false);
    expect(isImplicitlyAvailable('sesame oil', [])).toBe(false);
    expect(isImplicitlyAvailable('watermelon', [])).toBe(false);
    expect(isImplicitlyAvailable('eggs', [])).toBe(false);
    expect(isImplicitlyAvailable('', [])).toBe(false);
  });

  test('matches a staple or owned spice only when the whole name is that alias', () => {
    expect(isImplicitlyAvailable('Water chestnuts', [])).toBe(false);
    expect(isImplicitlyAvailable('Salt pork', [])).toBe(false);
    expect(isImplicitlyAvailable('Sugar snap peas', ['sugar'])).toBe(false);
    expect(isImplicitlyAvailable('Mustard greens', ['mustard'])).toBe(false);
    expect(isImplicitlyAvailable('Dill pickles', ['dill'])).toBe(false);

    expect(isImplicitlyAvailable('Freshly ground black pepper', [])).toBe(true);
    expect(isImplicitlyAvailable('Extra virgin olive oil', [])).toBe(true);
    expect(isImplicitlyAvailable('Dill', ['dill'])).toBe(true);
    expect(isImplicitlyAvailable('Dijon mustard', ['mustard'])).toBe(true);
  });

  test('excludes a selected spice, including a longer name, and keeps it when unselected', () => {
    expect(isImplicitlyAvailable('Paprika', [])).toBe(false);
    expect(isImplicitlyAvailable('Paprika', ['paprika'])).toBe(true);
    expect(isImplicitlyAvailable('smoked paprika', ['paprika'])).toBe(true);
    expect(isImplicitlyAvailable('red pepper flakes', [])).toBe(false);
    expect(isImplicitlyAvailable('red pepper flakes', ['chili_flakes'])).toBe(true);
    expect(isImplicitlyAvailable('Pepper flakes', ['chili_flakes'])).toBe(true);
    expect(isImplicitlyAvailable('Pepper flakes', [])).toBe(false);
    expect(isImplicitlyAvailable('Red chili flakes', ['chili_flakes'])).toBe(true);
    expect(isImplicitlyAvailable('Bell pepper', ['chili_flakes'])).toBe(false);
  });
});

describe('spice rack helpers', () => {
  test('select common staples adds the eight universal spices once', () => {
    const selected = withCommonSpices(['basil', 'not-a-spice']);
    expect(selected).toEqual([
      'basil',
      'paprika',
      'garlic_powder',
      'onion_powder',
      'cumin',
      'chili_flakes',
      'cinnamon',
      'oregano',
      'italian_seasoning',
    ]);
    expect(withCommonSpices(selected)).toEqual(selected);
  });

  test('drops unknown ids and returns labels in catalog order', () => {
    expect(knownSpiceIds(['cumin', 'nope', 'cumin'])).toEqual(['cumin']);
    expect(spiceLabelsForIds(['oregano', 'paprika', 'missing'])).toEqual(['Paprika', 'Oregano']);
  });
});
