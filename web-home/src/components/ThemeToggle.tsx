import { Moon, Sun } from 'lucide-react';

type ThemeToggleProps = {
  isDark: boolean;
  onToggle: () => void;
};

export function ThemeToggle({ isDark, onToggle }: ThemeToggleProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className="flex h-10 w-10 items-center justify-center rounded-full bg-cream-light shadow-sm transition-all duration-300 hover:bg-cream-light/80 active:scale-95 dark:bg-surface-dark dark:shadow-card-dark dark:hover:bg-surface-dark/80"
    >
      {isDark ? (
        <Sun className="h-5 w-5 text-brass-light transition-colors duration-300" />
      ) : (
        <Moon className="h-5 w-5 text-teal-start transition-colors duration-300" />
      )}
    </button>
  );
}
