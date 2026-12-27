import { NextResponse } from 'next/server';
import { authenticateRequest, isManagerOrAbove, isAdmin, type AuthContext } from '@/lib/server-auth';
import { writeAuditLog } from '@/lib/jira-core';

export interface JiraRouteContext {
  auth: AuthContext;
  projectId: string | null;
  body: Record<string, any>;
  searchParams: URLSearchParams;
}

export async function withJiraRoute(
  request: Request,
  handler: (ctx: JiraRouteContext) => Promise<Response>,
  options: { requireProject?: boolean; managerOnly?: boolean; adminOnly?: boolean } = {}
): Promise<Response> {
  try {
    const auth = await authenticateRequest(request);
    if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (options.adminOnly && !isAdmin(auth)) return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    if (options.managerOnly && !isManagerOrAbove(auth)) return NextResponse.json({ error: 'Manager access required' }, { status: 403 });

    const url = new URL(request.url);
    const projectId = url.searchParams.get('projectId');
    if (options.requireProject && !projectId) {
      return NextResponse.json({ error: 'projectId is required' }, { status: 400 });
    }
    if (projectId && !isAdmin(auth)) {
      const { data: membership } = await auth.supabase
        .from('project_members')
        .select('user_id')
        .eq('project_id', projectId)
        .eq('user_id', auth.userId)
        .maybeSingle();
      if (!membership) return NextResponse.json({ error: 'Access denied: not a project member' }, { status: 403 });
    }
    const body = request.method === 'GET' || request.method === 'DELETE'
      ? {}
      : await request.json().catch(() => ({}));

    return await handler({ auth, projectId, body, searchParams: url.searchParams });
  } catch (error) {
    console.error('[Jira API]', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    );
  }
}

export function ok(data: unknown, status = 200): Response {
  return NextResponse.json(data, { status });
}

export function fail(message: string, status = 400): Response {
  return NextResponse.json({ error: message }, { status });
}

export function camel(row: Record<string, any> | null | undefined): any {
  if (!row) return null;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(row)) {
    const key = k.replace(/_([a-z0-9])/g, (_, c) => String(c).toUpperCase());
    out[key] = typeof v === 'string' && (v.trim().startsWith('{') || v.trim().startsWith('['))
      ? safeParse(v) : v;
  }
  return out;
}

export function crows(rows: any[] | null | undefined): any[] {
  return (rows || []).map((r) => camel(r));
}

export function snake(obj: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    const key = k.replace(/[A-Z]/g, (m) => '_' + m.toLowerCase());
    out[key] = typeof v === 'object' && v !== null && !Array.isArray(v) ? JSON.stringify(v) : v;
  }
  return out;
}

function safeParse(v: string): unknown {
  try { return JSON.parse(v); } catch { return v; }
}

export async function audit(
  auth: AuthContext,
  projectId: string | null,
  action: string,
  entityType: string,
  entityId: string | null,
  details: Record<string, unknown> = {}
) {
  try {
    await writeAuditLog(auth.supabase, {
      projectId,
      actorId: auth.userId,
      action,
      entityType,
      entityId,
      details,
    });
  } catch (e) {
    console.warn('[Jira audit] failed:', e);
  }
}
