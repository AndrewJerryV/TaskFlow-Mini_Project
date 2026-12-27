import { createClient, type SupabaseClient } from '@supabase/supabase-js';

type ReqLike = { headers?: { get: (name: string) => string | null } } | { headers?: Headers } | undefined;

export interface TenantConfig {
  url: string;
  anonKey: string;
}

function getHeader(req: ReqLike, name: string): string | null {
  if (!req || !req.headers) return null;
  const h = req.headers as { get: (n: string) => string | null };
  try {
    return h.get(name);
  } catch {
    return null;
  }
}

function getCookie(req: ReqLike, name: string): string | null {
  const cookieHeader = getHeader(req, 'cookie');
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const entry = part.trim();
    const idx = entry.indexOf('=');
    if (idx === -1) continue;
    const key = entry.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(entry.slice(idx + 1).trim());
    }
  }
  return null;
}

function isAllowedSupabaseUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    const isLocal =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.endsWith('.localhost');
    // Only https for remote hosts; plain http allowed for local dev only
    if (parsed.protocol === 'http:' && !isLocal) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolves the Supabase project a request belongs to ("bring your own Supabase").
 * Order: per-request headers (sent by apiFetch) -> cookies -> environment.
 * Client-supplied URLs are strictly validated to prevent SSRF.
 */
export function resolveTenantConfig(req?: ReqLike): TenantConfig | null {
  const candidates: Array<{ url: string | null; key: string | null }> = [
    {
      url: getHeader(req, 'x-supabase-url'),
      key: getHeader(req, 'x-supabase-anon-key'),
    },
    {
      url: getCookie(req, 'sb_url'),
      key: getCookie(req, 'sb_anon_key'),
    },
    {
      url: process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || null,
      key: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || null,
    },
  ];

  for (const candidate of candidates) {
    const url = candidate.url?.trim();
    const key = candidate.key?.trim();
    if (!url || !key) continue;
    if (!isAllowedSupabaseUrl(url)) continue;
    return { url, anonKey: key };
  }

  return null;
}

function createTenantClient(config: TenantConfig): SupabaseClient {
  return createClient(config.url, config.anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

/**
 * Returns an anon-key client for the request's tenant project.
 * NOTE: this client carries NO user identity. Use authenticateRequest()
 * (lib/server-auth.ts) for anything that needs identity or authorization.
 * Never fall back to the service-role key here: silent privilege escalation.
 */
export function getSupabaseForRequest(req?: ReqLike): SupabaseClient {
  const config = resolveTenantConfig(req);
  if (!config) {
    throw new Error(
      'Missing SUPABASE configuration on server. Provide NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY or send tenant keys in request headers.'
    );
  }
  return createTenantClient(config);
}
