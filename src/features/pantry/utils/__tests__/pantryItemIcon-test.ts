import { resolvePantryIconId } from '@/features/pantry/utils/pantryItemIcon';

describe('resolvePantryIconId', () => {
  test('prefers a longer phrase over a shorter one', () => {
    expect(resolvePantryIconId({ name: 'Garlic powder' })).toBe('spice');
    expect(resolvePantryIconId({ name: 'Garlic' })).toBe('garlic');
    expect(resolvePantryIconId({ name: 'Onion powder' })).toBe('spice');
    expect(resolvePantryIconId({ name: 'Onion' })).toBe('onion');
    expect(resolvePantryIconId({ name: 'Rice vinegar' })).toBe('condiment');
    expect(resolvePantryIconId({ name: 'Rice' })).toBe('rice');
    expect(resolvePantryIconId({ name: 'Sesame oil' })).toBe('condiment');
    expect(resolvePantryIconId({ name: 'Olive oil' })).toBe('oil');
    expect(resolvePantryIconId({ name: 'Potato chips' })).toBe('potato');
    expect(resolvePantryIconId({ name: 'Chocolate chip cookies' })).toBe('cookie');
  });

  test('keeps bell pepper and black pepper apart', () => {
    expect(resolvePantryIconId({ name: 'Black pepper' })).toBe('spice');
    expect(resolvePantryIconId({ name: 'Peppercorn' })).toBe('spice');
    expect(resolvePantryIconId({ name: 'Peppercorns' })).toBe('spice');
    expect(resolvePantryIconId({ name: 'Chili flakes' })).toBe('spice');
    expect(resolvePantryIconId({ name: 'Red pepper flakes' })).toBe('spice');
    expect(resolvePantryIconId({ name: 'Ground pepper' })).toBe('spice');
    expect(resolvePantryIconId({ name: 'Bell pepper' })).toBe('bell_pepper');
    expect(resolvePantryIconId({ name: 'Pepper' })).toBe('bell_pepper');
    expect(resolvePantryIconId({ name: 'Peper' })).toBe('bell_pepper');
    expect(resolvePantryIconId({ name: 'Pepers' })).toBe('bell_pepper');
    expect(resolvePantryIconId({ name: 'Chili' })).toBe('spice');
    expect(resolvePantryIconId({ name: 'Jalapeño' })).toBe('spice');
    expect(resolvePantryIconId({ name: 'Habaneros' })).toBe('spice');
  });

  test('keeps eggs, chicken, and close names distinct', () => {
    expect(resolvePantryIconId({ name: 'Ground beef' })).toBe('beef');
    expect(resolvePantryIconId({ name: 'Beef' })).toBe('beef');
    expect(resolvePantryIconId({ name: 'Chicken breast' })).toBe('chicken');
    expect(resolvePantryIconId({ name: 'Eggs' })).toBe('egg');
    expect(resolvePantryIconId({ name: 'Milk' })).toBe('milk');
    expect(resolvePantryIconId({ name: 'Yogurt' })).toBe('milk');
    expect(resolvePantryIconId({ name: 'Ground pork' })).toBe('beef');
    expect(resolvePantryIconId({ name: 'Minced meat' })).toBe('beef');
    expect(resolvePantryIconId({ name: 'Mince' })).toBe('beef');
    expect(resolvePantryIconId({ name: 'Turkey' })).toBe('chicken');
    expect(resolvePantryIconId({ name: 'Turkeys' })).toBe('chicken');
    expect(resolvePantryIconId({ name: 'Pineapple' })).not.toBe('apple');
    expect(resolvePantryIconId({ name: 'Pineapple' })).toBe('jar');
  });

  test('uses the pantry category when the name is unknown', () => {
    expect(resolvePantryIconId({ name: 'Mystery', category: 'dairy' })).toBe('milk');
    expect(resolvePantryIconId({ name: 'Mystery', category: 'meat' })).toBe('beef');
    expect(resolvePantryIconId({ name: 'Mystery', category: 'produce' })).toBe('leafy_green');
    expect(resolvePantryIconId({ name: 'Mystery', category: 'bakery' })).toBe('bread');
    expect(resolvePantryIconId({ name: 'Mystery', category: 'frozen' })).toBe('ice');
    expect(resolvePantryIconId({ name: 'Mystery', category: 'beverage' })).toBe('cup_with_straw');
    expect(resolvePantryIconId({ name: 'Mystery', category: 'pantry_staple' })).toBe('jar');
  });

  test('maps charcuterie, chips, olives, and cottage cheese', () => {
    expect(resolvePantryIconId({ name: 'Beer Sticks' })).toBe('hot_dog');
    expect(resolvePantryIconId({ name: 'Sausage' })).toBe('hot_dog');
    expect(resolvePantryIconId({ name: 'Frankfurters' })).toBe('hot_dog');
    expect(resolvePantryIconId({ name: 'Ruffles Chips' })).toBe('potato');
    expect(resolvePantryIconId({ name: 'Crisps' })).toBe('potato');
    expect(resolvePantryIconId({ name: 'Tortilla chips' })).toBe('corn');
    expect(resolvePantryIconId({ name: 'Nachos' })).toBe('corn');
    expect(resolvePantryIconId({ name: 'Cottage Cheese' })).toBe('bowl');
    expect(resolvePantryIconId({ name: 'Greek yogurt' })).toBe('milk');
    expect(resolvePantryIconId({ name: 'Olives' })).toBe('olive');
    expect(resolvePantryIconId({ name: 'Olive' })).toBe('olive');
    expect(resolvePantryIconId({ name: 'Olives in brine' })).toBe('olive');
    expect(resolvePantryIconId({ name: 'Olives in brine' })).not.toBe('oil');
  });

  test('keeps longer staple phrases ahead of shorter food words', () => {
    expect(resolvePantryIconId({ name: 'Olive oil' })).toBe('oil');
    expect(resolvePantryIconId({ name: 'Peanut butter' })).toBe('peanut');
    expect(resolvePantryIconId({ name: 'Cream cheese' })).toBe('cheese');
    expect(resolvePantryIconId({ name: 'Cottage cheese' })).toBe('bowl');
    expect(resolvePantryIconId({ name: 'Beer sticks' })).toBe('hot_dog');
    expect(resolvePantryIconId({ name: 'Tortilla' })).toBe('bread');
    expect(resolvePantryIconId({ name: 'Pork fillet' })).toBe('beef');
    expect(resolvePantryIconId({ name: 'Ground pepper' })).toBe('spice');
    expect(resolvePantryIconId({ name: 'Black pepper' })).toBe('spice');
    expect(resolvePantryIconId({ name: 'Peper' })).toBe('bell_pepper');
    expect(resolvePantryIconId({ name: 'Pepers' })).toBe('bell_pepper');
  });

  test('falls back to the jar glyph for an unknown name', () => {
    expect(resolvePantryIconId({ name: 'Quark' })).toBe('jar');
    expect(resolvePantryIconId({ name: '   ' })).toBe('jar');
  });
});
