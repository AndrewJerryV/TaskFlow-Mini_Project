import { withJiraRoute, ok, fail, camel, crows, snake, audit } from '@/lib/jira-server';
import { computeReport, generateReportInsight, hasPermission } from '@/lib/jira-core';
import type { Task } from '@/types';

async function fetchTasks(supabase: any, projectId: string): Promise<Task[]> {
  const { data } = await supabase.from('tasks').select('*').eq('project_id', projectId);
  return crows(data) as Task[];
}

async function buildInsights(supabase: any, projectId: string, tasks: Task[]) {
  const { data: epics } = await supabase.from('tasks').select('*').eq('project_id', projectId).eq('issue_type', 'Epic');
  const active = tasks.filter((t) => t.sprintId);
  const total = active.length;
  const done = active.filter((t) => t.status === 'Done').length;
  const typeCounts = new Map<string, number>();
  for (const t of tasks) typeCounts.set(t.issueType || 'Task', (typeCounts.get(t.issueType || 'Task') || 0) + 1);
  const history = tasks.filter((t) => t.status === 'Done');
  const avgVelocity = history.length ? Math.round(history.slice(0, 15).reduce((s, t) => s + (t.storyPoints ?? 1), 0) / Math.max(1, Math.min(5, Math.ceil(history.length / 3))) / 3) : 0;
  const committed = active.reduce((s, t) => s + (t.storyPoints ?? 1), 0);
  return {
    sprintCommitment: {
      committed,
      target: avgVelocity || Math.max(10, committed),
      status: !avgVelocity ? 'Unknown' : committed > avgVelocity * 1.2 ? 'Overcommitted' : committed < avgVelocity * 0.6 ? 'Undercommitted' : 'Balanced',
    },
    issueTypeBreakdown: [...typeCounts.entries()].map(([type, count]) => ({ type, count })),
    sprintProgress: { done, total, percent: total ? Math.round((done / total) * 100) : 0 },
    burndown: generateReportInsight(computeReport('burndown', active, [], { sprintStart: new Date(Date.now() - 7 * 86400000).toISOString() })),
    needsAttention: active.filter((t) =>
      t.status !== 'Done' && (
        (t.dueDate && new Date(t.dueDate) < new Date()) ||
        (t.dependencies || []).length > 0 && t.status === 'To Do'
      )
    ).slice(0, 10),
    epicProgress: (crows(epics) as Task[]).map((epic) => {
      const children = tasks.filter((t) => t.epicId === epic.id);
      const doneChildren = children.filter((t) => t.status === 'Done').length;
      return { epic: epic.title, epicId: epic.id, total: children.length, done: doneChildren, percent: children.length ? Math.round((doneChildren / children.length) * 100) : 0 };
    }),
  };
}

export const GET = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId }) => {
    if (!projectId) return fail('projectId is required');
    const [sprintsRes, itemsRes, tasks] = await Promise.all([
      auth.supabase.from('jira_sprints').select('*').eq('project_id', projectId).order('created_at', { ascending: false }),
      auth.supabase.from('jira_sprint_items').select('*').order('rank', { ascending: true }),
      fetchTasks(auth.supabase, projectId),
    ]);
    let backlogRanks: any[] = [];
    try {
      const { data } = await auth.supabase.from('jira_backlog_ranks').select('*').eq('project_id', projectId).order('rank', { ascending: true });
      backlogRanks = crows(data);
    } catch { /* table may not exist */ }
    const sprints = crows(sprintsRes.data);
    const active = sprints.find((s: any) => s.state === 'active') || null;
    const insights = await buildInsights(auth.supabase, projectId, tasks);
    return ok({
      sprints,
      activeSprint: active,
      sprintItems: crows(itemsRes.data),
      backlog: backlogRanks,
      tasks,
      insights,
    });
  });

export const POST = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId, body }) => {
    if (!projectId) return fail('projectId is required');
    const action = body.action || 'create';
    if (!hasPermission(auth.role, 'Manage Sprint', undefined, auth.userId) && auth.role === 'Member' && action !== 'move') {
      return fail('Not permitted to manage sprints', 403);
    }
    const tasks = await fetchTasks(auth.supabase, projectId);

    if (action === 'create') {
      const { data, error } = await auth.supabase.from('jira_sprints').insert({
        project_id: projectId, name: body.name || `Sprint ${Date.now()}`,
        goal: body.goal || null, start_date: body.startDate || null, end_date: body.endDate || null, state: 'future',
      }).select().single();
      if (error) return fail(error.message);
      await audit(auth, projectId, 'create_sprint', 'JiraSprint', data.id, { name: body.name });
      return ok({ sprint: camel(data) }, 201);
    }

    if (action === 'update') {
      const patch = snake({ name: body.name, goal: body.goal, startDate: body.startDate, endDate: body.endDate });
      const { data, error } = await auth.supabase.from('jira_sprints').update(patch).eq('id', body.sprintId).select().single();
      if (error) return fail(error.message);
      return ok({ sprint: camel(data) });
    }

    if (action === 'start') {
      // Only one active sprint at a time
      const { data: existing } = await auth.supabase.from('jira_sprints').select('*').eq('project_id', projectId).eq('state', 'active');
      for (const s of existing || []) {
        await auth.supabase.from('jira_sprints').update({ state: 'completed', completed_at: new Date().toISOString() }).eq('id', s.id);
      }
      const { data, error } = await auth.supabase.from('jira_sprints').update({ state: 'active', start_date: body.startDate || new Date().toISOString().slice(0, 10) }).eq('id', body.sprintId).select().single();
      if (error) return fail(error.message);
      await audit(auth, projectId, 'start_sprint', 'JiraSprint', body.sprintId, {});
      return ok({ sprint: camel(data) });
    }

    if (action === 'complete') {
      const { data: sprint } = await auth.supabase.from('jira_sprints').select('*').eq('id', body.sprintId).maybeSingle();
      const moveBackIds = body.moveBackIds || tasks.filter((t) => t.sprintId === body.sprintId && t.status !== 'Done').map((t) => t.id);
      for (const id of moveBackIds) {
        await auth.supabase.from('tasks').update({ sprint_id: null, status: 'To Do' }).eq('id', id);
        await auth.supabase.from('jira_sprint_items').delete().eq('task_id', id);
      }
      const { error } = await auth.supabase.from('jira_sprints').update({ state: 'completed', completed_at: new Date().toISOString() }).eq('id', body.sprintId);
      if (error) return fail(error.message);
      await audit(auth, projectId, 'complete_sprint', 'JiraSprint', body.sprintId, { rolledBack: moveBackIds.length });
      return ok({ ok: true, rolledBack: moveBackIds.length, sprintName: camel(sprint)?.name });
    }

    if (action === 'move') {
      // add/remove/reorder tasks in a sprint or backlog
      if (body.mode === 'remove') {
        await auth.supabase.from('tasks').update({ sprint_id: null }).eq('id', body.taskId);
        await auth.supabase.from('jira_sprint_items').delete().eq('task_id', body.taskId);
        return ok({ ok: true });
      }
      const { data: sprintItems } = await auth.supabase.from('jira_sprint_items').select('*').eq('sprint_id', body.sprintId);
      const rank = (sprintItems || []).length;
      await auth.supabase.from('tasks').update({ sprint_id: body.sprintId, rank }).eq('id', body.taskId);
      await auth.supabase.from('jira_sprint_items').upsert({ sprint_id: body.sprintId, task_id: body.taskId, rank }, { onConflict: 'sprint_id,task_id' });
      await audit(auth, projectId, 'sprint_move', 'Task', body.taskId, { sprintId: body.sprintId });
      return ok({ ok: true });
    }

    if (action === 'reorder') {
      // body.items: [{ taskId, rank }]
      for (const item of body.items || []) {
        await auth.supabase.from('tasks').update({ rank: item.rank }).eq('id', item.taskId);
      }
      return ok({ ok: true });
    }

    if (action === 'reorderBacklog') {
      for (const item of body.items || []) {
        await auth.supabase.from('tasks').update({ rank: item.rank }).eq('id', item.taskId);
        await auth.supabase.from('jira_backlog_ranks').upsert({ project_id: projectId, task_id: item.taskId, rank: item.rank }, { onConflict: 'project_id,task_id' });
      }
      return ok({ ok: true });
    }

    if (action === 'delete') {
      await auth.supabase.from('jira_sprints').delete().eq('id', body.sprintId);
      await audit(auth, projectId, 'delete_sprint', 'JiraSprint', body.sprintId, {});
      return ok({ ok: true });
    }

    return fail(`Unknown action: ${action}`);
  });
