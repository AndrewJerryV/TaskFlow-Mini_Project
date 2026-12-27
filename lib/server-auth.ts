import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { resolveTenantConfig } from './server-supabase-helper';

export interface AuthContext {
  /** Verified user id — always derived from the JWT, never from the request body/query. */
  userId: string;
  role: string;
  name: string;
  email: string;
  /** Supabase client scoped to the authenticated user (sends their JWT, so RLS applies). */
  supabase: SupabaseClient;
}

function extractBearerToken(request: Request): string | null {
  const authHeader = request.headers.get('authorization');
  if (authHeader) {
    const [scheme, ...rest] = authHeader.trim().split(/\s+/);
    if (scheme?.toLowerCase() === 'bearer' && rest.length > 0) {
      return rest.join(' ').trim();
    }
  }
  // Fallback: cookie set by the browser session
  const cookieHeader = request.headers.get('cookie');
  if (cookieHeader) {
    for (const part of cookieHeader.split(';')) {
      const entry = part.trim();
      const idx = entry.indexOf('=');
      if (idx === -1) continue;
      if (entry.slice(0, idx).trim() === 'sb-access-token') {
        try {
          return decodeURIComponent(entry.slice(idx + 1).trim());
        } catch {
          return entry.slice(idx + 1).trim();
        }
      }
    }
  }
  return null;
}

/**
 * Verifies the caller's Supabase JWT against the tenant project and loads
 * their profile. Identity is derived exclusively from the verified token.
 * Returns null when the caller is not (or no longer) authenticated.
 */
export async function authenticateRequest(request: Request): Promise<AuthContext | null> {
  const config = resolveTenantConfig(request);
  if (!config) return null;

  const token = extractBearerToken(request);
  if (!token) return null;

  const verifyClient = createClient(config.url, config.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  const { data, error } = await verifyClient.auth.getUser(token);
  if (error || !data?.user?.id) return null;

  const supabase = createClient(config.url, config.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data: profile, error: profileErr } = await supabase
    .from('users')
    .select('id, name, role, email')
    .eq('id', data.user.id)
    .maybeSingle();

  if (profileErr || !profile?.id) return null;

  return {
    userId: profile.id,
    role: profile.role,
    name: profile.name,
    email: profile.email,
    supabase,
  };
}

export function isAdmin(auth: AuthContext | null): boolean {
  return auth?.role === 'Admin';
}

export function isManagerOrAbove(auth: AuthContext | null): boolean {
  return auth?.role === 'Admin' || auth?.role === 'Manager';
}
