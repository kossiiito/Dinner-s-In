-- Allow a nutrition profile to omit sex. The client treats 'unspecified'
-- as the midpoint of the male and female Mifflin-St Jeor constants.

alter table public.nutrition_profiles
  drop constraint nutrition_profiles_sex_check;

alter table public.nutrition_profiles
  add constraint nutrition_profiles_sex_check
  check (sex in ('male', 'female', 'unspecified'));
