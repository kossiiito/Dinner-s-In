/**
 * RevenueCat webhook → mirror subscription state in `subscriptions` table.
 */
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'jsr:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

type RcEventType =
  | 'INITIAL_PURCHASE'
  | 'RENEWAL'
  | 'CANCELLATION'
  | 'EXPIRATION'
  | string;

type RcWebhookBody = {
  event?: {
    type?: RcEventType;
    app_user_id?: string;
    product_id?: string;
    expiration_at_ms?: number | null;
    store?: string;
  };
};

function mapStatus(eventType: RcEventType): string {
  switch (eventType) {
    case 'INITIAL_PURCHASE':
    case 'RENEWAL':
      return 'active';
    case 'CANCELLATION':
      return 'grace';
    case 'EXPIRATION':
      return 'expired';
    default:
      return 'unknown';
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const secret = Deno.env.get('REVENUECAT_WEBHOOK_SECRET');
  const authHeader = req.headers.get('Authorization');

  if (!secret || authHeader !== `Bearer ${secret}`) {
    return new Response(JSON.stringify({ error: 'unauthorized' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const body = (await req.json()) as RcWebhookBody;
    const event = body.event;
    if (!event?.app_user_id || !event.type) {
      return new Response(JSON.stringify({ error: 'invalid_payload' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const handled: RcEventType[] = ['INITIAL_PURCHASE', 'RENEWAL', 'CANCELLATION', 'EXPIRATION'];
    if (!handled.includes(event.type)) {
      return new Response(JSON.stringify({ ok: true, skipped: event.type }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(supabaseUrl, serviceRoleKey);

    const userId = event.app_user_id;
    const status = mapStatus(event.type);
    const expiresAt =
      event.expiration_at_ms != null ? new Date(event.expiration_at_ms).toISOString() : null;

    const { data: existing } = await admin
      .from('subscriptions')
      .select('id')
      .eq('user_id', userId)
      .eq('provider', 'revenuecat')
      .maybeSingle();

    const row = {
      user_id: userId,
      provider: 'revenuecat',
      status,
      product_id: event.product_id ?? null,
      expires_at: expiresAt,
      metadata: { event_type: event.type, store: event.store ?? null },
      updated_at: new Date().toISOString(),
    };

    if (existing?.id) {
      const { error } = await admin.from('subscriptions').update(row).eq('id', existing.id);
      if (error) throw error;
    } else {
      const { error } = await admin.from('subscriptions').insert(row);
      if (error) throw error;
    }

    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'webhook_error';
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
