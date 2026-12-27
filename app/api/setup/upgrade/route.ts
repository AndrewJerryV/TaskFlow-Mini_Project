import { NextResponse } from 'next/server';
import { guardSetupRequest, getErrorMessage, runManagementQuery } from '@/lib/setup-guard';
import { JIRA_SCHEMA_SQL } from '@/lib/jira-schema';

/** Idempotent upgrade for existing Supabase projects: adds Jira parity tables/columns. */
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({})) as {
      supabaseUrl?: string;
      accessToken?: string;
      setupSecret?: string;
    };
    const guard = guardSetupRequest(request, body);
    if (!guard.ok) return guard.response;

    const result = await runManagementQuery(guard.projectRef, guard.accessToken, JIRA_SCHEMA_SQL, false);
    if (!result.ok) {
      return NextResponse.json({ ok: false, error: result.message || 'Upgrade failed' }, { status: result.status });
    }
    return NextResponse.json({ ok: true, message: 'Jira parity schema applied successfully.' });
  } catch (error) {
    return NextResponse.json({ ok: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
