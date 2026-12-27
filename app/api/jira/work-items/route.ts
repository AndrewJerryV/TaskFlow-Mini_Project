import { withJiraRoute, ok, fail, camel, crows, snake, audit } from '@/lib/jira-server';
import { evaluateAutomationRule, applyAutomationActions, hasPermission, canViewWorkItem, type JiraPermission } from '@/lib/jira-core';

async function loadConfig(supabase: any, projectId: string) {
  const [issueTypes, customFields, fieldValues, links, checklists, securityLevels] = await Promise.all([
    supabase.from('jira_issue_types').select('*').or(`project_id.is.null,project_id.eq.${projectId}`),
    supabase.from('jira_custom_fields').select('*').or(`project_id.is.null,project_id.eq.${projectId}`),
    supabase.from('jira_field_values').select('*'),
    supabase.from('jira_work_item_links').select('*').eq('project_id', projectId),
    supabase.from('jira_checklists').select('*'),
    supabase.from('jira_security_levels').select('*').eq('project_id', projectId),
  ]);
  return {
    issueTypes: crows(issueTypes.data),
    customFields: crows(customFields.data),
    fieldValues: crows(fieldValues.data),
    links: crows(links.data),
    checklists: crows(checklists.data),
    securityLevels: crows(securityLevels.data),
  };
}

async function fireAutomation(supabase: any, projectId: string, event: string, task: any, actorId: string) {
  try {
    const { data: rules } = await supabase.from('jira_automation_rules').select('*').eq('project_id', projectId).eq('enabled', true);
    for (const raw of rules || []) {
      const rule = camel(raw);
      const users = (await supabase.from('users').select('*')).data || [];
      const check = evaluateAutomationRule(rule, { task, users, actorId, event });
      if (!check.matched) continue;
      const { patch, comments, notifications } = applyAutomationActions(rule.actions, { task, users, actorId, event });
      if (Object.keys(patch).length) {
        await supabase.from('tasks').update(snake(patch)).eq('id', task.id);
      }
      for (const comment of comments) {
        await supabase.from('comments').insert({ task_id: task.id, user_id: actorId, content: comment });
      }
      for (const n of notifications) {
        await supabase.from('notifications').insert({
          user_id: n.userId, type: 'general', title: 'Automation update', message: n.message,
          project_id: projectId, entity_id: task.id,
        });
      }
      await supabase.from('jira_automation_rules').update({ run_count: (rule.runCount || 0) + 1, last_run_at: new Date().toISOString() }).eq('id', rule.id);
      await supabase.from('jira_automation_logs').insert({ rule_id: rule.id, project_id: projectId, status: 'success', details: `${event}: ${check.reason}` });
    }
  } catch (e) {
    console.warn('[automation]', e);
  }
}

async function fireWebhooks(supabase: any, projectId: string, event: string, task: any) {
  try {
    const { data: hooks } = await supabase.from('jira_webhooks').select('*').eq('project_id', projectId).eq('enabled', true);
    for (const hook of hooks || []) {
      const events = camel(hook).events || [];
      if (events.length && !events.includes(event)) continue;
      await fetch(hook.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-TaskFlow-Event': event },
        body: JSON.stringify({ event, task, timestamp: new Date().toISOString() }),
      }).catch(() => null);
    }
  } catch (e) {
    console.warn('[webhooks]', e);
  }
}

export const GET = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId, searchParams }) => {
    const targetProject = projectId || searchParams.get('projectId') || '';
    let query = auth.supabase.from('tasks').select('*');
    if (targetProject) query = query.eq('project_id', targetProject);
    const { data, error } = await query;
    if (error) return ok({ tasks: [], ...(await gracefulDefaults(auth.supabase, targetProject)) });
    const config = await loadConfig(auth.supabase, targetProject);
    const { data: profiles } = await auth.supabase.from('users').select('id, name, role');
    const userIds = new Set((profiles || []).map((p: any) => p.id));
    let tasks = crows(data);
    tasks = tasks.filter((t: any) =>
      canViewWorkItem(t, auth.role, auth.userId, config.securityLevels) &&
      (!t.assigneeId || userIds.size === 0 || userIds.has(t.assigneeId) || t.assigneeId === auth.userId)
    );
    if (auth.role === 'Member') tasks = tasks.filter((t: any) => !t.isPrivate || t.assigneeId === auth.userId);
    return ok({ tasks, ...config });
  });

async function gracefulDefaults(supabase: any, projectId: string) {
  try {
    const [issueTypes, customFields, securityLevels] = await Promise.all([
      supabase.from('jira_issue_types').select('*').or(`project_id.is.null,project_id.eq.${projectId}`),
      supabase.from('jira_custom_fields').select('*').or(`project_id.is.null,project_id.eq.${projectId}`),
      supabase.from('jira_security_levels').select('*').eq('project_id', projectId),
    ]);
    return { issueTypes: crows(issueTypes.data), customFields: crows(customFields.data), fieldValues: [], links: [], checklists: [], securityLevels: crows(securityLevels.data) };
  } catch {
    return { issueTypes: [], customFields: [], fieldValues: [], links: [], checklists: [], securityLevels: [] };
  }
}

export const POST = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId, body }) => {
    const targetProject = projectId || body.projectId;
    if (!targetProject) return fail('projectId is required');
    if (!hasPermission(auth.role, 'Create Issues', undefined, auth.userId)) return fail('Not permitted to create issues', 403);

    if (body.action === 'bulk') {
      const ids: string[] = body.taskIds || [];
      if (body.patch) {
        const { error } = await auth.supabase.from('tasks').update(snake(body.patch)).in('id', ids);
        if (error) return fail(error.message);
        for (const id of ids) await fireAutomation(auth.supabase, targetProject, 'updated', { id, ...body.patch }, auth.userId);
        await audit(auth, targetProject, 'bulk_update', 'Task', null, { count: ids.length, patch: body.patch });
      }
      if (body.delete) {
        const { error } = await auth.supabase.from('tasks').delete().in('id', ids);
        if (error) return fail(error.message);
        await audit(auth, targetProject, 'bulk_delete', 'Task', null, { count: ids.length });
      }
      return ok({ ok: true, updated: ids.length });
    }

    if (body.action === 'link') {
      const { error } = await auth.supabase.from('jira_work_item_links').insert({
        project_id: targetProject, source_task_id: body.sourceTaskId, target_task_id: body.targetTaskId, link_type: body.linkType || 'relates to',
      });
      if (error) return fail(error.message);
      await audit(auth, targetProject, 'link', 'Task', body.sourceTaskId, { target: body.targetTaskId, linkType: body.linkType });
      return ok({ ok: true });
    }

    if (body.action === 'unlink') {
      const { error } = await auth.supabase.from('jira_work_item_links').delete().eq('id', body.linkId);
      if (error) return fail(error.message);
      return ok({ ok: true });
    }

    if (body.action === 'checklist') {
      if (body.mode === 'add') {
        const { data, error } = await auth.supabase.from('jira_checklists').insert({
          task_id: body.taskId, label: body.label || 'Item', done: false, sort_order: body.sortOrder ?? 0,
        }).select().single();
        if (error) return fail(error.message);
        return ok({ item: camel(data) });
      }
      if (body.mode === 'toggle') {
        const { error } = await auth.supabase.from('jira_checklists').update({ done: !!body.done }).eq('id', body.itemId);
        if (error) return fail(error.message);
        return ok({ ok: true });
      }
      if (body.mode === 'delete') {
        await auth.supabase.from('jira_checklists').delete().eq('id', body.itemId);
        return ok({ ok: true });
      }
      return fail('Unknown checklist mode');
    }

    if (body.action === 'convert') {
      const { error } = await auth.supabase.from('tasks').update(snake({ issueType: body.issueType })).eq('id', body.taskId);
      if (error) return fail(error.message);
      await audit(auth, targetProject, 'convert_type', 'Task', body.taskId, { issueType: body.issueType });
      return ok({ ok: true });
    }

    // Create work item
    if (!body.title) return fail('title is required');
    const insert: Record<string, any> = snake({
      projectId: targetProject,
      title: body.title,
      description: body.description || '',
      status: body.status || 'To Do',
      priority: body.priority || 'Medium',
      assigneeId: body.assigneeId || null,
      dueDate: body.dueDate || null,
      startDate: body.startDate || null,
      tags: body.tags || [],
      issueType: body.issueType || 'Task',
      epicId: body.epicId || null,
      parentId: body.parentId || null,
      storyPoints: body.storyPoints ?? null,
      reporterId: body.reporterId || auth.userId,
      fixVersion: body.fixVersion || null,
      components: body.components || [],
      environment: body.environment || null,
      originalEstimateMinutes: body.originalEstimateMinutes ?? null,
      remainingEstimateMinutes: body.remainingEstimateMinutes ?? null,
    });
    const { data: created, error } = await auth.supabase.from('tasks').insert(insert).select().single();
    if (error) return fail(error.message);
    const task = camel(created);

    if (Array.isArray(body.customFields) && body.customFields.length) {
      const values = body.customFields.map((cf: any) => ({ task_id: task.id, field_id: cf.fieldId, value: cf.value }));
      await auth.supabase.from('jira_field_values').upsert(values, { onConflict: 'task_id,field_id' });
    }
    await fireAutomation(auth.supabase, targetProject, 'created', task, auth.userId);
    await fireWebhooks(auth.supabase, targetProject, 'issue_created', task);
    await audit(auth, targetProject, 'create', 'Task', task.id, { title: task.title, issueType: task.issueType });
    return ok({ task }, 201);
  });

export const PATCH = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId, body }) => {
    const targetProject = projectId || body.projectId;
    if (!body.id) return fail('id is required');
    if (!hasPermission(auth.role, 'Edit Issues', undefined, auth.userId)) return fail('Not permitted to edit issues', 403);

    const allowed = [
      'title', 'description', 'status', 'priority', 'assigneeId', 'dueDate', 'startDate', 'tags',
      'issueType', 'epicId', 'parentId', 'resolution', 'storyPoints', 'reporterId', 'fixVersion',
      'affectedVersion', 'components', 'environment', 'securityLevelId', 'rank',
      'originalEstimateMinutes', 'remainingEstimateMinutes',
    ];
    const patch: Record<string, unknown> = {};
    for (const key of allowed) {
      if (body[key] !== undefined) patch[key] = body[key];
    }
    if (!Object.keys(patch).length && !body.customFields) return fail('No valid fields to update');

    const { data: updated, error } = await auth.supabase.from('tasks').update(snake(patch)).eq('id', body.id).select().single();
    if (error) return fail(error.message);
    const task = camel(updated);

    if (Array.isArray(body.customFields)) {
      const values = body.customFields.map((cf: any) => ({ task_id: body.id, field_id: cf.fieldId, value: cf.value, updated_at: new Date().toISOString() }));
      if (values.length) await auth.supabase.from('jira_field_values').upsert(values, { onConflict: 'task_id,field_id' });
    }

    const event = patch.status ? 'transitioned' : 'updated';
    await fireAutomation(auth.supabase, targetProject || task.projectId, event, task, auth.userId);
    await fireWebhooks(auth.supabase, targetProject || task.projectId, event === 'transitioned' ? 'issue_transitioned' : 'issue_updated', task);
    await audit(auth, targetProject || task.projectId, event, 'Task', task.id, patch);
    return ok({ task });
  });

export const DELETE = (request: Request) =>
  withJiraRoute(request, async ({ auth, projectId, body, searchParams }) => {
    if (!hasPermission(auth.role, 'Delete Issues', undefined, auth.userId)) return fail('Not permitted to delete issues', 403);
    const id = body.id || searchParams.get('id');
    if (!id) return fail('id is required');
    const { error } = await auth.supabase.from('tasks').delete().eq('id', id);
    if (error) return fail(error.message);
    await audit(auth, projectId, 'delete', 'Task', id, {});
    return ok({ ok: true });
  });
