/** Freemium tier limits — must match Supabase edge function quotas exactly. */
export const PLAN_LIMITS = {
  free: {
    aiDaily: 5,
    aiMonthly: 60,
    receiptWeekly: 3,
    receiptMonthly: 10,
    familyProfiles: 1,
    familyFilteredMonthly: 15,
    dinnerShareMonthly: 2,
    illustrationMonthly: 4,
  },
  premium: {
    aiDaily: 40,
    aiMonthly: 600,
    receiptMonthly: 60,
    familyProfiles: null as null, // unlimited
    familyFilteredMonthly: null as null,
    dinnerShareMonthly: null as null,
    illustrationMonthly: 30,
  },
} as const;
