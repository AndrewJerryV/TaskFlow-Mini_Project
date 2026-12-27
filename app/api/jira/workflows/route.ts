import { withJiraRoute, ok, fail, camel, crows, snake, audit } from '@/lib/jira-server';
import { defaultWorkflow, evaluateAutomationRule, applyAutomationActions, hasPermission } from '@/lib/jira-core';
import type { Task } from '@/types';
import type { AutomationRule, WorkflowTransition } from '@/types/jira';

async function fetchTasks(supabase: any, projectId: string): Promise<Task[]> {
  const { data } = await supabase.from('tasks').select('*').eq('project_id', projectId);
  return crows(data) as Task[];
}

function nlToRule(text: string, projectId: string): AutomationRule {
  const lower = text.toLowerCase();
  const triggerType = /comment/.test(lower) ? 'issue_commented'
    : /transition|move|status chang/.test(lower) ? 'issue_transitioned'
    : /schedule|every|daily|weekly/.test(lower) ? 'scheduled'
    : 'issue_created';
  const issueType = /bug/.test(lower) ? 'Bug' : /story/.test(lower) ? 'Story' : /epic/.test(lower) ? 'Epic' : null;
  const priority = /critical/.test(lower) ? 'Critical' : /high priority|urgent/.test(lower) ? 'High' : /low priority/.test(lower) ? 'Low' : null;
  const conditions: AutomationRule['conditions'] = [];
  if (issueType) conditions.push({ field: 'type', operator: '=', value: issueType });
  if (priority) conditions.push({ field: 'priority', operator: '=', value: priority });
  const actions: AutomationRule['actions'] = [];
  if (/assign/.test(lower)) {
    actions.push({ type: 'assign_issue', config: { strategy: /lowest workload|least/.test(lower) ? 'balanced' : 'self' } });
  }
  if (/transition|move to|set status/.test(lower)) {
    const status = ['Done', 'In Progress', 'Review', 'To Do'].find((s) => lower.includes(s.toLowerCase())) || 'In Progress';
    actions.push({ type: 'transition_issue', config: { status } });
  }
  if (/comment/.test(lower)) {
    const m = text.match(/comment\s+["“](.+?)["”]/i);
    actions.push({ type: 'add_comment', config: { comment: m?.[1] || 'Automated comment' } });
  }
  if (/notif|notify|slack|email/.test(lower)) {
    actions.push({ type: 'send_notification', config: { message: `Rule triggered for ${triggerType}` } });
  }
  if (/agent/.test(lower)) {
    actions.push({ type: 'call_agent', config: { instructions: 'Review this work item and propose updates' } });
  }
  if (!actions.length) actions.push({ type: 'add_comment', config: { comment: `Automation ran: ${text.slice(0, 120)}` } });
  return {
    id: '',
    projectId,
    name: text.slice(0, 60) || 'New rule',
    description: `Generated from natural language: ${text}`,
    enabled: true,
    trigger: { type: triggerType as any, config: {} },
    conditions,
    actions,
  };
}

export const GET = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId }) => {
    if (!projectId) return fail('projectId is required');
    const [wfRes, ruleRes, logRes, apprRes] = await Promise.all([
      auth.supabase.from('jira_workflow_schemes').select('*').eq('project_id', projectId).order('created_at', { ascending: true }),
      auth.supabase.from('jira_automation_rules').select('*').eq('project_id', projectId).order('created_at', { ascending: true }),
      auth.supabase.from('jira_automation_logs').select('*').eq('project_id', projectId).order('ran_at', { ascending: false }).limit(100),
      auth.supabase.from('jira_approvals').select('*').eq('project_id', projectId).order('created_at', { ascending: false }),
    ]);
    const graceful = (p: any, fb: unknown) => (p.error ? fb : crows(p.data));
    return ok({
      workflows: graceful(wfRes, [defaultWorkflow(projectId)]),
      rules: graceful(ruleRes, []),
      logs: graceful(logRes, []),
      approvals: graceful(apprRes, []),
      resolutions: defaultWorkflow(projectId).resolutions,
    });
  });

export const POST = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId, body }) => {
    if (!projectId) return fail('projectId is required');
    const action = body.action || '';

    if (action === 'fromNaturalLanguage') {
      const rule = nlToRule(body.text || '', projectId);
      const { data, error } = await auth.supabase.from('jira_automation_rules').insert(snake({
        projectId, name: rule.name, description: rule.description, enabled: true,
        trigger: rule.trigger, conditions: rule.conditions, actions: rule.actions, createdBy: auth.userId,
      })).select().single();
      if (error) return fail(error.message);
      await audit(auth, projectId, 'create_rule_nl', 'AutomationRule', data.id, { text: body.text });
      return ok({ rule: camel(data) }, 201);
    }

    if (action === 'run') {
      const rules = body.ruleId
        ? [{ id: body.ruleId }]
        : (await auth.supabase.from('jira_automation_rules').select('*').eq('project_id', projectId).eq('enabled', true)).data || [];
      const tasks = await fetchTasks(auth.supabase, projectId);
      const users = (await auth.supabase.from('users').select('*')).data || [];
      let applied = 0;
      for (const raw of rules) {
        const rule = camel(raw) as AutomationRule;
        for (const task of tasks) {
          const check = evaluateAutomationRule(rule, { task: task as any, users, actorId: auth.userId, event: 'manual' });
          if (!check.matched) continue;
          const { patch, comments, notifications } = applyAutomationActions(rule.actions, { task: task as any, users, actorId: auth.userId, event: 'manual' });
          if (Object.keys(patch).length) await auth.supabase.from('tasks').update(snake(patch)).eq('id', task.id);
          for (const c of comments) await auth.supabase.from('comments').insert({ task_id: task.id, user_id: auth.userId, content: c });
          for (const n of notifications) {
            await auth.supabase.from('notifications').insert({ user_id: n.userId, type: 'general', title: `Automation: ${rule.name}`, message: n.message, project_id: projectId, entity_id: task.id });
          }
          await auth.supabase.from('jira_automation_rules').update({ run_count: (rule.runCount || 0) + 1, last_run_at: new Date().toISOString() }).eq('id', rule.id);
          await auth.supabase.from('jira_automation_logs').insert({ rule_id: rule.id, project_id: projectId, status: 'success', details: `Manual run on "${task.title}"` });
          applied++;
        }
      }
      await audit(auth, projectId, 'run_automation', 'AutomationRule', body.ruleId || null, { applied });
      return ok({ ok: true, applied });
    }

    if (action === 'approval') {
      if (body.mode === 'decide') {
        const status = body.decision === 'approve' ? 'approved' : 'rejected';
        const { error } = await auth.supabase.from('jira_approvals').update({ status, decided_by: auth.userId }).eq('id', body.approvalId);
        if (error) return fail(error.message);
        const { data: approval } = await auth.supabase.from('jira_approvals').select('*').eq('id', body.approvalId).maybeSingle();
        if (status === 'approved' && camel(approval)?.sessionId) {
          await auth.supabase.from('jira_agent_sessions').update({ approval_status: 'approved', status: 'completed', finished_at: new Date().toISOString() }).eq('id', camel(approval).sessionId);
        }
        await audit(auth, projectId, `approval_${status}`, 'JiraApproval', body.approvalId, {});
        return ok({ ok: true });
      }
      const { data, error } = await auth.supabase.from('jira_approvals').insert({
        project_id: projectId, task_id: body.taskId, session_id: body.sessionId || null, status: 'pending', requested_by: auth.userId,
      }).select().single();
      if (error) return fail(error.message);
      return ok({ approval: camel(data) }, 201);
    }

    if (action === 'validate') {
      const { data: wfRows } = await auth.supabase.from('jira_workflow_schemes').select('*').eq('project_id', projectId).eq('published', true);
      const wf = crows(wfRows)[0] || defaultWorkflow(projectId);
      const tasks = await fetchTasks(auth.supabase, projectId);
      const task = tasks.find((t) => t.id === body.taskId);
      if (!task) return fail('Task not found');
      const errors: string[] = [];
      const taskAny = task as unknown as Record<string, unknown>;
      for (const t of wf.transitions || []) {
        if (!t.from.includes(task.status)) continue;
        for (const rule of t.rules || []) {
          if (rule.type === 'condition' && rule.config?.requireField && !taskAny[String(rule.config.requireField)]) {
            errors.push(`Transition "${t.name}" requires field ${String(rule.config.requireField)}`);
          }
          if (rule.type === 'validator' && rule.config?.requireComment && !String(task.description || '').trim()) {
            errors.push(`Transition "${t.name}" requires a description/comment`);
          }
        }
      }
      const allowedTargets = (wf.transitions || [])
        .filter((t: WorkflowTransition) => (t.from || []).includes(task.status))
        .map((t: WorkflowTransition) => t.to);
      return ok({ allowedTargets, errors });
    }

    // Workflow scheme CRUD
    const entity = body.entity || 'workflow';
    if (entity === 'workflow') {
      if (!hasPermission(auth.role, 'Manage Workflow', undefined, auth.userId) && auth.role === 'Member') return fail('Not permitted to manage workflows', 403);
      if (body.id) {
        const patch = snake({ name: body.name, definition: body.definition, published: body.published });
        delete patch.id;
        const { data, error } = await auth.supabase.from('jira_workflow_schemes').update(patch).eq('id', body.id).select().single();
        if (error) return fail(error.message);
        await audit(auth, projectId, 'update_workflow', 'WorkflowScheme', body.id, {});
        return ok({ workflow: camel(data) });
      }
      const { data, error } = await auth.supabase.from('jira_workflow_schemes').insert(snake({
        projectId, name: body.name || 'New Workflow',
        definition: body.definition || { statuses: defaultWorkflow(projectId).statuses, transitions: defaultWorkflow(projectId).transitions, resolutions: defaultWorkflow(projectId).resolutions },
        published: body.published ?? true,
      })).select().single();
      if (error) return fail(error.message);
      await audit(auth, projectId, 'create_workflow', 'WorkflowScheme', data.id, { name: body.name });
      return ok({ workflow: camel(data) }, 201);
    }

    if (entity === 'automation') {
      if (!hasPermission(auth.role, 'Manage Automation', undefined, auth.userId) && auth.role === 'Member') return fail('Not permitted to manage automation', 403);
      if (body.id) {
        const patch = snake({
          name: body.name, description: body.description, enabled: body.enabled,
          trigger: body.trigger, conditions: body.conditions, actions: body.actions,
        });
        delete patch.id;
        const { data, error } = await auth.supabase.from('jira_automation_rules').update(patch).eq('id', body.id).select().single();
        if (error) return fail(error.message);
        return ok({ rule: camel(data) });
      }
      const { data, error } = await auth.supabase.from('jira_automation_rules').insert(snake({
        projectId, name: body.name || 'New rule', description: body.description || null,
        enabled: body.enabled ?? true, trigger: body.trigger || { type: 'manual' },
        conditions: body.conditions || [], actions: body.actions || [], createdBy: auth.userId,
      })).select().single();
      if (error) return fail(error.message);
      await audit(auth, projectId, 'create_automation', 'AutomationRule', data.id, { name: body.name });
      return ok({ rule: camel(data) }, 201);
    }

    return fail(`Unknown action/entity: ${action || body.entity}`);
  });

export const DELETE = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId, body, searchParams }) => {
    const entity = body.entity || searchParams.get('entity') || 'workflow';
    const id = body.id || searchParams.get('id');
    if (!id) return fail('id is required');
    const table = entity === 'automation' ? 'jira_automation_rules' : 'jira_workflow_schemes';
    const { error } = await auth.supabase.from(table).delete().eq('id', id);
    if (error) return fail(error.message);
    await audit(auth, projectId, `delete_${entity}`, entity, id, {});
    return ok({ ok: true });
  });
