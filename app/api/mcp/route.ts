import { NextResponse } from 'next/server';
import { createHash } from 'crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { resolveTenantConfig } from '@/lib/server-supabase-helper';
import { evaluateJQL } from '@/lib/jira-core';

interface McpIdentity {
  supabase: SupabaseClient;
  userId: string;
  tokenId: string;
}

async function authenticateMcp(request: Request): Promise<McpIdentity | null> {
  const config = resolveTenantConfig(request);
  if (!config) return null;
  const authHeader = request.headers.get('authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;
  const hash = createHash('sha256').update(token).digest('hex');
  const admin = createClient(config.url, config.anonKey, { auth: { persistSession: false } });
  const { data: record } = await admin.from('jira_mcp_tokens').select('id, user_id, token_hash').eq('token_hash', hash).maybeSingle();
  if (!record) return null;
  const userSupabase = createClient(config.url, config.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  await admin.from('jira_mcp_tokens').update({ last_used_at: new Date().toISOString() }).eq('id', record.id);
  return { supabase: userSupabase, userId: record.user_id, tokenId: record.id };
}

const TOOLS = [
  { name: 'search_issues', description: 'Search work items with JQL', inputSchema: { type: 'object', properties: { jql: { type: 'string' }, projectId: { type: 'string' } }, required: ['jql'] } },
  { name: 'get_issue', description: 'Get a work item by id', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  { name: 'create_issue', description: 'Create a work item', inputSchema: { type: 'object', properties: { projectId: { type: 'string' }, title: { type: 'string' }, description: { type: 'string' }, status: { type: 'string' }, priority: { type: 'string' }, issueType: { type: 'string' }, assigneeId: { type: 'string' } }, required: ['projectId', 'title'] } },
  { name: 'update_issue', description: 'Update work item fields', inputSchema: { type: 'object', properties: { id: { type: 'string' }, patch: { type: 'object' } }, required: ['id', 'patch'] } },
  { name: 'transition_issue', description: 'Transition a work item status', inputSchema: { type: 'object', properties: { id: { type: 'string' }, status: { type: 'string' } }, required: ['id', 'status'] } },
  { name: 'list_projects', description: 'List accessible projects', inputSchema: { type: 'object', properties: {} } },
  { name: 'list_sprints', description: 'List sprints for a project', inputSchema: { type: 'object', properties: { projectId: { type: 'string' } }, required: ['projectId'] } },
  { name: 'get_report', description: 'Compute a report (burndown, velocity, etc.)', inputSchema: { type: 'object', properties: { projectId: { type: 'string' }, type: { type: 'string' } }, required: ['projectId', 'type'] } },
];

async function callTool(identity: McpIdentity, name: string, args: Record<string, any>): Promise<unknown> {
  const { supabase } = identity;
  switch (name) {
    case 'search_issues': {
      const query = args.projectId ? supabase.from('tasks').select('*').eq('project_id', args.projectId) : supabase.from('tasks').select('*');
      const { data } = await query;
      const users = (await supabase.from('users').select('*')).data || [];
      const res = evaluateJQL(String(args.jql || ''), data || [], users, identity.userId);
      return { tasks: res.tasks, total: res.tasks.length, error: res.error };
    }
    case 'get_issue': {
      const { data } = await supabase.from('tasks').select('*').eq('id', args.id).maybeSingle();
      return data || { error: 'not found' };
    }
    case 'create_issue': {
      const { data, error } = await supabase.from('tasks').insert({
        project_id: args.projectId, title: args.title, description: args.description || '',
        status: args.status || 'To Do', priority: args.priority || 'Medium',
        issue_type: args.issueType || 'Task', assignee_id: args.assigneeId || null,
        reporter_id: identity.userId,
      }).select().single();
      return error ? { error: error.message } : data;
    }
    case 'update_issue': {
      const patch = args.patch || {};
      const mapped: Record<string, unknown> = {};
      const allowed = ['title', 'description', 'status', 'priority', 'assigneeId', 'dueDate', 'issueType', 'storyPoints'];
      for (const key of allowed) {
        if (patch[key] !== undefined) mapped[key.replace(/[A-Z]/g, (m) => '_' + m.toLowerCase())] = patch[key];
      }
      const { data, error } = await supabase.from('tasks').update(mapped).eq('id', args.id).select().single();
      return error ? { error: error.message } : data;
    }
    case 'transition_issue': {
      const { data, error } = await supabase.from('tasks').update({ status: args.status }).eq('id', args.id).select().single();
      return error ? { error: error.message } : data;
    }
    case 'list_projects': {
      const { data } = await supabase.from('projects').select('*');
      return { projects: data || [] };
    }
    case 'list_sprints': {
      const { data } = await supabase.from('jira_sprints').select('*').eq('project_id', args.projectId);
      return { sprints: data || [] };
    }
    case 'get_report': {
      const { data: tasks } = await supabase.from('tasks').select('*').eq('project_id', args.projectId);
      const { computeReport } = await import('@/lib/jira-core');
      const users = (await supabase.from('users').select('*')).data || [];
      return computeReport(args.type as any, tasks || [], users, {});
    }
    default:
      return { error: `Unknown tool: ${name}` };
  }
}

export async function POST(request: Request) {
  const identity = await authenticateMcp(request);
  if (!identity) return NextResponse.json({ error: 'Unauthorized MCP token' }, { status: 401 });
  let body: any;
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 }); }
  const { jsonrpc = '2.0', id = null, method, params } = body || {};

  if (method === 'initialize') {
    return NextResponse.json({ jsonrpc, id, result: { protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'taskflow-jira-mcp', version: '1.0.0' } } });
  }
  if (method === 'tools/list') {
    return NextResponse.json({ jsonrpc, id, result: { tools: TOOLS } });
  }
  if (method === 'tools/call') {
    const name = params?.name;
    const args = params?.arguments || {};
    try {
      const result = await callTool(identity, String(name), args);
      return NextResponse.json({ jsonrpc, id, result: { content: [{ type: 'json', json: result }] } });
    } catch (e) {
      return NextResponse.json({ jsonrpc, id, error: { code: -32000, message: e instanceof Error ? e.message : 'Tool call failed' } });
    }
  }
  return NextResponse.json({ jsonrpc, id, error: { code: -32601, message: `Method not found: ${method}` } }, { status: 404 });
}

export async function GET() {
  return NextResponse.json({ server: 'taskflow-jira-mcp', protocol: 'MCP JSON-RPC over HTTP', tools: TOOLS.map((t) => t.name) });
}
