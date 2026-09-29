import type { ComponentType } from 'react';

type ChipButtonProps = {
  label: string;
  icon: ComponentType<{ className?: string }>;
  selected: boolean;
  onToggle: () => void;
};

export function ChipButton({
  label,
  icon: Icon,
  selected,
  onToggle,
}: ChipButtonProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={selected}
      className={`chip-border flex w-full items-center justify-between rounded-full px-4 py-3 transition-all duration-300 ${
        selected
          ? 'bg-teal-start/15 ring-2 ring-teal-start/40 dark:bg-teal-start/25 dark:ring-teal-end/50'
          : 'bg-cream-light hover:bg-cream-light/70 dark:bg-cream-dark dark:hover:bg-cream-dark/80'
      }`}
    >
      <span
        className={`text-sm font-medium transition-colors duration-300 ${
          selected
            ? 'text-teal-start dark:text-teal-end'
            : 'text-ink-light dark:text-ink-dark'
        }`}
      >
        {label}
      </span>
      <Icon
        className={`h-5 w-5 transition-colors duration-300 ${
          selected
            ? 'text-teal-start dark:text-teal-end'
            : 'text-[#8B7355] dark:text-muted-dark'
        }`}
      />
    </button>
  );
}
