import { resolveClientEnvValues, getCachedDeviceEnvValues } from '@/lib/device-env-vault';
import { isDemoMode, handleDemoApiRequest } from '@/lib/demo-db';
import { getSupabase } from '@/lib/supabase';

export async function apiFetch(input: RequestInfo, init?: RequestInit) {
  if (isDemoMode()) {
    const url = typeof input === 'string' ? input : (input as Request).url;
    const method = (init?.method || (typeof input !== 'string' ? (input as Request).method : 'GET') || 'GET').toUpperCase();
    try {
      const mockResult = await handleDemoApiRequest(url, init);
      if (mockResult !== null) {
        return new Response(JSON.stringify(mockResult), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
    } catch (e) {
      console.error('Error handling mock API request:', e);
    }
    // Never let demo traffic leak to the real backend — return a clear
    // "not mocked" error instead of performing a live network request.
    console.warn(`[DemoMode] No mock handler for ${method} ${url}`);
    return new Response(
      JSON.stringify({ error: 'This action is not available in demo mode.' }),
      { status: 501, headers: { 'Content-Type': 'application/json' } }
    );
  }

  const origHeaders = new Headers(init?.headers as HeadersInit || {});

  const env = resolveClientEnvValues();
  const cached = getCachedDeviceEnvValues();

  const supabaseUrl = env.SUPABASE_URL || cached?.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const supabaseAnon = env.SUPABASE_ANON_KEY || env.SUPABASE_ACCESS_TOKEN || cached?.SUPABASE_ANON_KEY || cached?.SUPABASE_ACCESS_TOKEN || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

  if (supabaseUrl && supabaseAnon) {
    origHeaders.set('x-supabase-url', supabaseUrl);
    origHeaders.set('x-supabase-anon-key', supabaseAnon);
  }

  // Attach the caller's Supabase JWT so API routes can verify identity server-side
  if (!origHeaders.has('Authorization')) {
    try {
      const { data } = await getSupabase().auth.getSession();
      const token = data.session?.access_token;
      if (token) {
        origHeaders.set('Authorization', `Bearer ${token}`);
      }
    } catch {
      // Not signed in yet — routes will reject unauthenticated calls
    }
  }

  const merged: RequestInit = { ...(init || {}), headers: origHeaders };
  return fetch(input, merged);
}
