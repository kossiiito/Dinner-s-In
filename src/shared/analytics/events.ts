/**
 * Product events the app sends to `track_events`. Mirrors the server allowlist in
 * supabase/migrations/20261125120000_analytics_ingest.sql: change both together.
 *
 * Props are enums, booleans and counts only. Never add free text, names, titles,
 * ingredients, allergens, diets, pantry contents or nutrition values here: the
 * server rejects any prop it does not declare.
 */
type NoProps = Record<string, never>;
type Plan = 'monthly' | 'yearly';

export type AnalyticsEvent =
  | { name: 'app_open'; props: NoProps }
  | { name: 'recipe_generated'; props: { source: 'ai' | 'pool' | 'cache' } }
  | { name: 'cooking_started'; props: NoProps }
  | { name: 'cook_mode_completed'; props: NoProps }
  | { name: 'pantry_item_added'; props: { count: number; via: 'manual' | 'receipt' } }
  | { name: 'receipt_scanned'; props: { success: boolean } }
  | { name: 'paywall_view'; props: NoProps }
  | { name: 'subscribe_started'; props: { plan: Plan } }
  | { name: 'subscribe_success'; props: { plan: Plan } }
  | { name: 'subscribe_failed'; props: { plan: Plan } }
  | { name: 'dinner_share_created'; props: NoProps }
  | { name: 'dinner_share_joined'; props: NoProps };

export type AnalyticsEventName = AnalyticsEvent['name'];
