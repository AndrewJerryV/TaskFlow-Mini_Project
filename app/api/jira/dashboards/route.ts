import { withJiraRoute, ok, fail, camel, crows, snake, audit } from '@/lib/jira-server';
import { DEFAULT_GADGETS, computeReport, generateReportInsight, naturalLanguageToJql, evaluateJQL } from '@/lib/jira-core';
import type { Task, User } from '@/types';
import type { JiraGadget } from '@/types/jira';

const NL_TYPE_MAP: Array<[RegExp, JiraGadget['type']]> = [
  [/burn ?down/i, 'burndown'], [/burn ?up/i, 'burnup'], [/velocity/i, 'velocity'],
  [/cumulative|flow/i, 'cumulative_flow'], [/cycle|control/i, 'control_chart'],
  [/created vs|created vs resolved|resolved/i, 'created_vs_resolved'],
  [/distribution|by status/i, 'work_distribution'], [/statistic/i, 'issue_statistics'],
  [/forecast|predict/i, 'forecast'], [/traffic|risk|health/i, 'traffic_light'],
  [/deployment|deploy/i, 'deployment_frequency'], [/lead time/i, 'lead_time'],
  [/failure/i, 'change_failure_rate'], [/mttr|restore|recover/i, 'mttr'],
];

function nlToGadgetType(text: string): JiraGadget['type'] {
  for (const [re, type] of NL_TYPE_MAP) if (re.test(text)) return type;
  return 'issue_statistics';
}

export const GET = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId, searchParams }) => {
    if (searchParams.get('action') === 'report') {
      const type = (searchParams.get('type') || 'burndown') as JiraGadget['type'];
      const tasks = (await auth.supabase.from('tasks').select('*').eq('project_id', projectId)).data || [];
      const users = (await auth.supabase.from('users').select('*')).data || [];
      const report = computeReport(type, crows(tasks) as Task[], crows(users) as User[], {
        sprintStart: searchParams.get('sprintStart') || undefined,
        sprintEnd: searchParams.get('sprintEnd') || undefined,
      });
      return ok({ ...report, aiSummary: generateReportInsight(report) });
    }
    if (searchParams.get('action') === 'catalog') {
      return ok({ catalog: DEFAULT_GADGETS.map((g) => g.type) });
    }
    const { data, error } = await auth.supabase.from('jira_dashboards').select('*')
      .or(`user_id.eq.${auth.userId},is_shared.eq.true`)
      .order('created_at', { ascending: true });
    const dashboards = error ? [] : crows(data);
    const hasSystem = dashboards.some((d: any) => d.isSystem);
    if (!hasSystem) {
      dashboards.unshift({
        id: 'system', projectId: null, userId: auth.userId, name: 'System Dashboard',
        isShared: true, isSystem: true, gadgets: DEFAULT_GADGETS,
      });
    }
    return ok({ dashboards });
  });

export const POST = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId, body }) => {
    const action = body.action || 'dashboard';

    if (action === 'report') {
      const tasks = (await auth.supabase.from('tasks').select('*').eq('project_id', projectId)).data || [];
      const users = (await auth.supabase.from('users').select('*')).data || [];
      const report = computeReport(body.type as JiraGadget['type'], crows(tasks) as Task[], crows(users) as User[], {
        sprintStart: body.sprintStart, sprintEnd: body.sprintEnd,
      });
      return ok({ ...report, aiSummary: generateReportInsight(report) });
    }

    if (action === 'naturalLanguageChart') {
      const text = body.text || '';
      const type = nlToGadgetType(text);
      const tasks = (projectId ? (await auth.supabase.from('tasks').select('*').eq('project_id', projectId)).data : (await auth.supabase.from('tasks').select('*')).data) || [];
      const users = (await auth.supabase.from('users').select('*')).data || [];
      let report = computeReport(type, crows(tasks) as Task[], crows(users) as User[], {});
      const jqlMatch = text.match(/where (.+)$/i) || (/assignee|status|priority|sprint|epic/i.test(text) ? null : null);
      if (jqlMatch) {
        const jql = naturalLanguageToJql(text);
        const res = evaluateJQL(jql, crows(tasks) as Task[], crows(users) as User[], auth.userId);
        report = computeReport(type, res.tasks, crows(users) as User[], {});
      }
      return ok({ ...report, aiSummary: generateReportInsight(report), suggestedType: type });
    }

    if (!hasPermissionDash(auth.role)) return fail('Not permitted to manage dashboards', 403);
    const { data, error } = await auth.supabase.from('jira_dashboards').insert(snake({
      projectId: projectId || null, userId: auth.userId,
      name: body.name || 'New Dashboard', isShared: !!body.isShared, isSystem: false,
      gadgets: body.gadgets || [],
    })).select().single();
    if (error) return fail(error.message);
    await audit(auth, projectId, 'create_dashboard', 'JiraDashboard', data.id, { name: body.name });
    return ok({ dashboard: camel(data) }, 201);
  });

function hasPermissionDash(role: string): boolean {
  return role === 'Admin' || role === 'Manager';
}

export const PATCH = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId, body }) => {
    if (!body.id) return fail('id is required');
    const patch: Record<string, unknown> = {};
    if (body.name !== undefined) patch.name = body.name;
    if (body.gadgets !== undefined) patch.gadgets = body.gadgets;
    if (body.isShared !== undefined) patch.is_shared = body.isShared;
    const { data, error } = await auth.supabase.from('jira_dashboards').update(patch)
      .eq('id', body.id).eq('user_id', auth.userId).select().single();
    if (error) return fail(error.message);
    return ok({ dashboard: camel(data) });
  });

export const DELETE = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId, body, searchParams }) => {
    const id = body.id || searchParams.get('id');
    if (!id) return fail('id is required');
    if (id === 'system') return fail('The system dashboard cannot be deleted');
    const { error } = await auth.supabase.from('jira_dashboards').delete().eq('id', id).eq('user_id', auth.userId);
    if (error) return fail(error.message);
    await audit(auth, projectId, 'delete_dashboard', 'JiraDashboard', id, {});
    return ok({ ok: true });
  });
