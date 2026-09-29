import { Crown } from 'lucide-react';

type PremiumCTAProps = {
  onExplore: () => void;
};

export function PremiumCTA({ onExplore }: PremiumCTAProps) {
  return (
    <button
      type="button"
      onClick={onExplore}
      className="flex w-full items-center justify-center gap-2.5 rounded-3xl bg-brass-gradient-subtle px-6 py-4 shadow-sm transition-all duration-300 hover:brightness-105 active:scale-[0.98]"
    >
      <Crown
        className="h-5 w-5 text-brass-text transition-colors duration-300 dark:text-brass-light"
        strokeWidth={1.75}
      />
      <span className="text-sm font-bold text-brass-text transition-colors duration-300 dark:text-brass-light">
        Explore Premium Plans
      </span>
    </button>
  );
}
