import { NextResponse } from 'next/server';
import { timingSafeEqual, createHash } from 'crypto';

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Unknown setup error';
}

export function getProjectRef(supabaseUrl: string): string | null {
  try {
    const host = new URL(supabaseUrl).hostname;
    const [ref, ...rest] = host.split('.');
    if (!ref || rest.join('.') !== 'supabase.co') {
      return null;
    }
    return ref;
  } catch {
    return null;
  }
}

function secretsMatch(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

function originAllowed(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true; // non-browser clients (curl etc.) still need the secret below
  try {
    const originHost = new URL(origin).host;
    const requestHost = request.headers.get('host');
    return !!requestHost && originHost === requestHost;
  } catch {
    return false;
  }
}

export type SetupGuardResult =
  | { ok: true; projectRef: string; accessToken: string; hasBootstrapSecret: boolean }
  | { ok: false; response: NextResponse };

/**
 * Shared gate for the one-time /api/setup/* bootstrap endpoints.
 * - Rejects cross-origin requests (CSRF)
 * - Requires a valid *.supabase.co project URL and an sbp_ management token
 * - When SETUP_BOOTSTRAP_SECRET is configured, requires it via the
 *   `x-setup-secret` header or `setupSecret` body field (timing-safe compare)
 */
export function guardSetupRequest(
  request: Request,
  body: { supabaseUrl?: string; accessToken?: string; setupSecret?: string }
): SetupGuardResult {
  if (!originAllowed(request)) {
    return {
      ok: false,
      response: NextResponse.json({ ok: false, error: 'Cross-origin setup requests are not allowed.' }, { status: 403 }),
    };
  }

  const supabaseUrl = body.supabaseUrl?.trim() ?? '';
  const accessToken = body.accessToken?.trim() ?? '';
  const projectRef = supabaseUrl ? getProjectRef(supabaseUrl) : null;

  if (!supabaseUrl || !projectRef) {
    return {
      ok: false,
      response: NextResponse.json({ ok: false, error: 'Enter a valid Supabase project URL.' }, { status: 400 }),
    };
  }

  if (!accessToken.startsWith('sbp_')) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: 'Enter a valid Supabase access token (personal access tokens start with sbp_).' },
        { status: 400 }
      ),
    };
  }

  const requiredSecret = process.env.SETUP_BOOTSTRAP_SECRET?.trim();
  if (requiredSecret) {
    const provided = request.headers.get('x-setup-secret')?.trim() || body.setupSecret?.trim() || '';
    let matches = false;
    try {
      matches = provided.length > 0 && secretsMatch(requiredSecret, provided);
    } catch {
      matches = false;
    }
    if (!matches) {
      return {
        ok: false,
        response: NextResponse.json({ ok: false, error: 'Invalid or missing setup secret.' }, { status: 403 }),
      };
    }
  }

  return { ok: true, projectRef, accessToken, hasBootstrapSecret: !!requiredSecret };
}

/**
 * Escapes a value for interpolation into a SQL string literal.
 * Defense-in-depth: rejects control characters, backslashes and dollar-quote
 * sequences outright instead of trying to escape them.
 */
export function sanitizeSqlLiteral(value: string, maxLength = 200): string {
  if (value.length === 0 || value.length > maxLength) {
    throw new Error(`Value must be between 1 and ${maxLength} characters.`);
  }
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\\$]/.test(value)) {
    throw new Error('Value contains characters that are not allowed.');
  }
  return value.replaceAll("'", "''");
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function assertValidUuid(value: string): string {
  if (!UUID_RE.test(value)) {
    throw new Error('Invalid identifier.');
  }
  return value;
}

export async function runManagementQuery(
  projectRef: string,
  accessToken: string,
  query: string,
  readOnly: boolean
): Promise<{ ok: true; result: any } | { ok: false; status: number; message: string }> {
  const response = await fetch(`https://api.supabase.com/v1/projects/${projectRef}/database/query`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query, read_only: readOnly }),
  });

  const result = await response.json().catch(() => null);

  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      message: result?.message || result?.error || 'Supabase Management API request failed.',
    };
  }

  return { ok: true, result };
}

export { getErrorMessage };
