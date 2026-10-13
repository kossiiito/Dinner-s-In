-- One shopping row per user and normalized item name.
-- name_key stores lower(trim(name)). PostgREST upsert on_conflict accepts
-- columns, not index expressions, so the unique index targets name_key.

delete from public.shopping_items
where id in (
  select id
  from (
    select
      id,
      row_number() over (
        partition by user_id, lower(trim(name))
        order by created_at asc, id asc
      ) as rn
    from public.shopping_items
  ) ranked
  where rn > 1
);

alter table public.shopping_items
  add column if not exists name_key text generated always as (lower(trim(name))) stored;

create unique index if not exists shopping_list_user_item_idx
  on public.shopping_items (user_id, name_key);
