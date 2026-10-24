-- One pantry row per user and normalized product name.
-- Names are trimmed, lowercased, and internal whitespace is collapsed, matching
-- pantryNameKey. Duplicates then fold into the oldest row (created_at, then id):
-- convertible units (g/kg, ml/l, or the same unit) are summed onto that row;
-- every other pair keeps the oldest quantity and unit. The unique index is
-- created only after that merge, so existing "Milk" / "milk" pairs do not abort it.

lock table public.pantry_items in share row exclusive mode;

update public.pantry_items
set name = lower(regexp_replace(btrim(name), '\s+', ' ', 'g'))
where name is distinct from lower(regexp_replace(btrim(name), '\s+', ' ', 'g'));

do $$
declare
  grp record;
  keeper public.pantry_items%rowtype;
  extra public.pantry_items%rowtype;
  merged_qty numeric;
  merged_unit text;
  left_unit text;
  right_unit text;
  left_scale numeric;
  right_scale numeric;
  total numeric;
begin
  for grp in
    select user_id, name
    from public.pantry_items
    group by user_id, name
    having count(*) > 1
  loop
    select *
    into keeper
    from public.pantry_items
    where user_id = grp.user_id
      and name = grp.name
    order by created_at asc, id asc
    limit 1;

    for extra in
      select *
      from public.pantry_items
      where user_id = grp.user_id
        and name = grp.name
        and id <> keeper.id
      order by created_at asc, id asc
    loop
      merged_qty := keeper.quantity;
      merged_unit := keeper.unit;
      left_unit := nullif(lower(btrim(coalesce(keeper.unit, ''))), '');
      right_unit := nullif(lower(btrim(coalesce(extra.unit, ''))), '');
      left_scale := null;
      right_scale := null;

      if left_unit is not null
         and right_unit is not null
         and keeper.quantity is not null
         and extra.quantity is not null
      then
        if left_unit = right_unit then
          left_scale := 1;
          right_scale := 1;
        elsif left_unit in ('g', 'kg') and right_unit in ('g', 'kg') then
          left_scale := case when left_unit = 'kg' then 1000 else 1 end;
          right_scale := case when right_unit = 'kg' then 1000 else 1 end;
        elsif left_unit in ('ml', 'l') and right_unit in ('ml', 'l') then
          left_scale := case when left_unit = 'l' then 1000 else 1 end;
          right_scale := case when right_unit = 'l' then 1000 else 1 end;
        end if;

        if left_scale is not null and right_scale is not null then
          total := keeper.quantity * left_scale + extra.quantity * right_scale;
          merged_qty := round(total / left_scale, 3);
          merged_unit := keeper.unit;
        end if;
      end if;

      keeper.quantity := merged_qty;
      keeper.unit := merged_unit;
    end loop;

    update public.pantry_items
    set quantity = keeper.quantity,
        unit = keeper.unit
    where id = keeper.id;

    delete from public.pantry_items
    where user_id = grp.user_id
      and name = grp.name
      and id <> keeper.id;
  end loop;
end $$;

create unique index pantry_items_user_lower_name_idx
  on public.pantry_items (user_id, lower(name));
