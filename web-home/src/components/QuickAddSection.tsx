import { Ellipsis } from 'lucide-react';
import type { ComponentType } from 'react';
import {
  CheeseIcon,
  ChickenIcon,
  EggIcon,
  OnionIcon,
  RiceIcon,
  TomatoIcon,
} from '../icons/FoodIcons';
import { ChipButton } from './ChipButton';

type QuickAddItem = {
  id: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
};

const QUICK_ADD_ITEMS: QuickAddItem[] = [
  { id: 'eggs', label: 'Eggs', icon: EggIcon },
  { id: 'tomatoes', label: 'Tomatoes', icon: TomatoIcon },
  { id: 'onion', label: 'Onion', icon: OnionIcon },
  { id: 'cheese', label: 'Cheese', icon: CheeseIcon },
  { id: 'chicken', label: 'Chicken', icon: ChickenIcon },
  { id: 'rice', label: 'Rice', icon: RiceIcon },
  { id: 'more', label: 'More...', icon: Ellipsis },
];

type QuickAddSectionProps = {
  selectedIds: Set<string>;
  onToggle: (id: string) => void;
};

export function QuickAddSection({
  selectedIds,
  onToggle,
}: QuickAddSectionProps) {
  return (
    <section className="space-y-4">
      <h2 className="text-lg font-bold text-ink-light transition-colors duration-300 dark:text-ink-dark">
        Quick Add
      </h2>

      <div className="grid grid-cols-2 gap-3">
        {QUICK_ADD_ITEMS.map((item) => (
          <ChipButton
            key={item.id}
            label={item.label}
            icon={item.icon}
            selected={selectedIds.has(item.id)}
            onToggle={() => onToggle(item.id)}
          />
        ))}
      </div>
    </section>
  );
}
