import { sampleMealRecipe } from '@/test/fixtures/mealRecipe';

type QueryResult = { data: unknown; error: { message: string } | null };

const emptyResult: QueryResult = { data: [], error: null };

let queryResult: QueryResult = emptyResult;

type AuthSessionResult = {
  data: { session: { access_token: string } | null };
  error: null;
};

export const supabaseAuth = {
  getSession: jest.fn(async (): Promise<AuthSessionResult> => ({ data: { session: null }, error: null })),
  getUser: jest.fn(async () => ({ data: { user: null }, error: null })),
  onAuthStateChange: jest.fn(() => ({
    data: { subscription: { unsubscribe: jest.fn() } },
  })),
  signInWithPassword: jest.fn(async () => ({ data: { session: null, user: null }, error: null })),
  signOut: jest.fn(async () => ({ error: null })),
};

type FunctionsInvokeResult = {
  data: unknown;
  error: { message: string; context?: unknown } | null;
};

export const functionsInvoke = jest.fn(
  async (name: string, _options?: { body?: Record<string, unknown>; headers?: Record<string, string> }): Promise<FunctionsInvokeResult> => {
    if (name === 'ai-meal-proxy') {
      return { data: sampleMealRecipe, error: null };
    }
    return { data: null, error: null };
  },
);

export const supabaseFrom = jest.fn((_table: string) => createQueryBuilder());
export const supabaseRpc = jest.fn(async (_fn?: string, _args?: Record<string, unknown>) => ({ data: null, error: null }));
export const createClient = jest.fn(() => supabaseClient);

export const supabaseClient = {
  auth: supabaseAuth,
  from: supabaseFrom,
  rpc: supabaseRpc,
  functions: { invoke: functionsInvoke },
};

function createQueryBuilder() {
  const builder = {
    select: () => builder,
    insert: () => builder,
    update: () => builder,
    upsert: () => builder,
    delete: () => builder,
    eq: () => builder,
    gte: () => builder,
    neq: () => builder,
    in: () => builder,
    order: () => builder,
    limit: () => builder,
    single: () => Promise.resolve(queryResult),
    maybeSingle: () => Promise.resolve(queryResult),
    then: (
      onFulfilled?: (value: QueryResult) => unknown,
      onRejected?: (reason: unknown) => unknown,
    ) => Promise.resolve(queryResult).then(onFulfilled, onRejected),
  };
  return builder;
}

export function setSupabaseQueryResult(result: QueryResult): void {
  queryResult = result;
}

export function resetSupabaseMock(): void {
  queryResult = emptyResult;
  supabaseAuth.getSession.mockReset();
  supabaseAuth.getSession.mockResolvedValue({ data: { session: null }, error: null });
  supabaseAuth.getUser.mockReset();
  supabaseAuth.getUser.mockResolvedValue({ data: { user: null }, error: null });
  supabaseAuth.signInWithPassword.mockClear();
  supabaseAuth.signOut.mockClear();
  functionsInvoke.mockReset();
  functionsInvoke.mockImplementation(async (name: string): Promise<FunctionsInvokeResult> => {
    if (name === 'ai-meal-proxy') {
      return { data: sampleMealRecipe, error: null };
    }
    return { data: null, error: null };
  });
  supabaseFrom.mockClear();
  supabaseRpc.mockClear();
  createClient.mockClear();
}
