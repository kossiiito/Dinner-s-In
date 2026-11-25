import type { AnalyticsEvent } from '../events';

const mockGetSession = jest.fn();
const mockRpc = jest.fn();

jest.mock('@/shared/api/supabase', () => ({
  getSupabase: () => ({ auth: { getSession: mockGetSession }, rpc: mockRpc }),
}));

import { sendAnalyticsBatch } from '../analytics';

const events: AnalyticsEvent[] = [{ name: 'paywall_view', props: {} }];

function sessionFor(userId: string | null) {
  mockGetSession.mockResolvedValue({ data: { session: userId ? { user: { id: userId } } : null } });
}

describe('sendAnalyticsBatch', () => {
  beforeEach(() => {
    mockGetSession.mockReset();
    mockRpc.mockReset();
  });

  it('sends the batch through track_events for the signed-in owner', async () => {
    sessionFor('user-a');
    mockRpc.mockResolvedValue({ data: 1, error: null });
    await sendAnalyticsBatch('user-a', events);
    expect(mockRpc).toHaveBeenCalledWith('track_events', { p_events: events });
  });

  it('drops the batch when the session already belongs to another account', async () => {
    sessionFor('user-b');
    await sendAnalyticsBatch('user-a', events);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('drops the batch when signed out', async () => {
    sessionFor(null);
    await sendAnalyticsBatch('user-a', events);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('rejects on a server error so the queue can retry once', async () => {
    sessionFor('user-a');
    mockRpc.mockResolvedValue({ data: null, error: { message: 'rate_limited' } });
    await expect(sendAnalyticsBatch('user-a', events)).rejects.toBeTruthy();
  });
});
