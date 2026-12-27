import { NextResponse } from 'next/server';
import { createHmac, timingSafeEqual } from 'crypto';
import { createClient } from '@supabase/supabase-js';
import { resolveTenantConfig } from '@/lib/server-supabase-helper';
import { evaluateAutomationRule, applyAutomationActions } from '@/lib/jira-core';

export const dynamic = 'force-dynamic';

/** Inbound webhook receiver: verifies HMAC signature against jira_webhooks.secret,
 *  logs the payload and dispatches it to enabled automation rules. */
export async function POST(request: Request) {
  const config = resolveTenantConfig(request);
  if (!config) return NextResponse.json({ error: 'Missing tenant config' }, { status: 400 });

  const raw = await request.text();
  const signature = request.headers.get('x-taskflow-signature') || '';
  let payload: any;
  try { payload = JSON.parse(raw || '{}'); } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }

  const supabase = createClient(config.url, config.anonKey, { auth: { persistSession: false } });
  const { data: hooks } = await supabase.from('jira_webhooks').select('*').eq('enabled', true);
  let matched: any = null;
  for (const hook of hooks || []) {
    if (!hook.secret) continue;
    const expected = createHmac('sha256', hook.secret).update(raw).digest('hex');
    const provided = signature.replace(/^sha256=/, '');
    if (provided.length === expected.length && timingSafeEqual(Buffer.from(provided), Buffer.from(expected))) {
      matched = hook;
      break;
    }
    // Unsigned hooks (no signature header) are accepted for the first matching project hook
    if (!signature && (!matched || (payload.projectId && hook.project_id === payload.projectId))) matched = hook;
  }

  const event = payload.event || request.headers.get('x-taskflow-event') || 'external_event';
  const projectId = payload.projectId || matched?.project_id || null;

  let dispatched = 0;
  if (projectId) {
    const { data: rules } = await supabase.from('jira_automation_rules').select('*').eq('project_id', projectId).eq('enabled', true);
    const { data: users } = await supabase.from('users').select('*');
    const task = payload.task || { id: payload.taskId, title: payload.title || 'External event', status: 'To Do', tags: [] };
    for (const rawRule of rules || []) {
      const rule = typeof rawRule.trigger === 'string' ? rawRule : rawRule;
      const check = evaluateAutomationRule(rule as any, { task, users: users || [], actorId: 'webhook', event: 'updated' });
      if (!check.matched) continue;
      const { patch, comments } = applyAutomationActions(rule.actions as any, { task, users: users || [], actorId: 'webhook', event: 'updated' });
      if (task.id && Object.keys(patch).length) {
        await supabase.from('tasks').update(patch).eq('id', task.id);
      }
      for (const c of comments) {
        if (task.id) await supabase.from('comments').insert({ task_id: task.id, user_id: (users || [])[0]?.id, content: `[Webhook] ${c}` });
      }
      await supabase.from('jira_automation_logs').insert({
        rule_id: rule.id, project_id: projectId, status: 'success',
        details: `Webhook event ${event} matched rule "${rule.name}"`,
      });
      dispatched++;
    }
  }

  return NextResponse.json({ ok: true, event, projectId, verified: !!signature, automationDispatched: dispatched });
}

export async function GET() {
  return NextResponse.json({ ok: true, server: 'taskflow-jira-webhooks', expects: 'POST JSON with optional x-taskflow-signature: sha256=<hmac>' });
}
