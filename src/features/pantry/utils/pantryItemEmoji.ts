import type { PantryItem } from '@/features/pantry/state/pantryStore';

const ITEM_EMOJIS: Array<[string[], string]> = [
  [['ground meat', 'beef', 'minced'], '🥩'],
  [['salmon', 'fish'], '🐟'],
  [['tomato'], '🍅'],
  [['watermelon'], '🍉'],
  [['chicken'], '🍗'],
  [['egg'], '🥚'],
  [['onion'], '🧅'],
  [['cheese'], '🧀'],
  [['rice'], '🍚'],
  [['milk', 'yogurt'], '🥛'],
  [['bread', 'toast'], '🍞'],
  [['apple'], '🍎'],
  [['banana'], '🍌'],
  [['carrot'], '🥕'],
  [['potato'], '🥔'],
  [['pepper'], '🫑'],
  [['pasta', 'noodle'], '🍝'],
  [['bean'], '🫘'],
  [['coffee'], '☕'],
];

export function getPantryItemEmoji(item: PantryItem): string {
  const normalizedName = item.name.trim().toLowerCase();
  const matched = ITEM_EMOJIS.find(([keywords]) =>
    keywords.some((keyword) => normalizedName.includes(keyword)),
  );
  if (matched) return matched[1];

  switch (item.category) {
    case 'dairy':
      return '🥛';
    case 'meat':
      return '🥩';
    case 'produce':
      return '🥬';
    case 'bakery':
      return '🍞';
    case 'frozen':
      return '🧊';
    case 'beverage':
      return '🥤';
    case 'pantry_staple':
      return '🫙';
    default:
      return '🛒';
  }
}
