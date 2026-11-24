/**
 * RevenueCat webhook entry point. Callers must send
 * Authorization: Bearer REVENUECAT_WEBHOOK_SECRET. See handler.ts for the flow.
 */
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'jsr:@supabase/supabase-js@2';

import { handleWebhook } from './handler.ts';
import { createSubscriptionStore } from './store.ts';

Deno.serve((req) =>
  handleWebhook(req, {
    secret: Deno.env.get('REVENUECAT_WEBHOOK_SECRET'),
    openStore: () => {
      const supabaseUrl = Deno.env.get('SUPABASE_URL');
      const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
      if (!supabaseUrl || !serviceRoleKey) return null;
      return createSubscriptionStore(createClient(supabaseUrl, serviceRoleKey));
    },
  })
);
