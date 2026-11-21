-- Read-only. Pool-decision share by pantry mode and the tier recorded on the row.
-- Latency percentiles cover every decision in the group.

select
  pantry_mode,
  plan_tier,
  count(*) filter (where decision = 'pool')::numeric / nullif(count(*), 0) as pool_share,
  percentile_cont(0.5) within group (order by latency_ms) as latency_p50_ms,
  percentile_cont(0.95) within group (order by latency_ms) as latency_p95_ms
from public.pool_shadow_decisions
group by pantry_mode, plan_tier
order by pantry_mode, plan_tier;
