-- Clock for webhook ordering. updated_at cannot be that clock: the row
-- trigger sets it to now() on every write, so a late older event would still win.

alter table public.subscriptions
  add column if not exists last_event_at timestamptz;

comment on column public.subscriptions.last_event_at is
  'RevenueCat event_timestamp_ms of the last webhook applied to this row.';
