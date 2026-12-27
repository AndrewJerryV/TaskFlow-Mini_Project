import { withJiraRoute, ok, fail, camel, crows, snake, audit } from '@/lib/jira-server';
import { defaultBoardConfig, hasPermission } from '@/lib/jira-core';

export const GET = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId, searchParams }) => {
    const ids = searchParams.get('projectIds');
    let query = auth.supabase.from('jira_board_configs').select('*');
    if (ids) {
      const list = ids.split(',').filter(Boolean);
      query = query.in('project_id', list.length ? list : ['__none__']);
    } else if (projectId) {
      query = query.eq('project_id', projectId);
    }
    const { data, error } = await query.order('created_at', { ascending: true });
    if (error) return ok({ boards: [defaultBoardConfig(projectId || 'default')], board: defaultBoardConfig(projectId || 'default') });
    const boards = crows(data);
    if (!boards.length && projectId) boards.push(defaultBoardConfig(projectId));
    const boardId = searchParams.get('boardId');
    const board = boardId ? boards.find((b: any) => b.id === boardId) || boards[0] : boards.find((b: any) => b.isDefault) || boards[0];
    return ok({ boards, board });
  });

export const POST = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId, body }) => {
    if (!projectId) return fail('projectId is required');
    if (!hasPermission(auth.role, 'Manage Board', undefined, auth.userId) && auth.role === 'Member') return fail('Not permitted to manage boards', 403);
    const { data, error } = await auth.supabase.from('jira_board_configs').insert({
      project_id: projectId,
      name: body.name || 'New Board',
      columns: body.columns || defaultBoardConfig(projectId).columns,
      swimlanes: body.swimlanes || [],
      filter: body.filter || null,
      sub_filter: body.subFilter || null,
      is_default: !!body.isDefault,
    }).select().single();
    if (error) return fail(error.message);
    await audit(auth, projectId, 'create_board', 'JiraBoard', data.id, { name: body.name });
    return ok({ board: camel(data) }, 201);
  });

export const PATCH = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId, body }) => {
    if (!body.id) return fail('id is required');
    const patch: Record<string, unknown> = {};
    if (body.name !== undefined) patch.name = body.name;
    if (body.columns !== undefined) patch.columns = body.columns;
    if (body.swimlanes !== undefined) patch.swimlanes = body.swimlanes;
    if (body.filter !== undefined) patch.filter = body.filter;
    if (body.subFilter !== undefined) patch.sub_filter = body.subFilter;
    if (body.isDefault !== undefined) {
      patch.is_default = body.isDefault;
      if (body.isDefault && projectId) {
        await auth.supabase.from('jira_board_configs').update({ is_default: false }).eq('project_id', projectId).neq('id', body.id);
      }
    }
    const { data, error } = await auth.supabase.from('jira_board_configs').update(patch).eq('id', body.id).select().single();
    if (error) return fail(error.message);
    await audit(auth, projectId, 'update_board', 'JiraBoard', body.id, patch);
    return ok({ board: camel(data) });
  });

export const DELETE = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId, body, searchParams }) => {
    const id = body.id || searchParams.get('id');
    if (!id) return fail('id is required');
    const { error } = await auth.supabase.from('jira_board_configs').delete().eq('id', id);
    if (error) return fail(error.message);
    await audit(auth, projectId, 'delete_board', 'JiraBoard', id, {});
    return ok({ ok: true });
  });
