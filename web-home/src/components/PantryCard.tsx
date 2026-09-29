import { Plus } from 'lucide-react';
import { PantryIcon } from '../icons/PantryIcon';

type PantryCardProps = {
  onAdd: () => void;
};

export function PantryCard({ onAdd }: PantryCardProps) {
  return (
    <section className="flex items-center gap-4 rounded-3xl bg-surface-light p-4 shadow-card transition-all duration-300 dark:bg-surface-dark dark:shadow-card-dark">
      <div className="flex-shrink-0">
        <PantryIcon />
      </div>

      <div className="min-w-0 flex-1">
        <h3 className="text-base font-bold text-ink-light transition-colors duration-300 dark:text-ink-dark">
          In Your Pantry
        </h3>
        <p className="text-sm text-muted-light transition-colors duration-300 dark:text-muted-dark">
          5 Ingredients
        </p>
      </div>

      <button
        type="button"
        onClick={onAdd}
        aria-label="Add ingredient to pantry"
        className="metallic-rim flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full transition-all duration-300 hover:scale-105 active:scale-95"
      >
        <Plus
          className="h-5 w-5 text-ink-light transition-colors duration-300 dark:text-ink-dark"
          strokeWidth={2.5}
        />
      </button>
    </section>
  );
}
