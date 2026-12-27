import { withJiraRoute, ok, fail, camel, crows, snake, audit } from '@/lib/jira-server';
import { DEFAULT_ISSUE_TYPES, DEFAULT_RESOLUTIONS, hasPermission } from '@/lib/jira-core';

export const GET = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId }) => {
    const scope = projectId ? `project_id.is.null,project_id.eq.${projectId}` : 'project_id.is.null';
    const [issueTypes, customFields, securityLevels] = await Promise.all([
      auth.supabase.from('jira_issue_types').select('*').or(scope),
      auth.supabase.from('jira_custom_fields').select('*').or(scope),
      projectId
        ? auth.supabase.from('jira_security_levels').select('*').eq('project_id', projectId)
        : auth.supabase.from('jira_security_levels').select('*'),
    ]);
    return ok({
      issueTypes: [...DEFAULT_ISSUE_TYPES, ...crows(issueTypes.data)],
      customFields: crows(customFields.data),
      resolutions: DEFAULT_RESOLUTIONS,
      securityLevels: crows(securityLevels.data),
      linkTypes: ['blocks', 'is blocked by', 'relates to', 'duplicates', 'clones', 'depends on'],
    });
  });

export const POST = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId, body }) => {
    const entity = body.entity || 'issueType';
    const table = entity === 'customField' ? 'jira_custom_fields'
      : entity === 'securityLevel' ? 'jira_security_levels'
      : 'jira_issue_types';
    if (!hasPermission(auth.role, 'Manage Fields', undefined, auth.userId) && !hasPermission(auth.role, 'Administer Project', undefined, auth.userId)) {
      return fail('Not permitted to manage configuration', 403);
    }
    const insert: Record<string, any> = { ...snake(body) };
    delete insert.entity;
    delete insert.id;
    insert.project_id = insert.project_id ?? (entity === 'securityLevel' ? projectId : (projectId || null));
    const { data, error } = await auth.supabase.from(table).insert(insert).select().single();
    if (error) return fail(error.message);
    await audit(auth, projectId, `create_${entity}`, entity, data?.id, { name: body.name });
    return ok({ item: camel(data) }, 201);
  });

export const PATCH = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId, body }) => {
    const entity = body.entity || 'issueType';
    const table = entity === 'customField' ? 'jira_custom_fields'
      : entity === 'securityLevel' ? 'jira_security_levels'
      : 'jira_issue_types';
    if (!body.id) return fail('id is required');
    const patch = snake(body);
    delete patch.entity;
    delete patch.id;
    const { data, error } = await auth.supabase.from(table).update(patch).eq('id', body.id).select().single();
    if (error) return fail(error.message);
    await audit(auth, projectId, `update_${entity}`, entity, body.id, patch);
    return ok({ item: camel(data) });
  });

export const DELETE = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId, body, searchParams }) => {
    const entity = body.entity || searchParams.get('entity') || 'issueType';
    const table = entity === 'customField' ? 'jira_custom_fields'
      : entity === 'securityLevel' ? 'jira_security_levels'
      : 'jira_issue_types';
    const id = body.id || searchParams.get('id');
    if (!id) return fail('id is required');
    const { error } = await auth.supabase.from(table).delete().eq('id', id);
    if (error) return fail(error.message);
    await audit(auth, projectId, `delete_${entity}`, entity, id, {});
    return ok({ ok: true });
  });
