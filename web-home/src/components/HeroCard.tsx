import { Sparkles } from 'lucide-react';

type HeroCardProps = {
  onSeeSuggestions: () => void;
};

export function HeroCard({ onSeeSuggestions }: HeroCardProps) {
  return (
    <section className="relative overflow-hidden rounded-4xl bg-teal-gradient p-6 shadow-hero transition-all duration-300 dark:shadow-hero-dark">
      <span className="bg-silver-badge absolute right-4 top-4 rounded-full px-3 py-1 text-xs font-semibold text-ink-light shadow-sm transition-colors duration-300 dark:text-ink-dark">
        Free
      </span>

      <div className="mt-4 space-y-3">
        <h2 className="max-w-[85%] text-2xl font-bold leading-tight text-white">
          What to cook today?
        </h2>
        <p className="max-w-[92%] text-sm leading-relaxed text-white/90">
          Turn ingredients into fast, delicious meals. Premium unlocks infinite,
          curated AI recipe ideas.
        </p>
      </div>

      <button
        type="button"
        onClick={onSeeSuggestions}
        className="mt-6 flex w-full items-center justify-center gap-2 rounded-full bg-brass-gradient px-6 py-3.5 text-sm font-semibold text-white shadow-md transition-all duration-300 hover:brightness-105 active:scale-[0.98]"
      >
        <Sparkles className="h-4 w-4" strokeWidth={2} />
        See Suggestions
      </button>
    </section>
  );
}
