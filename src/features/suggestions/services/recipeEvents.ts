import * as Crypto from 'expo-crypto';

import { getSupabase } from '@/shared/api/supabase';

export const RECIPE_REPORT_REASONS = ['allergen', 'unsafe', 'wrong', 'offensive', 'other'] as const;
export type RecipeReportReason = (typeof RECIPE_REPORT_REASONS)[number];

export type RecipeInteractionEvent =
  | 'opened'
  | 'favorited'
  | 'started_cooking'
  | 'cooked'
  | 'skipped'
  | 'disliked'
  | 'reported';

export type RecipeEventInput = {
  poolRecipeId?: string | null;
  event: RecipeInteractionEvent;
  sessionId?: string | null;
  reportReason?: RecipeReportReason | null;
};

function isReportReason(value: string): value is RecipeReportReason {
  return (RECIPE_REPORT_REASONS as readonly string[]).includes(value);
}

function warnRecipeEventFailed(): void {
  if (__DEV__) console.warn('recipe_interaction_failed');
}

async function sendRecipeInteraction(input: {
  recipeId: string;
  event: RecipeInteractionEvent;
  clientEventId: string;
  sessionId: string | null;
  reportReason: RecipeReportReason | null;
}): Promise<void> {
  try {
    const sb = getSupabase();
    const { error } = await sb.rpc('record_recipe_interaction', {
      p_recipe_id: input.recipeId,
      p_event: input.event,
      p_client_event_id: input.clientEventId,
      p_session_id: input.sessionId,
      p_report_reason: input.reportReason,
    });
    if (error) warnRecipeEventFailed();
  } catch {
    warnRecipeEventFailed();
  }
}

/** Fire-and-forget. Recipes without a pool id never reach the server. */
export function recordRecipeInteraction(input: RecipeEventInput): void {
  const recipeId = typeof input.poolRecipeId === 'string' ? input.poolRecipeId.trim() : '';
  if (!recipeId) return;
  const reportReason = input.event === 'reported' ? input.reportReason ?? null : null;
  if (input.event === 'reported' && (reportReason == null || !isReportReason(reportReason))) return;
  const sessionId = typeof input.sessionId === 'string' && input.sessionId.trim() ? input.sessionId.trim() : null;
  void sendRecipeInteraction({
    recipeId,
    event: input.event,
    clientEventId: Crypto.randomUUID(),
    sessionId,
    reportReason,
  });
}
