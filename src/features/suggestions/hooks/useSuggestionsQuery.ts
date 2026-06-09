import { useQuery } from '@tanstack/react-query';

async function fetchStubSuggestions(): Promise<{ id: string; title: string; reason: string }[]> {
  await new Promise((r) => setTimeout(r, 400));
  return [
    { id: '1', title: 'Skillet shakshuka', reason: 'Uses eggs + canned tomatoes from typical pantry.' },
    { id: '2', title: 'Yogurt bowl + fruit', reason: 'Fast breakfast; pair with pantry staples.' },
  ];
}

export function useSuggestionsQuery() {
  return useQuery({
    queryKey: ['suggestions', 'stub'],
    queryFn: fetchStubSuggestions,
  });
}
