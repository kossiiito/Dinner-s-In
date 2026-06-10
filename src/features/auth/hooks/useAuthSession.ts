import type { Session, User } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';

import { getSupabase } from '@/shared/api/supabase';

type AuthSessionState = {
  session: Session | null;
  user: User | null;
  userId: string | undefined;
  isLoading: boolean;
  signOut: () => Promise<void>;
};

export function useAuthSession(): AuthSessionState {
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const sb = getSupabase();

    void sb.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setIsLoading(false);
    });

    const {
      data: { subscription },
    } = sb.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setIsLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  const signOut = async () => {
    const sb = getSupabase();
    await sb.auth.signOut();
  };

  return {
    session,
    user: session?.user ?? null,
    userId: session?.user?.id,
    isLoading,
    signOut,
  };
}
