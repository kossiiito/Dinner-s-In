import { ThemeToggle } from './ThemeToggle';

type HeaderProps = {
  isDark: boolean;
  onToggleTheme: () => void;
};

export function Header({ isDark, onToggleTheme }: HeaderProps) {
  return (
    <header className="flex items-center justify-between px-1 py-2">
      <h1 className="text-2xl font-bold text-ink-light transition-colors duration-300 dark:text-ink-dark">
        Home
      </h1>
      <ThemeToggle isDark={isDark} onToggle={onToggleTheme} />
    </header>
  );
}
