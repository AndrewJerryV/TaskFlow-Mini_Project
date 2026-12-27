import { withJiraRoute, ok, fail, camel, crows, snake, audit } from '@/lib/jira-server';
import { defaultPermissionScheme, DEFAULT_PROJECT_TEMPLATES } from '@/lib/jira-core';
import { createHash as nodeCreateHash } from 'crypto';

export const GET = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId, searchParams }, ) => {
    const action = searchParams.get('action');
    if (action === 'audit') {
      const query = projectId
        ? auth.supabase.from('jira_audit_logs').select('*').eq('project_id', projectId)
        : auth.supabase.from('jira_audit_logs').select('*');
      const { data, error } = await query.order('created_at', { ascending: false }).limit(200);
      return ok({ auditLogs: error ? [] : crows(data) });
    }
    const [schemes, levels, hooks, guests, tokens] = await Promise.all([
      projectId ? auth.supabase.from('jira_permission_schemes').select('*').or(`project_id.is.null,project_id.eq.${projectId}`) : auth.supabase.from('jira_permission_schemes').select('*'),
      projectId ? auth.supabase.from('jira_security_levels').select('*').eq('project_id', projectId) : auth.supabase.from('jira_security_levels').select('*'),
      projectId ? auth.supabase.from('jira_webhooks').select('*').eq('project_id', projectId) : auth.supabase.from('jira_webhooks').select('*'),
      auth.supabase.from('jira_service_requests').select('*').limit(0),
      auth.supabase.from('jira_mcp_tokens').select('id, user_id, name, token_hash, created_at, last_used_at').eq('user_id', auth.userId),
    ]);
    const graceful = (p: any, fb: unknown[]) => (p.error ? fb : crows(p.data));
    return ok({
      permissionSchemes: graceful(schemes, [defaultPermissionScheme()]),
      securityLevels: graceful(levels, []),
      webhooks: graceful(hooks, []),
      mcpTokens: graceful(tokens, []).map((t: any) => ({ ...t, tokenHash: t.tokenHash ? `${String(t.tokenHash).slice(0, 8)}…` : t.token_hash })),
      guests: graceful(guests, []),
      templates: DEFAULT_PROJECT_TEMPLATES,
      securitySettings: {
        sso: { provider: 'SAML 2.0', status: 'not_configured' },
        scim: { status: 'not_configured' },
        dataResidency: { region: 'us-east-1', pinned: false },
        compliance: ['SOC 2 Type II (self-attested)', 'ISO 27001 (self-attested)', 'GDPR ready'],
      },
    });
  });

export const POST = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId, body }) => {
    const entity = body.entity || 'permissionScheme';
    if (auth.role === 'Member' && entity !== 'guest') return fail('Admin access required', 403);

    if (entity === 'mcpToken') {
      const raw = `tfmcp_${nodeCreateHash('sha256').update(`${auth.userId}:${Date.now()}`).digest('hex').slice(0, 32)}`;
      const hash = nodeCreateHash('sha256').update(raw).digest('hex');
      const { data, error } = await auth.supabase.from('jira_mcp_tokens').insert({
        user_id: auth.userId, name: body.name || 'MCP token', token_hash: hash,
      }).select('id, name, created_at').single();
      if (error) return fail(error.message);
      await audit(auth, projectId, 'issue_mcp_token', 'JiraMcpToken', data.id, { name: body.name });
      return ok({ token: raw, record: camel(data) }, 201);
    }

    if (entity === 'securitySettings') {
      await audit(auth, projectId, 'update_security_settings', 'SecuritySettings', null, body);
      return ok({ ok: true, settings: body });
    }

    if (entity === 'guest') {
      const email = body.email;
      if (!email) return fail('email is required');
      const guestInsert = await auth.supabase.from('jira_service_requests').insert({
        project_id: projectId, task_id: crypto.randomUUID(), customer_email: email,
        queue: 'Guests', request_type: 'service_request', sla_minutes: 0, due_at: new Date().toISOString(), status: 'closed',
      }).select().single().then(
        (res: any) => res,
        () => ({ data: null, error: { message: 'guest storage unavailable' } })
      );
      const { data, error } = guestInsert;
      if (error) return fail(error.message);
      await audit(auth, projectId, 'invite_guest', 'Guest', data?.id, { email });
      return ok({ guest: camel(data) }, 201);
    }

    const table = entity === 'permissionScheme' ? 'jira_permission_schemes'
      : entity === 'securityLevel' ? 'jira_security_levels'
      : entity === 'webhook' ? 'jira_webhooks' : null;
    if (!table) return fail(`Unknown entity: ${entity}`);

    if (body.action === 'delete') {
      const { error } = await auth.supabase.from(table).delete().eq('id', body.id);
      if (error) return fail(error.message);
      await audit(auth, projectId, `delete_${entity}`, entity, body.id, {});
      return ok({ ok: true });
    }

    const insert: Record<string, any> = { ...snake(body) };
    delete insert.entity;
    delete insert.action;
    delete insert.id;
    if (entity === 'permissionScheme') insert.project_id = insert.project_id ?? projectId ?? null;
    if (entity === 'securityLevel') insert.project_id = projectId;
    if (entity === 'webhook') {
      insert.project_id = projectId;
      if (!insert.secret) insert.secret = nodeCreateHash('sha256').update(`${projectId}:${Date.now()}`).digest('hex').slice(0, 24);
    }
    const { data, error } = await auth.supabase.from(table).insert(insert).select().single();
    if (error) return fail(error.message);
    await audit(auth, projectId, `create_${entity}`, entity, data.id, { name: body.name });
    return ok({ item: camel(data) }, 201);
  });

export const PATCH = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId, body }) => {
    const entity = body.entity || 'permissionScheme';
    const table = entity === 'permissionScheme' ? 'jira_permission_schemes'
      : entity === 'securityLevel' ? 'jira_security_levels'
      : entity === 'webhook' ? 'jira_webhooks' : null;
    if (!table || !body.id) return fail('entity and id are required');
    if (auth.role === 'Member') return fail('Admin access required', 403);
    const patch = snake(body);
    delete patch.entity;
    delete patch.id;
    const { data, error } = await auth.supabase.from(table).update(patch).eq('id', body.id).select().single();
    if (error) return fail(error.message);
    await audit(auth, projectId, `update_${entity}`, entity, body.id, {});
    return ok({ item: camel(data) });
  });

export const DELETE = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId, body, searchParams }) => {
    const entity = body.entity || searchParams.get('entity') || 'permissionScheme';
    const id = body.id || searchParams.get('id');
    if (!id) return fail('id is required');
    if (auth.role === 'Member') return fail('Admin access required', 403);
    const table = entity === 'permissionScheme' ? 'jira_permission_schemes'
      : entity === 'securityLevel' ? 'jira_security_levels'
      : entity === 'webhook' ? 'jira_webhooks'
      : entity === 'mcpToken' ? 'jira_mcp_tokens' : null;
    if (!table) return fail(`Unknown entity: ${entity}`);
    const { error } = await auth.supabase.from(table).delete().eq('id', id);
    if (error) return fail(error.message);
    await audit(auth, projectId, `delete_${entity}`, entity, id, {});
    return ok({ ok: true });
  });
