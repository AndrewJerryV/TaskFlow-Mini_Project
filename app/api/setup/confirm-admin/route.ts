import { NextResponse } from 'next/server';
import {
  guardSetupRequest,
  sanitizeSqlLiteral,
  assertValidUuid,
  getErrorMessage,
  runManagementQuery,
} from '@/lib/setup-guard';

export async function POST(request: Request) {
  try {
    const body = await request.json() as {
      supabaseUrl?: string;
      accessToken?: string;
      userId?: string;
      email?: string;
      setupSecret?: string;
    };

    const guard = guardSetupRequest(request, body);
    if (!guard.ok) return guard.response;

    const userId = body.userId?.trim() ?? '';
    const email = body.email?.trim().toLowerCase() ?? '';

    let safeUserId: string;
    let safeEmail: string;
    try {
      safeUserId = assertValidUuid(userId);
      safeEmail = sanitizeSqlLiteral(email, 254);
    } catch (err) {
      return NextResponse.json(
        { ok: false, error: err instanceof Error ? err.message : 'Invalid input.' },
        { status: 400 }
      );
    }

    // Only allow confirming email for an account that is ALREADY an Admin in
    // public.users (created by the one-time bootstrap). This prevents using
    // this endpoint to promote or take over arbitrary accounts.
    const check = await runManagementQuery(
      guard.projectRef,
      guard.accessToken,
      `select 1 as is_admin from public.users where id = '${safeUserId}'::uuid and lower(email) = '${safeEmail}' and role = 'Admin' limit 1;`,
      true
    );

    if (!check.ok) {
      return NextResponse.json({ ok: false, error: check.message }, { status: check.status });
    }

    const isAdminRow = Array.isArray(check.result?.result) && check.result.result.length > 0;
    if (!isAdminRow) {
      return NextResponse.json(
        { ok: false, error: 'No matching admin account found to confirm.' },
        { status: 403 }
      );
    }

    const sql = `
      update auth.users
      set
        email_confirmed_at = coalesce(email_confirmed_at, now()),
        updated_at = now()
      where id = '${safeUserId}'::uuid
        and lower(email) = '${safeEmail}';
    `;

    const result = await runManagementQuery(guard.projectRef, guard.accessToken, sql, false);

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.message || 'Supabase could not confirm the admin email.' },
        { status: result.status }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: getErrorMessage(error) },
      { status: 500 }
    );
  }
}
