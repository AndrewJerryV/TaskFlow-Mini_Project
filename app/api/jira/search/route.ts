import { withJiraRoute, ok, fail, camel, crows, snake, audit } from '@/lib/jira-server';
import { evaluateJQL, naturalLanguageToJql } from '@/lib/jira-core';
import type { Task, User } from '@/types';

async function fetchTasks(supabase: any, projectId: string | null): Promise<Task[]> {
  const query = projectId
    ? supabase.from('tasks').select('*').eq('project_id', projectId)
    : supabase.from('tasks').select('*');
  const { data } = await query;
  return crows(data) as Task[];
}

async function fetchUsers(supabase: any): Promise<User[]> {
  const { data } = await supabase.from('users').select('*');
  return crows(data) as User[];
}

export const GET = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId, searchParams }) => {
    if (searchParams.get('action') === 'filters') {
      const { data, error } = await auth.supabase.from('jira_saved_filters').select('*')
        .or(`user_id.eq.${auth.userId},is_shared.eq.true`)
        .order('created_at', { ascending: false });
      return ok({ filters: error ? [] : crows(data) });
    }
    const tasks = await fetchTasks(auth.supabase, projectId);
    const users = await fetchUsers(auth.supabase);
    const jql = searchParams.get('jql') || '';
    const res = evaluateJQL(jql, tasks, users, auth.userId);
    return ok({ tasks: res.tasks, tokens: res.tokens, error: res.error, total: res.tasks.length });
  });

export const POST = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId, body }) => {
    const action = body.action || 'execute';

    if (action === 'translate') {
      return ok({ jql: naturalLanguageToJql(body.query || '') });
    }

    if (action === 'validate') {
      const tasks = await fetchTasks(auth.supabase, projectId);
      const users = await fetchUsers(auth.supabase);
      const res = evaluateJQL(body.jql || '', tasks, users, auth.userId);
      return ok({ valid: !res.error, error: res.error, tokens: res.tokens, matches: res.tasks.length });
    }

    if (action === 'filters') {
      const { data, error } = await auth.supabase.from('jira_saved_filters').insert(snake({
        projectId: projectId || null, userId: auth.userId,
        name: body.name || 'Untitled filter', jql: body.jql || '', isShared: !!body.isShared,
      })).select().single();
      if (error) return fail(error.message);
      await audit(auth, projectId, 'create_filter', 'JiraSavedFilter', data.id, { name: body.name });
      return ok({ filter: camel(data) }, 201);
    }

    const tasks = await fetchTasks(auth.supabase, projectId);
    const users = await fetchUsers(auth.supabase);
    const res = evaluateJQL(body.jql || '', tasks, users, auth.userId);
    return ok({ tasks: res.tasks, tokens: res.tokens, error: res.error, total: res.tasks.length });
  });

export const PATCH = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId, body }) => {
    if (!body.id) return fail('id is required');
    const patch: Record<string, unknown> = {};
    if (body.name !== undefined) patch.name = body.name;
    if (body.jql !== undefined) patch.jql = body.jql;
    if (body.isShared !== undefined) patch.is_shared = body.isShared;
    const { data, error } = await auth.supabase.from('jira_saved_filters').update(patch).eq('id', body.id).eq('user_id', auth.userId).select().single();
    if (error) return fail(error.message);
    return ok({ filter: camel(data) });
  });

export const DELETE = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId, body, searchParams }) => {
    const id = body.id || searchParams.get('id');
    if (!id) return fail('id is required');
    const { error } = await auth.supabase.from('jira_saved_filters').delete().eq('id', id).eq('user_id', auth.userId);
    if (error) return fail(error.message);
    return ok({ ok: true });
  });
