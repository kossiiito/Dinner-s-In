import {
  CalendarDays,
  Home,
  Lightbulb,
  Menu,
  Package,
} from 'lucide-react';

export type NavTab = 'home' | 'pantry' | 'ideas' | 'plan' | 'more';

type NavItem = {
  id: NavTab;
  label: string;
  icon: typeof Home;
};

const NAV_ITEMS: NavItem[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'pantry', label: 'Pantry', icon: Package },
  { id: 'ideas', label: 'Ideas', icon: Lightbulb },
  { id: 'plan', label: 'Plan', icon: CalendarDays },
  { id: 'more', label: 'More', icon: Menu },
];

type BottomNavProps = {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
};

export function BottomNav({ activeTab, onTabChange }: BottomNavProps) {
  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 border-t border-black/5 bg-page-light/95 backdrop-blur-md transition-colors duration-300 dark:border-white/10 dark:bg-page-dark/95">
      <div className="mx-auto flex max-w-md items-center justify-around px-2 py-2">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const isActive = activeTab === id;

          return (
            <button
              key={id}
              type="button"
              onClick={() => onTabChange(id)}
              className="flex flex-1 flex-col items-center gap-0.5 py-1 transition-colors duration-300"
            >
              <span
                className={`flex h-9 w-9 items-center justify-center rounded-2xl transition-all duration-300 ${
                  isActive
                    ? 'bg-teal-glow dark:bg-teal-start/25'
                    : 'bg-transparent'
                }`}
              >
                <Icon
                  className={`h-5 w-5 transition-colors duration-300 ${
                    isActive
                      ? 'text-teal-start dark:text-teal-end'
                      : 'text-muted-light dark:text-muted-dark'
                  }`}
                  strokeWidth={1.75}
                />
              </span>
              <span
                className={`text-[11px] font-medium transition-colors duration-300 ${
                  isActive
                    ? 'font-semibold text-teal-start dark:text-teal-end'
                    : 'text-muted-light dark:text-muted-dark'
                }`}
              >
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
