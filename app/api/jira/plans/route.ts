import { withJiraRoute, ok, fail, camel, crows, snake, audit } from '@/lib/jira-server';
import { DEFAULT_PROJECT_TEMPLATES, defaultBoardConfig, defaultWorkflow, DEFAULT_ISSUE_TYPES } from '@/lib/jira-core';

export const GET = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId, searchParams }) => {
    const ids = searchParams.get('projectIds');
    const projectFilter = (table: string) => {
      if (ids) return auth.supabase.from(table).select('*').in('project_id', ids.split(',').filter(Boolean).length ? ids.split(',').filter(Boolean) : ['__none__']);
      if (projectId) return auth.supabase.from(table).select('*').eq('project_id', projectId);
      return auth.supabase.from(table).select('*');
    };
    const [goals, goalLinks, releases, releaseIssues, allocations, tasks] = await Promise.all([
      projectFilter('jira_goals'),
      projectId ? auth.supabase.from('jira_goal_links').select('*') : auth.supabase.from('jira_goal_links').select('*'),
      projectFilter('jira_releases'),
      auth.supabase.from('jira_release_issues').select('*'),
      projectFilter('jira_capacity_allocations'),
      projectFilter('tasks'),
    ]);
    const graceful = (p: any, fallback: unknown[]) => (p.error ? fallback : crows(p.data));
    return ok({
      goals: graceful(goals, []),
      goalLinks: graceful(goalLinks, []),
      releases: graceful(releases, []),
      releaseIssues: graceful(releaseIssues, []),
      allocations: graceful(allocations, []),
      tasks: graceful(tasks, []),
      templates: DEFAULT_PROJECT_TEMPLATES,
    });
  });

export const POST = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId, body }) => {
    const entity = body.entity || 'goal';
    const table =
      entity === 'goal' ? 'jira_goals' :
      entity === 'release' ? 'jira_releases' :
      entity === 'allocation' ? 'jira_capacity_allocations' :
      entity === 'goalLink' ? 'jira_goal_links' :
      entity === 'releaseIssue' ? 'jira_release_issues' : null;
    if (!table) return fail(`Unknown entity: ${entity}`);

    if (entity === 'goalLink' || entity === 'releaseIssue') {
      const key = entity === 'goalLink'
        ? { goal_id: body.goalId, task_id: body.taskId }
        : { release_id: body.releaseId, task_id: body.taskId };
      if (body.mode === 'remove') {
        const { error } = await auth.supabase.from(table).delete().match(key);
        if (error) return fail(error.message);
        return ok({ ok: true });
      }
      const { error } = await auth.supabase.from(table).upsert(key, { onConflict: entity === 'goalLink' ? 'goal_id,task_id' : 'release_id,task_id' });
      if (error) return fail(error.message);
      await audit(auth, projectId, `link_${entity}`, 'Task', body.taskId, key);
      return ok({ ok: true });
    }

    if (entity === 'allocation') {
      const payload = snake({
        projectId, userId: body.userId, taskId: body.taskId ?? null, weekStart: body.weekStart,
        percent: body.percent ?? 0, hours: body.hours ?? null, category: body.category || 'work', note: body.note ?? null,
      });
      let data: any = null;
      let error: any = null;
      try {
        const res = await auth.supabase.from(table).upsert(payload as any).select().single();
        data = res.data; error = res.error;
        if (error) {
          const ins = await auth.supabase.from(table).insert(payload as any).select().single();
          data = ins.data; error = ins.error;
        }
      } catch (e: any) {
        error = e;
      }
      if (error) return fail(error.message || 'Allocation failed');
      return ok({ allocation: camel(data) });
    }

    if (body.action === 'delete') {
      const { error } = await auth.supabase.from(table).delete().eq('id', body.id);
      if (error) return fail(error.message);
      await audit(auth, projectId, `delete_${entity}`, entity, body.id, {});
      return ok({ ok: true });
    }

    const insert = snake({ ...body, projectId });
    delete insert.action;
    delete insert.entity;
    delete insert.id;
    const { data, error } = await auth.supabase.from(table).insert(insert).select().single();
    if (error) return fail(error.message);
    await audit(auth, projectId, `create_${entity}`, entity, data.id, { name: body.name || body.title });
    return ok({ item: camel(data) }, 201);
  });

export const PATCH = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId, body }) => {
    const entity = body.entity || 'goal';
    const table =
      entity === 'goal' ? 'jira_goals' :
      entity === 'release' ? 'jira_releases' :
      entity === 'allocation' ? 'jira_capacity_allocations' : null;
    if (!table || !body.id) return fail('entity and id are required');
    const patch = snake(body);
    delete patch.entity;
    delete patch.id;
    delete patch.action;
    const { data, error } = await auth.supabase.from(table).update(patch).eq('id', body.id).select().single();
    if (error) return fail(error.message);
    return ok({ item: camel(data) });
  });

export const DELETE = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId, body, searchParams }) => {
    const entity = body.entity || searchParams.get('entity') || 'goal';
    const id = body.id || searchParams.get('id');
    if (!id) return fail('id is required');
    const table =
      entity === 'goal' ? 'jira_goals' :
      entity === 'release' ? 'jira_releases' :
      entity === 'allocation' ? 'jira_capacity_allocations' : null;
    if (!table) return fail(`Unknown entity: ${entity}`);
    const { error } = await auth.supabase.from(table).delete().eq('id', id);
    if (error) return fail(error.message);
    return ok({ ok: true });
  });
