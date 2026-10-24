-- Public so the app can load a saved illustration by URL. The object path is a
-- random id under the recipe id, and the file is a plated-food picture only.
-- Clients have no insert, update, or delete policy; recipe-illustration uploads
-- with the service role.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'recipe-illustrations',
  'recipe-illustrations',
  true,
  5242880,
  array['image/jpeg']::text[]
)
on conflict (id) do nothing;
