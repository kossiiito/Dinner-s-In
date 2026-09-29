import { useCallback, useState } from 'react';
import { BottomNav, type NavTab } from './components/BottomNav';
import { Header } from './components/Header';
import { HeroCard } from './components/HeroCard';
import { PantryCard } from './components/PantryCard';
import { PremiumCTA } from './components/PremiumCTA';
import { QuickAddSection } from './components/QuickAddSection';
import { useTheme } from './hooks/useTheme';

function App() {
  const { isDark, toggleTheme } = useTheme();
  const [selectedChips, setSelectedChips] = useState<Set<string>>(new Set());
  const [activeTab, setActiveTab] = useState<NavTab>('home');

  const handleToggleChip = useCallback((id: string) => {
    setSelectedChips((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
    console.log(`Quick Add toggled: ${id}`);
  }, []);

  const handleSeeSuggestions = useCallback(() => {
    console.log('See Suggestions clicked');
  }, []);

  const handlePantryAdd = useCallback(() => {
    console.log('Pantry + clicked');
  }, []);

  const handlePremium = useCallback(() => {
    console.log('Explore Premium Plans clicked');
  }, []);

  const handleTabChange = useCallback((tab: NavTab) => {
    setActiveTab(tab);
    console.log(`Nav tab: ${tab}`);
  }, []);

  return (
    <div className="min-h-screen bg-page-light transition-colors duration-300 dark:bg-page-dark">
      <main className="mx-auto max-w-md px-5 pb-28 pt-6">
        <Header isDark={isDark} onToggleTheme={toggleTheme} />

        <div className="mt-4 space-y-5">
          <HeroCard onSeeSuggestions={handleSeeSuggestions} />
          <PantryCard onAdd={handlePantryAdd} />
          <QuickAddSection
            selectedIds={selectedChips}
            onToggle={handleToggleChip}
          />
          <PremiumCTA onExplore={handlePremium} />
        </div>
      </main>

      <BottomNav activeTab={activeTab} onTabChange={handleTabChange} />
    </div>
  );
}

export default App;
