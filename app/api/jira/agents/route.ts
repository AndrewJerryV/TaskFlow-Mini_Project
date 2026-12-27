import { withJiraRoute, ok, fail, camel, crows, snake, audit } from '@/lib/jira-server';

async function fetchTask(supabase: any, taskId: string) {
  const { data } = await supabase.from('tasks').select('*').eq('id', taskId).maybeSingle();
  return data ? camel(data) : null;
}

/** Deterministic agent simulation — proposes output for a work item based on its context. */
function simulateAgentRun(agent: any, task: any): string {
  const lines: string[] = [];
  lines.push(`Agent "${agent?.name || 'Rovo'}" (${agent?.provider || 'rovo'}) reviewed "${task?.title}".`);
  lines.push('');
  lines.push(`Summary: ${task?.description ? String(task.description).slice(0, 280) : 'No description provided — recommend adding acceptance criteria.'}`);
  const missing: string[] = [];
  if (!task?.description) missing.push('description');
  if (!task?.assigneeId) missing.push('assignee');
  if (!task?.dueDate) missing.push('due date');
  if (!task?.storyPoints) missing.push('story points');
  if (missing.length) {
    lines.push(`Work readiness: incomplete — missing ${missing.join(', ')}.`);
  } else {
    lines.push('Work readiness: ready. All required context is present.');
  }
  lines.push('');
  lines.push(`Proposed next steps:`);
  lines.push(`1. ${task?.status === 'To Do' ? 'Move to In Progress and implement.' : 'Continue implementation and keep the board status current.'}`);
  lines.push(`2. Link any blocking dependencies before starting.`);
  lines.push(`3. When done, request human review before transitioning to Done.`);
  if (agent?.skills?.length) lines.push(`Skills applied: ${Array.isArray(agent.skills) ? agent.skills.join(', ') : String(agent.skills)}`);
  return lines.join('\n');
}

/** Jira Planner — break a goal into a proposed task breakdown. */
function planFromGoal(goal: string): Array<{ title: string; description: string }> {
  const base = goal.replace(/\.$/, '');
  return [
    { title: `Define scope for ${base}`, description: `Draft acceptance criteria and success metrics for "${base}".` },
    { title: `Design approach for ${base}`, description: `Choose the technical/design approach and document trade-offs.` },
    { title: `Implement ${base}`, description: `Build the core deliverable, tracking progress on the board.` },
    { title: `Test and review ${base}`, description: `Verify against acceptance criteria and request peer review.` },
    { title: `Ship and document ${base}`, description: `Release, update docs/pages, and close the loop with stakeholders.` },
  ];
}

export const GET = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId }) => {
    if (!projectId) return fail('projectId is required');
    const [agentsRes, sessionsRes, approvalsRes] = await Promise.all([
      auth.supabase.from('jira_agents').select('*').or(`project_id.is.null,project_id.eq.${projectId}`),
      auth.supabase.from('jira_agent_sessions').select('*').eq('project_id', projectId).order('started_at', { ascending: false }).limit(100),
      auth.supabase.from('jira_approvals').select('*').eq('project_id', projectId).order('created_at', { ascending: false }),
    ]);
    const graceful = (p: any, fb: unknown[]) => (p.error ? fb : crows(p.data));
    return ok({
      agents: graceful(agentsRes, []),
      sessions: graceful(sessionsRes, []),
      approvals: graceful(approvalsRes, []),
      providers: ['rovo', 'claude', 'github-copilot', 'cursor', 'replit', 'figma', 'custom'],
    });
  });

export const POST = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId, body }) => {
    if (!projectId) return fail('projectId is required');
    const action = body.action || 'create';

    if (action === 'create' || action === 'update') {
      const insert = snake({
        projectId: body.projectId ?? projectId, name: body.name || 'New Agent',
        provider: body.provider || 'rovo', model: body.model || null,
        instructions: body.instructions || '', skills: body.skills || [],
        knowledgeSources: body.knowledgeSources || [], createdBy: auth.userId,
      });
      delete insert.id;
      if (action === 'update' && body.id) {
        const { data, error } = await auth.supabase.from('jira_agents').update(insert).eq('id', body.id).select().single();
        if (error) return fail(error.message);
        return ok({ agent: camel(data) });
      }
      const { data, error } = await auth.supabase.from('jira_agents').insert(insert).select().single();
      if (error) return fail(error.message);
      await audit(auth, projectId, 'create_agent', 'JiraAgent', data.id, { name: body.name });
      return ok({ agent: camel(data) }, 201);
    }

    if (action === 'delete') {
      if (!body.id) return fail('id is required');
      const { error } = await auth.supabase.from('jira_agents').delete().eq('id', body.id);
      if (error) return fail(error.message);
      return ok({ ok: true });
    }

    if (action === 'assign') {
      if (!body.taskId) return fail('taskId is required');
      const { data: agent } = await auth.supabase.from('jira_agents').select('*').eq('id', body.agentId).maybeSingle();
      const task = await fetchTask(auth.supabase, body.taskId);
      // Agent acts via a session; the human assignee stays responsible until approval.
      const { data: session, error } = await auth.supabase.from('jira_agent_sessions').insert({
        agent_id: body.agentId, project_id: projectId, task_id: body.taskId,
        status: 'running', approval_status: 'pending', started_at: new Date().toISOString(),
      }).select().single();
      if (error) return fail(error.message);
      const output = simulateAgentRun(camel(agent), task);
      const { data: finished, error: updErr } = await auth.supabase.from('jira_agent_sessions').update({
        status: 'ready_for_review', output, approval_status: 'pending', finished_at: new Date().toISOString(),
      }).eq('id', session.id).select().single();
      if (updErr) return fail(updErr.message);
      await audit(auth, projectId, 'agent_assigned', 'JiraAgentSession', session.id, { taskId: body.taskId, agentId: body.agentId });
      return ok({ session: camel(finished) }, 201);
    }

    if (action === 'run') {
      if (!body.sessionId) return fail('sessionId is required');
      const { data: sessionRaw } = await auth.supabase.from('jira_agent_sessions').select('*').eq('id', body.sessionId).maybeSingle();
      const session = camel(sessionRaw);
      if (!session) return fail('Session not found');
      const { data: agentRaw } = await auth.supabase.from('jira_agents').select('*').eq('id', session.agentId).maybeSingle();
      const task = await fetchTask(auth.supabase, session.taskId);
      const output = simulateAgentRun(camel(agentRaw), task);
      const { data, error } = await auth.supabase.from('jira_agent_sessions').update({
        status: 'ready_for_review', output, approval_status: 'pending', finished_at: new Date().toISOString(),
      }).eq('id', body.sessionId).select().single();
      if (error) return fail(error.message);
      return ok({ session: camel(data) });
    }

    if (action === 'decide') {
      if (!body.sessionId) return fail('sessionId is required');
      const approved = body.decision === 'approve';
      const { data: sessionRaw } = await auth.supabase.from('jira_agent_sessions').select('*').eq('id', body.sessionId).maybeSingle();
      const session = camel(sessionRaw);
      if (!session) return fail('Session not found');
      const { data, error } = await auth.supabase.from('jira_agent_sessions').update({
        approval_status: approved ? 'approved' : 'rejected',
        status: approved ? 'completed' : 'failed',
        finished_at: new Date().toISOString(),
      }).eq('id', body.sessionId).select().single();
      if (error) return fail(error.message);
      if (approved && session.taskId) {
        // Apply a conservative patch on approval: keep the work moving.
        await auth.supabase.from('tasks').update({ status: 'Review' }).eq('id', session.taskId);
        await auth.supabase.from('comments').insert({
          task_id: session.taskId, user_id: auth.userId,
          content: `Agent output approved by ${auth.name}:\n\n${(session.output || '').slice(0, 1500)}`,
        });
      }
      await audit(auth, projectId, approved ? 'agent_approved' : 'agent_rejected', 'JiraAgentSession', body.sessionId, {});
      return ok({ session: camel(data) });
    }

    if (action === 'readiness') {
      const tasks = (await auth.supabase.from('tasks').select('*').eq('project_id', projectId)).data || [];
      const checks = crows(tasks).map((t: any) => {
        const missing: string[] = [];
        if (!t.description) missing.push('description');
        if (!t.assigneeId) missing.push('assignee');
        if (!t.dueDate) missing.push('due date');
        if (!t.storyPoints) missing.push('estimate');
        return { taskId: t.id, title: t.title, ready: missing.length === 0, missing };
      });
      return ok({ checks, ready: checks.filter((c: any) => c.ready).length, total: checks.length });
    }

    if (action === 'plan') {
      const goal = body.goal || body.text || '';
      const breakdown = planFromGoal(goal);
      return ok({ plan: breakdown, goal });
    }

    if (action === 'approval') {
      const { data, error } = await auth.supabase.from('jira_approvals').insert({
        project_id: projectId, task_id: body.taskId, session_id: body.sessionId || null,
        status: 'pending', requested_by: auth.userId,
      }).select().single();
      if (error) return fail(error.message);
      return ok({ approval: camel(data) }, 201);
    }

    return fail(`Unknown action: ${action}`);
  });
