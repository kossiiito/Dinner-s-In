-- Preserve the complete recipe as it was when a user saved it.
-- The nullable column keeps existing favorites readable through the recipes
-- relation while new saves no longer depend on mutable global cache content.
alter table public.favorites
  add column if not exists recipe_snapshot jsonb;

update public.favorites as favorites
set recipe_snapshot = recipes.body_json
from public.recipes as recipes
where favorites.recipe_id = recipes.id
  and favorites.recipe_snapshot is null;

comment on column public.favorites.recipe_snapshot is
  'Immutable recipe payload saved with the favorite, including ingredients, steps, and nutrition.';
