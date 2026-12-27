import type { Task, User } from '@/types';
import {
  DEFAULT_ISSUE_TYPES, DEFAULT_RESOLUTIONS, defaultBoardConfig, defaultWorkflow,
  defaultPermissionScheme, DEFAULT_GADGETS, DEFAULT_PROJECT_TEMPLATES,
  evaluateJQL, naturalLanguageToJql, computeReport, generateReportInsight,
} from '@/lib/jira-core';

const KEY = 'taskflow_jira_demo_store_v1';

interface Store {
  [table: string]: any[];
}

function loadStore(): Store {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
}

function saveStore(store: Store) {
  if (typeof window === 'undefined') return;
  try { window.localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* quota */ }
}

function list(store: Store, table: string): any[] {
  if (!Array.isArray(store[table])) store[table] = [];
  return store[table];
}

function uid(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2);
}

/** Generic local demo handler for all Jira Cloud parity endpoints. */
export function handleDemoJira(
  path: string,
  method: string,
  body: Record<string, any>,
  demoTasks: Task[],
  demoUsers: User[]
): any {
  const store = loadStore();
  const params = new URLSearchParams(path.split('?')[1] || '');
  const route = path.split('?')[0].replace(/^\/api\/jira\//, '');
  const projectId = params.get('projectId') || body.projectId || 'demo-project';

  const issueTypes = [
    ...DEFAULT_ISSUE_TYPES,
    ...list(store, 'issueTypes').filter((t: any) => t.projectId === projectId),
  ];
  const customFields = list(store, 'customFields');
  const securityLevels = list(store, 'securityLevels');

  switch (route) {
    case 'work-items': {
      const taskTypes = (store.taskTypes && !Array.isArray(store.taskTypes) ? store.taskTypes : {}) as Record<string, string>;
      const items = (demoTasks as any[]).map((t) => ({
        ...t,
        issueType: taskTypes[t.id] || t.issueType || 'Task',
      }));
      if (method === 'GET') {
        return { tasks: items, issueTypes, customFields, fieldValues: list(store, 'fieldValues'), links: list(store, 'links'), checklists: list(store, 'checklists'), securityLevels };
      }
      if (method === 'POST' || method === 'PATCH') {
        if (body.action === 'bulk') return { ok: true, updated: body.taskIds?.length || 0 };
        if (body.action === 'link' || body.action === 'unlink') return { ok: true };
        if (body.action === 'checklist') return { ok: true };
        if (body.id) {
          store.taskTypes = store.taskTypes || {};
          if (body.issueType) store.taskTypes[body.id] = body.issueType;
          saveStore(store);
        }
        return { ok: true, task: { ...body, id: body.id || uid() } };
      }
      if (method === 'DELETE') return { ok: true };
      return { ok: true };
    }
    case 'config': {
      if (method === 'GET') return { issueTypes, customFields, resolutions: DEFAULT_RESOLUTIONS, securityLevels, linkTypes: ['blocks', 'is blocked by', 'relates to', 'duplicates', 'clones', 'depends on'] };
      const table = body.entity === 'customFields' || body.fieldType ? 'customFields'
        : body.entity === 'securityLevels' ? 'securityLevels' : 'issueTypes';
      const arr = list(store, table);
      if (method === 'DELETE') {
        store[table] = arr.filter((x: any) => x.id !== body.id);
      } else if (method === 'POST' || method === 'PATCH') {
        const item = { id: body.id || uid(), projectId, ...body };
        const idx = arr.findIndex((x: any) => x.id === item.id);
        if (idx >= 0) arr[idx] = { ...arr[idx], ...item }; else arr.push(item);
      }
      saveStore(store);
      return { ok: true, item: body };
    }
    case 'sprints': {
      const sprints = list(store, 'sprints').filter((s: any) => s.projectId === projectId);
      const sprintItems = list(store, 'sprintItems');
      const active = sprints.find((s: any) => s.state === 'active');
      if (method === 'GET') {
        return {
          sprints,
          activeSprint: active || null,
          sprintItems,
          backlog: (demoTasks as any[]).map((t, i) => ({ taskId: t.id, rank: t.rank ?? i })),
          insights: {
            sprintCommitment: { target: 20, committed: sprintItems.length, status: 'Balanced' },
            issueTypeBreakdown: [{ type: 'Task', count: 3 }, { type: 'Bug', count: 2 }],
            sprintProgress: { done: demoTasks.filter((t) => t.status === 'Done').length, total: demoTasks.length },
            burndown: computeReport('burndown', demoTasks, demoUsers),
            needsAttention: demoTasks.filter((t) => t.status !== 'Done').slice(0, 3),
            epicProgress: [],
          },
        };
      }
      const arr = list(store, 'sprints');
      if (method === 'POST' || method === 'PATCH') {
        if (body.action === 'complete') {
          arr.forEach((s: any) => { if (s.id === body.sprintId || s.state === 'active') s.state = 'completed'; });
        } else if (body.action === 'start') {
          arr.forEach((s: any) => { if (s.id === body.sprintId) s.state = 'active'; });
        } else if (body.action === 'move' || body.action === 'addItem') {
          const items = list(store, 'sprintItems');
          const idx = items.findIndex((i: any) => i.taskId === body.taskId);
          const entry = { sprintId: body.sprintId, taskId: body.taskId, rank: items.length };
          if (idx >= 0) items[idx] = { ...items[idx], ...entry }; else items.push(entry);
        } else if (body.action !== 'removeItem') {
          const item = { id: body.id || uid(), projectId, state: 'future', ...body };
          const idx = arr.findIndex((x: any) => x.id === item.id);
          if (idx >= 0) arr[idx] = { ...arr[idx], ...item }; else arr.push(item);
        }
        if (body.action === 'removeItem') {
          store.sprintItems = list(store, 'sprintItems').filter((i: any) => i.taskId !== body.taskId);
        }
        saveStore(store);
      }
      if (method === 'DELETE') {
        store.sprints = arr.filter((s: any) => s.id !== body.id);
        saveStore(store);
      }
      return { ok: true, sprints: list(store, 'sprints') };
    }
    case 'boards': {
      const boards = list(store, 'boards');
      if (!boards.length) boards.push(defaultBoardConfig(projectId));
      if (method === 'GET') return { boards, board: boards.find((b: any) => b.id === body.id || b.isDefault) || boards[0] };
      if (method === 'POST' || method === 'PATCH') {
        const item = { id: body.id || uid(), projectId, isDefault: boards.length === 0, ...body };
        const idx = boards.findIndex((b: any) => b.id === item.id);
        if (idx >= 0) boards[idx] = { ...boards[idx], ...item }; else boards.push(item);
        saveStore(store);
        return { ok: true, board: item, boards };
      }
      if (method === 'DELETE') {
        store.boards = boards.filter((b: any) => b.id !== body.id);
        saveStore(store);
      }
      return { ok: true, boards };
    }
    case 'plans': {
      if (method === 'GET') {
        return {
          goals: list(store, 'goals'), releases: list(store, 'releases'),
          allocations: list(store, 'allocations'), goalLinks: list(store, 'goalLinks'),
          releaseIssues: list(store, 'releaseIssues'), templates: DEFAULT_PROJECT_TEMPLATES,
          tasks: demoTasks, users: demoUsers,
        };
      }
      const tableMap: Record<string, string> = {
        goal: 'goals', release: 'releases', allocation: 'allocations',
        goalLink: 'goalLinks', releaseIssue: 'releaseIssues',
      };
      const table = tableMap[body.entity || body.type || ''] || 'goals';
      const arr = list(store, table);
      if (method === 'DELETE') store[table] = arr.filter((x: any) => x.id !== body.id && x.taskId !== body.taskId);
      else if (method === 'POST' || method === 'PATCH') {
        const item = { id: body.id || uid(), projectId, ...body };
        const idx = arr.findIndex((x: any) => x.id === item.id);
        if (idx >= 0) arr[idx] = { ...arr[idx], ...item }; else arr.push(item);
      }
      saveStore(store);
      return { ok: true, [table]: list(store, table) };
    }
    case 'workflows': {
      if (method === 'GET') {
        return {
          workflows: list(store, 'workflows').length ? list(store, 'workflows') : [defaultWorkflow(projectId)],
          rules: list(store, 'rules'),
          logs: list(store, 'logs'),
          approvals: list(store, 'approvals'),
        };
      }
      const table = body.entity === 'approval' || body.action?.startsWith('approval') ? 'approvals'
        : body.entity === 'log' ? 'logs'
        : body.entity === 'automation' || body.rule ? 'rules' : 'workflows';
      const arr = list(store, table);
      if (method === 'DELETE') store[table] = arr.filter((x: any) => x.id !== body.id);
      else if (method === 'POST' || method === 'PATCH') {
        const item = { id: body.id || uid(), projectId, ...body };
        const idx = arr.findIndex((x: any) => x.id === item.id);
        if (idx >= 0) arr[idx] = { ...arr[idx], ...(body.patch || item) }; else arr.push(item);
      }
      saveStore(store);
      return { ok: true, [table]: list(store, table) };
    }
    case 'search': {
      if (body.action === 'translate') return { jql: naturalLanguageToJql(body.query || '') };
      if (body.action === 'filters' || method === 'POST') {
        const arr = list(store, 'filters');
        if (method === 'DELETE') store.filters = arr.filter((f: any) => f.id !== body.id);
        else if (method === 'POST' || method === 'PATCH') {
          const item = { id: body.id || uid(), projectId, userId: 'demo-admin-id', ...body };
          const idx = arr.findIndex((f: any) => f.id === item.id);
          if (idx >= 0) arr[idx] = { ...arr[idx], ...item }; else arr.push(item);
          saveStore(store);
          return { ok: true, filter: item };
        }
        return { filters: arr };
      }
      if (method === 'GET' && params.get('action') === 'filters') return { filters: list(store, 'filters') };
      const q = body.jql || params.get('jql') || '';
      const res = evaluateJQL(q, demoTasks, demoUsers, demoUsers[0]?.id || 'demo-admin-id');
      return { tasks: res.tasks, tokens: res.tokens, error: res.error, total: res.tasks.length, filters: list(store, 'filters') };
    }
    case 'dashboards': {
      if (body.action === 'report' || params.get('action') === 'report') {
        const report = computeReport(
          body.type || params.get('type') || 'burndown',
          demoTasks, demoUsers,
          { sprintStart: body.sprintStart, sprintEnd: body.sprintEnd }
        );
        return { ...report, aiSummary: generateReportInsight(report) };
      }
      const arr = list(store, 'dashboards');
      if (!arr.length) arr.push({ id: 'system', projectId: null, userId: 'demo-admin-id', name: 'System Dashboard', isShared: true, isSystem: true, gadgets: DEFAULT_GADGETS });
      if (method === 'GET') return { dashboards: arr, reports: Object.keys({ burndown: 1, burnup: 1, velocity: 1, cumulative_flow: 1, control_chart: 1, created_vs_resolved: 1, issue_statistics: 1, work_distribution: 1, forecast: 1, traffic_light: 1, deployment_frequency: 1, lead_time: 1, change_failure_rate: 1, mttr: 1 }) };
      if (method === 'DELETE') store.dashboards = arr.filter((d: any) => d.id !== body.id);
      else if (method === 'POST' || method === 'PATCH') {
        const item = { id: body.id || uid(), projectId, userId: 'demo-admin-id', ...body };
        const idx = arr.findIndex((d: any) => d.id === item.id);
        if (idx >= 0) arr[idx] = { ...arr[idx], ...item }; else arr.push(item);
      }
      saveStore(store);
      return { ok: true, dashboards: list(store, 'dashboards') };
    }
    case 'admin': {
      const schemes = list(store, 'permissionSchemes');
      if (!schemes.length) schemes.push(defaultPermissionScheme());
      if (method === 'GET') {
        return {
          permissionSchemes: schemes, securityLevels, auditLogs: list(store, 'auditLogs'),
          webhooks: list(store, 'webhooks'), mcpTokens: list(store, 'mcpTokens'),
          guests: list(store, 'guests'), templates: DEFAULT_PROJECT_TEMPLATES,
          securitySettings: store.securitySettings || {},
        };
      }
      const map: Record<string, string> = {
        permissionScheme: 'permissionSchemes', permission_scheme: 'permissionSchemes',
        webhook: 'webhooks', securityLevel: 'securityLevels', guest: 'guests',
      };
      const table = body.action === 'issue_mcp_token' ? 'mcpTokens'
        : body.action?.includes('sso') ? 'securitySettings' : (map[body.entity || ''] || 'permissionSchemes');
      if (table === 'securitySettings') { store.securitySettings = { ...(store.securitySettings || {}), ...body }; saveStore(store); return { ok: true }; }
      const arr = list(store, table);
      if (method === 'DELETE') store[table] = arr.filter((x: any) => x.id !== body.id);
      else if (body.action === 'issue_mcp_token') {
        const token = 'tf_mcp_demo_' + uid().replace(/-/g, '');
        arr.push({ id: uid(), name: body.name || 'Demo token', token, createdAt: new Date().toISOString() });
        saveStore(store);
        return { ok: true, token, mcpTokens: arr };
      } else if (method === 'POST' || method === 'PATCH') {
        const item = { id: body.id || uid(), ...body };
        const idx = arr.findIndex((x: any) => x.id === item.id);
        if (idx >= 0) arr[idx] = { ...arr[idx], ...item }; else arr.push(item);
      }
      saveStore(store);
      return { ok: true, [table]: list(store, table) };
    }
    case 'agents': {
      const arr = list(store, 'agents');
      if (method === 'GET') return { agents: arr, sessions: list(store, 'sessions'), approvals: list(store, 'approvals') };
      const table = body.action?.includes('approv') || body.entity === 'approval' ? 'approvals' : 'sessions';
      const target = body.entity === 'agent' || (method === 'POST' && !body.action) ? arr : list(store, table);
      if (method === 'DELETE' && target === arr) store.agents = arr.filter((a: any) => a.id !== body.id);
      else if (method === 'POST' || method === 'PATCH') {
        const item = { id: body.id || uid(), projectId, status: 'ready_for_review', approvalStatus: 'pending', startedAt: new Date().toISOString(), ...body };
        const idx = target.findIndex((x: any) => x.id === item.id);
        if (idx >= 0) target[idx] = { ...target[idx], ...item }; else target.push(item);
      }
      saveStore(store);
      return { ok: true, agents: arr, sessions: list(store, 'sessions'), approvals: list(store, 'approvals') };
    }
    default:
      return { ok: true };
  }
}
