import type { Task, User } from '@/types';
import type {
  BoardColumn,
  BoardSwimlane,
  BoardConfig,
  CustomFieldDefinition,
  IssueTypeConfig,
  JiraAuditLog,
  JiraGadget,
  JiraReportData,
  PermissionScheme,
  SecurityLevel,
  WorkflowDefinition,
  AutomationRule,
} from '@/types/jira';

export const DEFAULT_STATUSES = ['To Do', 'In Progress', 'Review', 'Done'];
export const DEFAULT_RESOLUTIONS = ['Done', "Won't Do", 'Duplicate', 'Cannot Reproduce', 'Deferred'];

export const DEFAULT_ISSUE_TYPES: IssueTypeConfig[] = [
  { id: 'type-epic', projectId: null, name: 'Epic', kind: 'epic', icon: 'Zap', color: '#7c3aed', isSubtask: false, isEpic: true, rank: 0 },
  { id: 'type-story', projectId: null, name: 'Story', kind: 'story', icon: 'BookOpen', color: '#22c55e', isSubtask: false, isEpic: false, rank: 1 },
  { id: 'type-task', projectId: null, name: 'Task', kind: 'task', icon: 'CheckSquare', color: '#3b82f6', isSubtask: false, isEpic: false, rank: 2 },
  { id: 'type-bug', projectId: null, name: 'Bug', kind: 'bug', icon: 'Bug', color: '#ef4444', isSubtask: false, isEpic: false, rank: 3 },
  { id: 'type-subtask', projectId: null, name: 'Subtask', kind: 'subtask', icon: 'GitBranch', color: '#64748b', isSubtask: true, isEpic: false, rank: 4 },
  { id: 'type-incident', projectId: null, name: 'Incident', kind: 'incident', icon: 'AlertTriangle', color: '#f97316', isSubtask: false, isEpic: false, rank: 5 },
  { id: 'type-service-request', projectId: null, name: 'Service Request', kind: 'service_request', icon: 'LifeBuoy', color: '#06b6d4', isSubtask: false, isEpic: false, rank: 6 },
];

export const DEFAULT_COLUMNS: BoardColumn[] = [
  { id: 'col-todo', name: 'To Do', statuses: ['To Do'], wipLimit: null },
  { id: 'col-progress', name: 'In Progress', statuses: ['In Progress'], wipLimit: null },
  { id: 'col-review', name: 'Review', statuses: ['Review'], wipLimit: null },
  { id: 'col-done', name: 'Done', statuses: ['Done'], wipLimit: null },
];

export const DEFAULT_SWIMLANES: BoardSwimlane[] = [];

export function defaultBoardConfig(projectId: string): BoardConfig {
  return {
    id: 'default',
    projectId,
    name: 'Default Board',
    columns: DEFAULT_COLUMNS,
    swimlanes: DEFAULT_SWIMLANES,
    isDefault: true,
  };
}

export function defaultWorkflow(projectId: string): WorkflowDefinition {
  return {
    id: 'default',
    projectId,
    name: 'Default Workflow',
    statuses: [
      { id: 'To Do', name: 'To Do', category: 'todo', color: '#94a3b8' },
      { id: 'In Progress', name: 'In Progress', category: 'inprogress', color: '#3b82f6' },
      { id: 'Review', name: 'Review', category: 'inprogress', color: '#f59e0b' },
      { id: 'Done', name: 'Done', category: 'done', color: '#22c55e' },
    ],
    transitions: [
      { id: 't1', name: 'Start Progress', from: ['To Do'], to: 'In Progress', rules: [] },
      { id: 't2', name: 'Submit Review', from: ['In Progress'], to: 'Review', rules: [] },
      { id: 't3', name: 'Reopen', from: ['Review'], to: 'In Progress', rules: [] },
      { id: 't4', name: 'Complete', from: ['To Do', 'In Progress', 'Review'], to: 'Done', rules: [{ type: 'post-function', name: 'Set Resolution = Done' }] },
      { id: 't5', name: 'Reopen from Done', from: ['Done'], to: 'To Do', rules: [{ type: 'post-function', name: 'Clear Resolution' }] },
    ],
    resolutions: DEFAULT_RESOLUTIONS,
    published: true,
  };
}

export const ALL_PERMISSIONS = [
  'Browse Projects',
  'Create Issues',
  'Edit Issues',
  'Delete Issues',
  'Assign Issues',
  'Transition Issues',
  'Add Comments',
  'Manage Sprint',
  'Manage Board',
  'Manage Workflow',
  'Manage Automation',
  'Manage Fields',
  'Manage Permissions',
  'View Sensitive Issues',
  'Manage Releases',
  'Administer Project',
] as const;

export type JiraPermission = (typeof ALL_PERMISSIONS)[number];

export function defaultPermissionScheme(): PermissionScheme {
  const base: PermissionScheme['rules'] = [
    { permission: 'Browse Projects', holderType: 'role', holder: 'Member' },
    { permission: 'Create Issues', holderType: 'role', holder: 'Member' },
    { permission: 'Add Comments', holderType: 'role', holder: 'Member' },
    { permission: 'Assign Issues', holderType: 'role', holder: 'Member' },
    { permission: 'Transition Issues', holderType: 'role', holder: 'Member' },
  ];
  const manager: PermissionScheme['rules'] = [
    { permission: 'Edit Issues', holderType: 'role', holder: 'Manager' },
    { permission: 'Delete Issues', holderType: 'role', holder: 'Manager' },
    { permission: 'Manage Sprint', holderType: 'role', holder: 'Manager' },
    { permission: 'Manage Board', holderType: 'role', holder: 'Manager' },
    { permission: 'Manage Releases', holderType: 'role', holder: 'Manager' },
    { permission: 'View Sensitive Issues', holderType: 'role', holder: 'Manager' },
  ];
  const admin: PermissionScheme['rules'] = ALL_PERMISSIONS.map((permission) => ({
    permission,
    holderType: 'role' as const,
    holder: 'Admin',
  }));
  return {
    id: 'default',
    name: 'Default Permission Scheme',
    projectId: null,
    rules: [...base, ...manager, ...admin],
  };
}

export function hasPermission(
  role: string | undefined,
  permission: JiraPermission,
  scheme: PermissionScheme = defaultPermissionScheme(),
  userId?: string
): boolean {
  return scheme.rules.some((rule) => {
    if (rule.permission !== permission && rule.permission !== '*') return false;
    if (rule.holderType === 'role') return rule.holder === role;
    if (rule.holderType === 'user') return !!userId && rule.holder === userId;
    return false; // groups are resolved by caller when group data is available
  });
}

export function canViewWorkItem(
  task: Task,
  role: string,
  userId: string,
  securityLevels: SecurityLevel[] = []
): boolean {
  if (!task.securityLevelId) return true;
  const level = securityLevels.find((l) => l.id === task.securityLevelId);
  if (!level) return true;
  if (role === 'Admin') return true;
  return level.allowedRoles.includes(role) || level.allowedUserIds.includes(userId);
}

export const DEFAULT_GADGETS: JiraGadget[] = [
  { id: 'g1', type: 'assigned_to_me', title: 'My Assigned Work' },
  { id: 'g2', type: 'activity_stream', title: 'Activity Stream' },
  { id: 'g3', type: 'burndown', title: 'Sprint Burndown' },
  { id: 'g4', type: 'velocity', title: 'Team Velocity' },
];

export const DEFAULT_PROJECT_TEMPLATES = [
  {
    id: 'tpl-scrum',
    name: 'Scrum Software',
    category: 'Software',
    description: 'Sprints, backlog, story points, velocity and burndown.',
    config: { issueTypes: ['Epic', 'Story', 'Task', 'Bug', 'Subtask'], statuses: DEFAULT_STATUSES, columns: DEFAULT_COLUMNS.map((c) => c.name), workflows: ['Scrum Workflow'] },
  },
  {
    id: 'tpl-kanban',
    name: 'Kanban Continuous Flow',
    category: 'Software',
    description: 'Continuous delivery with WIP limits and cumulative flow.',
    config: { issueTypes: ['Task', 'Bug', 'Subtask'], statuses: DEFAULT_STATUSES, columns: DEFAULT_COLUMNS.map((c) => c.name), workflows: ['Kanban Workflow'] },
  },
  {
    id: 'tpl-service',
    name: 'IT Service Desk',
    category: 'IT',
    description: 'Incidents, problems, changes, request queues and SLAs.',
    config: { issueTypes: ['Incident', 'Service Request', 'Problem', 'Change'], statuses: ['Open', 'In Progress', 'Resolved', 'Closed'], columns: ['Open', 'In Progress', 'Resolved', 'Closed'], workflows: ['Service Desk Workflow'] },
  },
  {
    id: 'tpl-marketing',
    name: 'Marketing Campaign',
    category: 'Marketing',
    description: 'Campaign planning, approvals and launch checklists.',
    config: { issueTypes: ['Epic', 'Task', 'Subtask'], statuses: ['To Do', 'In Review', 'Approved', 'Done'], columns: ['To Do', 'In Review', 'Approved', 'Done'], workflows: ['Approval Workflow'] },
  },
  {
    id: 'tpl-agentic',
    name: 'Agentic Engineering',
    category: 'Engineering',
    description: 'Human + AI agent delivery with review and approval gates.',
    config: { issueTypes: ['Epic', 'Story', 'Task', 'Bug', 'Subtask'], statuses: ['To Do', 'With Agent', 'Review', 'Done'], columns: ['To Do', 'With Agent', 'Review', 'Done'], workflows: ['Agent Approval Workflow'] },
  },
];

// ---------------------------------------------------------------------------
// Safe formula evaluator — recursive descent, no eval / new Function
// ---------------------------------------------------------------------------

function numericValue(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const s = v.trim();
    if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
    const date = Date.parse(s);
    if (!Number.isNaN(date)) return date;
  }
  return 0;
}

export function evaluateFormula(
  formula: string,
  values: Record<string, unknown>,
  task?: Partial<Task>
): number | string | null {
  const src = formula.trim();
  if (!src) return null;

  const ctx: Record<string, unknown> = {
    ...values,
    storyPoints: task?.storyPoints,
    priority: task?.priority,
    status: task?.status,
    dueDate: task?.dueDate,
    startDate: task?.startDate,
    createdAt: task?.createdAt,
  };

  let pos = 0;
  const peek = () => src[pos];
  const skipWs = () => { while (pos < src.length && /\s/.test(src[pos])) pos++; };

  function getVar(name: string): number {
    const raw = ctx[name];
    if (raw === undefined) {
      // Case-insensitive fallback over keys
      const key = Object.keys(ctx).find((k) => k.toLowerCase() === name.toLowerCase());
      return numericValue(key ? ctx[key] : 0);
    }
    return numericValue(raw);
  }

  function parsePrimary(): number {
    skipWs();
    const ch = peek();
    if (ch === '(') {
      pos++;
      const v = parseExpr();
      skipWs();
      if (peek() === ')') pos++;
      return v;
    }
    if (ch === '-') { pos++; return -parsePrimary(); }
    if (ch === '+') { pos++; return parsePrimary(); }

    // function call
    const fnMatch = src.slice(pos).match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/);
    if (fnMatch) {
      pos += fnMatch[0].length;
      const args: number[] = [];
      skipWs();
      if (peek() !== ')') {
        do { args.push(parseExpr()); skipWs(); if (peek() === ',') pos++; else break; } while (pos < src.length);
      }
      skipWs();
      if (peek() === ')') pos++;
      const fn = fnMatch[1].toLowerCase();
      switch (fn) {
        case 'min': return Math.min(...args);
        case 'max': return Math.max(...args);
        case 'round': return Math.round(args[0] ?? 0);
        case 'abs': return Math.abs(args[0] ?? 0);
        case 'floor': return Math.floor(args[0] ?? 0);
        case 'ceil': return Math.ceil(args[0] ?? 0);
        case 'daysbetween':
        case 'days': {
          const a = args[0] ?? Date.now();
          const b = args[1] ?? Date.now();
          return Math.round((b - a) / 86400000);
        }
        case 'if': return (args[0] ?? 0) ? (args[1] ?? 0) : (args[2] ?? 0);
        case 'now': return Date.now();
        default: return 0;
      }
    }

    // quoted field name
    const quoted = src.slice(pos).match(/^"([^"]+)"|^'([^']+)'/);
    if (quoted) {
      pos += quoted[0].length;
      return getVar(quoted[1] || quoted[2]);
    }

    // number literal
    const num = src.slice(pos).match(/^\d+(\.\d+)?/);
    if (num) { pos += num[0].length; return Number(num[0]); }

    // identifier / {field}
    const braced = src.slice(pos).match(/^\{([^}]+)\}/);
    if (braced) { pos += braced[0].length; return getVar(braced[1]); }
    const ident = src.slice(pos).match(/^[a-zA-Z_][a-zA-Z0-9_]*/);
    if (ident) {
      pos += ident[0].length;
      const lower = ident[0].toLowerCase();
      if (lower === 'now') return Date.now();
      return getVar(ident[0]);
    }
    pos++;
    return 0;
  }

  function parseMul(): number {
    let left = parsePrimary();
    while (true) {
      skipWs();
      const op = peek();
      if (op === '*' || op === '/' || op === '%') {
        pos++;
        const right = parsePrimary();
        left = op === '*' ? left * right : op === '/' ? (right === 0 ? 0 : left / right) : left % right;
      } else break;
    }
    return left;
  }

  function parseExpr(): number {
    let left = parseMul();
    while (true) {
      skipWs();
      const op = peek();
      if (op === '+' || op === '-') {
        pos++;
        const right = parseMul();
        left = op === '+' ? left + right : left - right;
      } else break;
    }
    return left;
  }

  const result = parseExpr();
  return Number.isFinite(result) ? Math.round(result * 100) / 100 : null;
}

export function computeCustomFieldValues(
  fields: CustomFieldDefinition[],
  stored: Record<string, unknown>,
  task: Partial<Task>
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...stored };
  for (const f of fields) {
    if (f.fieldType === 'formula' && f.formula) {
      out[f.name] = evaluateFormula(f.formula, out, task);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// JQL parser and evaluator
// ---------------------------------------------------------------------------

export interface JqlResult {
  tasks: Task[];
  error: string | null;
  tokens: Array<{ text: string; kind: 'field' | 'operator' | 'value' | 'keyword' | 'function' }>;
}

export const JQL_FIELDS = [
  'project', 'status', 'priority', 'assignee', 'reporter', 'type', 'issuetype',
  'summary', 'title', 'description', 'text', 'labels', 'tags', 'dueDate', 'duedate',
  'created', 'updated', 'sprint', 'epic', 'resolution', 'storyPoints', 'fixVersion',
  'components', 'securityLevel', 'issueKey', 'key',
];
export const JQL_OPERATORS = ['=', '!=', '~', '!~', '<', '<=', '>', '>=', 'IN', 'NOT IN', 'IS EMPTY', 'IS NOT EMPTY', 'WAS', 'CHANGED AFTER', 'ORDER BY'];
export const JQL_FUNCTIONS = ['currentUser()', 'now()', 'startOfDay()', 'startOfWeek()', 'membersOf("group")'];

function splitTopLevel(input: string, sep: 'AND' | 'OR'): string[] {
  const parts: string[] = [];
  let depth = 0, quote: string | null = null, current = '';
  const needle = ` ${sep} `;
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (quote) {
      current += c;
      if (c === quote && input[i - 1] !== '\\') quote = null;
      continue;
    }
    if (c === '"' || c === "'") { quote = c; current += c; continue; }
    if (c === '(') depth++;
    if (c === ')') depth--;
    if (depth === 0 && input.slice(i, i + needle.length).toUpperCase() === needle) {
      parts.push(current.trim());
      current = '';
      i += needle.length - 1;
      continue;
    }
    current += c;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function stripQuotes(s: string): string {
  const t = s.trim();
  return (t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'")) ? t.slice(1, -1) : t;
}

function resolveValue(raw: string, users: User[], currentUserId: string): unknown {
  const v = stripQuotes(raw);
  if (v.toLowerCase() === 'currentuser()') return currentUserId;
  if (v.toLowerCase() === 'now()') return Date.now();
  if (v.toLowerCase() === 'startofday()') { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); }
  const rel = v.match(/^(-?\d+)([dwm])$/i);
  if (rel) {
    const n = Number(rel[1]);
    const unit = rel[2].toLowerCase();
    const ms = unit === 'd' ? 86400000 : unit === 'w' ? 604800000 : 2592000000;
    return Date.now() + n * ms;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return Date.parse(v);
  if (/^\d+(\.\d+)?$/.test(v)) return Number(v);
  const byName = users.find((u) => u.name.toLowerCase() === v.toLowerCase() || u.email.toLowerCase() === v.toLowerCase());
  return byName ? byName.id : v;
}

function getFieldValue(
  task: Task & Record<string, unknown>,
  field: string,
  users: User[]
): unknown {
  const f = field.toLowerCase();
  const userName = (id?: string | null) => users.find((u) => u.id === id)?.name || id || '';
  switch (f) {
    case 'project': return task.projectId;
    case 'status': return task.status;
    case 'priority': return task.priority;
    case 'assignee': return task.assigneeId;
    case 'reporter': return task.reporterId || '';
    case 'type': case 'issuetype': return task.issueType || 'Task';
    case 'summary': case 'title': return task.title;
    case 'description': return task.description || '';
    case 'text': return [task.title, task.description, ...(task.tags || [])].join(' ');
    case 'labels': case 'tags': return task.tags || [];
    case 'duedate': return task.dueDate ? Date.parse(task.dueDate) : null;
    case 'created': return Date.parse(task.createdAt);
    case 'updated': return Date.parse(task.updatedAt);
    case 'sprint': return task.sprintId || '';
    case 'epic': return task.epicId || '';
    case 'resolution': return task.resolution || '';
    case 'storypoints': return task.storyPoints ?? null;
    case 'fixversion': return task.fixVersion || '';
    case 'components': return task.components || [];
    case 'securitylevel': return task.securityLevelId || '';
    case 'key': case 'issuekey': return task.id;
    default: {
      const cf = task.customFields?.[field];
      if (cf !== undefined) return cf;
      return (task as Record<string, unknown>)[field];
    }
  }
}

function compareValues(actual: unknown, op: string, expected: unknown): boolean {
  const upper = op.toUpperCase();
  if (upper === 'IS EMPTY') return actual === null || actual === undefined || actual === '' || (Array.isArray(actual) && actual.length === 0);
  if (upper === 'IS NOT EMPTY') return !compareValues(actual, 'IS EMPTY', expected);

  if (upper === 'IN' || upper === 'NOT IN') {
    const list = Array.isArray(expected) ? expected : [expected].flat();
    const hit = list.some((v) => compareValues(actual, '=', v));
    return upper === 'IN' ? hit : !hit;
  }
  if (upper === '~' || upper === '!~') {
    const hay = Array.isArray(actual) ? actual.join(' ') : String(actual ?? '').toLowerCase();
    const hit = hay.toLowerCase().includes(String(expected ?? '').toLowerCase().replace(/\*/g, ''));
    return upper === '~' ? hit : !hit;
  }
  if (upper === 'WAS' || upper.startsWith('CHANGED')) {
    // Historical change search: approximate via recent update timestamp
    const ts = typeof actual === 'number' ? actual : Date.parse(String(actual ?? ''));
    const threshold = typeof expected === 'number' ? expected : 0;
    return !Number.isNaN(ts) && ts >= threshold;
  }
  const a = Array.isArray(actual) ? actual.map(String) : actual;
  const e = expected;
  switch (upper) {
    case '=': return Array.isArray(a) ? a.includes(String(e)) : String(a ?? '').toLowerCase() === String(e ?? '').toLowerCase() || (typeof a === 'number' && Number(e) === a);
    case '!=': return !compareValues(a, '=', e);
    case '<': return Number(a) < Number(e);
    case '<=': return Number(a) <= Number(e);
    case '>': return Number(a) > Number(e);
    case '>=': return Number(a) >= Number(e);
    default: return false;
  }
}

function parseClause(
  clause: string,
  task: Task & Record<string, unknown>,
  users: User[],
  currentUserId: string
): boolean {
  let c = clause.trim().replace(/^\((.*)\)$/, '$1').trim();
  if (!c) return true;
  const orParts = splitTopLevel(c, 'OR');
  if (orParts.length > 1) return orParts.some((p) => parseClause(p, task, users, currentUserId));
  const andParts = splitTopLevel(c, 'AND');
  if (andParts.length > 1) return andParts.every((p) => parseClause(p, task, users, currentUserId));

  const orderIdx = c.toUpperCase().indexOf('ORDER BY');
  if (orderIdx >= 0) c = c.slice(0, orderIdx).trim();

  const m = c.match(/^([A-Za-z_][A-Za-z0-9_ ]*?)\s+(IS NOT EMPTY|IS EMPTY|NOT IN|CHANGED AFTER|WAS|IN|>=|<=|!=|!~|=|~|>|<)\s*(.*)$/i);
  if (!m) {
    // Full-text fallback
    const terms = stripQuotes(c).toLowerCase().split(/\s+/).filter(Boolean);
    const hay = [task.title, task.description, ...(task.tags || [])].join(' ').toLowerCase();
    return terms.every((t) => hay.includes(t));
  }
  const [, field, rawOp, rawVal] = m;
  const op = rawOp.toUpperCase();
  const expected = op === 'IN' || op === 'NOT IN'
    ? rawVal.replace(/^\((.*)\)$/, '$1').split(',').map((v) => resolveValue(v, users, currentUserId))
    : resolveValue(rawVal, users, currentUserId);
  const actual = getFieldValue(task, field.trim(), users);
  return compareValues(actual, op, expected);
}

export function evaluateJQL(
  query: string,
  tasks: Task[],
  users: User[],
  currentUserId: string
): JqlResult {
  const tokens: JqlResult['tokens'] = [];
  const trimmed = query.trim();
  let error: string | null = null;
  for (const part of trimmed.split(/(\s+)/)) {
    const p = part.trim();
    if (!p) continue;
    const up = p.toUpperCase();
    if (JQL_FIELDS.some((f) => f.toLowerCase() === up.toLowerCase())) tokens.push({ text: p, kind: 'field' });
    else if (JQL_OPERATORS.some((o) => o.toUpperCase() === up)) tokens.push({ text: p, kind: 'operator' });
    else if (['AND', 'OR', 'NOT', 'ORDER', 'BY', 'ASC', 'DESC'].includes(up)) tokens.push({ text: p, kind: 'keyword' });
    else if (/\(\)$/.test(p)) tokens.push({ text: p, kind: 'function' });
    else tokens.push({ text: p, kind: 'value' });
  }

  if (!trimmed) return { tasks, error: null, tokens };

  // Validate syntax: every non-ORDER BY segment must contain a recognized operator
  const orderMatch = trimmed.match(/ORDER BY\s+([A-Za-z_][A-Za-z0-9_]*)(?:\s+(ASC|DESC))?/i);
  const body = orderMatch ? trimmed.slice(0, orderMatch.index).trim() : trimmed;
  const clauses = splitTopLevel(body.replace(/^\((.*)\)$/, '$1'), 'AND').flatMap((x) => splitTopLevel(x, 'OR'));
  for (const clause of clauses) {
    const clean = clause.trim().replace(/^\(|\)$/g, '').trim();
    if (!clean) continue;
    if (!/(IS NOT EMPTY|IS EMPTY|NOT IN|CHANGED AFTER|WAS|IN|>=|<=|!=|!~|=|~|>|<)/i.test(clean)) {
      error = `Cannot parse clause: "${clean}". Expected field operator value (e.g. status = "In Progress").`;
      break;
    }
  }
  if (error) return { tasks: [], error, tokens };

  let matched = tasks.filter((t) => parseClause(trimmed, t as Task & Record<string, unknown>, users, currentUserId));

  if (orderMatch) {
    const field = orderMatch[1];
    const dir = (orderMatch[2] || 'ASC').toUpperCase() === 'DESC' ? -1 : 1;
    matched = [...matched].sort((a, b) => {
      const av = getFieldValue(a as Task & Record<string, unknown>, field, users);
      const bv = getFieldValue(b as Task & Record<string, unknown>, field, users);
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
      return String(av ?? '').localeCompare(String(bv ?? '')) * dir;
    });
  }
  return { tasks: matched, error: null, tokens };
}

/** Heuristic natural language -> JQL translation (no external LLM required). */
export function naturalLanguageToJql(input: string): string {
  let jql = '';
  const lower = input.toLowerCase();
  if (/my|assigned to me|mine/.test(lower)) jql += 'assignee = currentUser()';
  if (/bug|bugs/.test(lower)) jql += (jql ? ' AND ' : '') + 'issuetype = Bug';
  if (/story|stories/.test(lower)) jql += (jql ? ' AND ' : '') + 'issuetype = Story';
  if (/epic/.test(lower)) jql += (jql ? ' AND ' : '') + 'issuetype = Epic';
  if (/critical|urgent/.test(lower)) jql += (jql ? ' AND ' : '') + 'priority IN (Critical, High)';
  if (/high priority/.test(lower)) jql += (jql ? ' AND ' : '') + 'priority = High';
  if (/overdue/.test(lower)) jql += (jql ? ' AND ' : '') + 'duedate < now() AND status != Done';
  if (/done|completed|closed/.test(lower)) jql += (jql ? ' AND ' : '') + 'status = Done';
  if (/in progress|active/.test(lower)) jql += (jql ? ' AND ' : '') + 'status = "In Progress"';
  if (/unassigned/.test(lower)) jql += (jql ? ' AND ' : '') + 'assignee IS EMPTY';
  if (/this week|last 7 days|past 7/.test(lower)) jql += (jql ? ' AND ' : '') + 'created >= -7d';
  if (/last 30 days|this month/.test(lower)) jql += (jql ? ' AND ' : '') + 'created >= -30d';
  const quoted = input.match(/"([^"]+)"/);
  if (quoted) jql += (jql ? ' AND ' : '') + `text ~ "${quoted[1]}"`;
  return jql || 'ORDER BY updated DESC';
}

// ---------------------------------------------------------------------------
// Automation evaluation
// ---------------------------------------------------------------------------

export interface AutomationContext {
  task: Task & Record<string, unknown>;
  users: User[];
  actorId: string;
  event: string;
}

export function evaluateAutomationRule(rule: AutomationRule, ctx: AutomationContext): { matched: boolean; reason: string } {
  const trigger = rule.trigger || { type: 'manual' };
  const eventMatch = trigger.type === 'issue_created' ? ctx.event === 'created'
    : trigger.type === 'issue_transitioned' ? ctx.event === 'transitioned'
    : trigger.type === 'issue_updated' ? ctx.event === 'updated'
    : trigger.type === 'issue_commented' ? ctx.event === 'commented'
    : trigger.type === 'scheduled' || trigger.type === 'manual' ? true
    : false;
  if (!eventMatch) return { matched: false, reason: 'Trigger did not match' };
  if (trigger.config?.status && ctx.task.status !== trigger.config.status) return { matched: false, reason: 'Trigger status filter' };

  for (const cond of rule.conditions || []) {
    const val = getFieldValue(ctx.task, cond.field, ctx.users);
    const expected = resolveValue(cond.value, ctx.users, ctx.actorId);
    if (!compareValues(val, cond.operator, expected)) return { matched: false, reason: `Condition failed: ${cond.field} ${cond.operator} ${cond.value}` };
  }
  return { matched: true, reason: 'Conditions satisfied' };
}

export function applyAutomationActions(
  actions: AutomationRule['actions'],
  ctx: AutomationContext
): { patch: Record<string, unknown>; comments: string[]; notifications: Array<{ userId: string; message: string }> } {
  const patch: Record<string, unknown> = {};
  const comments: string[] = [];
  const notifications: Array<{ userId: string; message: string }> = [];
  for (const action of actions || []) {
    const cfg = action.config || {};
    switch (action.type) {
      case 'assign_issue': patch.assigneeId = cfg.assigneeId || ctx.actorId; break;
      case 'transition_issue': patch.status = cfg.status; break;
      case 'set_priority': patch.priority = cfg.priority; break;
      case 'update_field': patch[String(cfg.field || '')] = cfg.value; break;
      case 'add_label': patch.tags = Array.from(new Set([...(ctx.task.tags || []), String(cfg.label || '')])); break;
      case 'add_comment': comments.push(String(cfg.comment || 'Automated update')); break;
      case 'send_notification':
        notifications.push({ userId: String(cfg.userId || ctx.task.assigneeId || ctx.actorId), message: String(cfg.message || `Automation: ${ctx.task.title}`) });
        break;
      case 'call_agent': comments.push(`[Agent action requested: ${String(cfg.instructions || 'Review this work item')}]`); break;
      case 'create_webhook_request': break; // handled by the route
      default: break;
    }
  }
  return { patch, comments, notifications };
}

// ---------------------------------------------------------------------------
// Report / chart computation helpers
// ---------------------------------------------------------------------------

function isoDay(d: Date): string { return d.toISOString().slice(0, 10); }

function daysBetween(a: Date, b: Date): number { return Math.round((b.getTime() - a.getTime()) / 86400000); }

export function computeReport(
  type: JiraGadget['type'],
  tasks: Task[],
  users: User[],
  options: { sprintStart?: string; sprintEnd?: string; projectKey?: string } = {}
): JiraReportData {
  const now = new Date();
  const start = options.sprintStart ? new Date(options.sprintStart) : new Date(now.getTime() - 14 * 86400000);
  const end = options.sprintEnd ? new Date(options.sprintEnd) : now;
  const totalPoints = (t: Task) => t.storyPoints ?? 1;

  switch (type) {
    case 'burndown': {
      const days = Math.max(1, Math.min(30, daysBetween(start, end)));
      const series = Array.from({ length: days + 1 }, (_, i) => {
        const day = new Date(start.getTime() + i * 86400000);
        const remaining = tasks
          .filter((t) => new Date(t.createdAt) <= day)
          .reduce((sum, t) => sum + (new Date(t.updatedAt) <= day && t.status === 'Done' ? 0 : totalPoints(t)), 0);
        return { x: isoDay(day), y: remaining };
      });
      return { name: 'Burndown Chart', description: 'Remaining work vs ideal trend', categories: ['Agile'], series: [{ label: 'Remaining', values: series }] };
    }
    case 'burnup': {
      const days = Math.max(1, Math.min(30, daysBetween(start, end)));
      const total = tasks.reduce((s, t) => s + totalPoints(t), 0);
      const series = Array.from({ length: days + 1 }, (_, i) => {
        const day = new Date(start.getTime() + i * 86400000);
        const done = tasks.filter((t) => t.status === 'Done' && new Date(t.updatedAt) <= day).reduce((s, t) => s + totalPoints(t), 0);
        return { x: isoDay(day), y: done };
      });
      return { name: 'Burnup Chart', description: 'Completed work against total scope', categories: ['Agile'], series: [{ label: 'Completed', values: series }, { label: 'Scope', values: series.map((p) => ({ x: p.x, y: total })) }] };
    }

    case 'velocity': {
      const byWeek = new Map<string, number>();
      for (const t of tasks) {
        if (t.status !== 'Done') continue;
        const d = new Date(t.updatedAt);
        const wk = isoDay(new Date(d.getTime() - d.getDay() * 86400000));
        byWeek.set(wk, (byWeek.get(wk) || 0) + totalPoints(t));
      }
      return { name: 'Velocity Chart', description: 'Completed story points per week', categories: ['Agile'], series: [{ label: 'Completed', values: [...byWeek.entries()].sort().map(([x, y]) => ({ x, y })) }] };
    }
    case 'cumulative_flow': {
      const statuses = ['To Do', 'In Progress', 'Review', 'Done'];
      const days = 14;
      return {
        name: 'Cumulative Flow Diagram',
        description: 'Work item counts by status over time',
        categories: ['Agile'],
        series: statuses.map((status) => ({
          label: status,
          values: Array.from({ length: days + 1 }, (_, i) => {
            const day = new Date(now.getTime() - (days - i) * 86400000);
            return { x: isoDay(day), y: tasks.filter((t) => t.status === status && new Date(t.createdAt) <= day).length };
          }),
        })),
      };
    }
    case 'control_chart': {
      const series = tasks.filter((t) => t.status === 'Done').map((t) => ({ x: isoDay(new Date(t.updatedAt)), y: Math.max(1, daysBetween(new Date(t.createdAt), new Date(t.updatedAt))) }));
      return { name: 'Control Chart', description: 'Cycle time per completed item', categories: ['Agile'], series: [{ label: 'Cycle days', values: series.sort((a, b) => a.x.localeCompare(b.x)) }] };
    }
    case 'created_vs_resolved': {
      const days = 14;
      const values = Array.from({ length: days + 1 }, (_, i) => {
        const day = new Date(now.getTime() - (days - i) * 86400000);
        return {
          x: isoDay(day),
          y: tasks.filter((t) => isoDay(new Date(t.createdAt)) <= isoDay(day)).length,
        };
      });
      const resolved = Array.from({ length: days + 1 }, (_, i) => {
        const day = new Date(now.getTime() - (days - i) * 86400000);
        return { x: isoDay(day), y: tasks.filter((t) => t.status === 'Done' && isoDay(new Date(t.updatedAt)) <= isoDay(day)).length };
      });
      return { name: 'Created vs Resolved', description: 'Backlog growth vs delivery', categories: ['Issue analysis'], series: [{ label: 'Created', values }, { label: 'Resolved', values: resolved }] };
    }
    case 'issue_statistics':
    case 'work_distribution': {
      const counts = new Map<string, number>();
      for (const t of tasks) counts.set(t.status, (counts.get(t.status) || 0) + 1);
      return { name: type === 'issue_statistics' ? 'Issue Statistics' : 'Work Distribution', description: 'Counts by status', categories: ['Issue analysis'], series: [{ label: 'Issues', values: [...counts.entries()].map(([x, y]) => ({ x, y })) }] };
    }
    case 'forecast': {
      const done = tasks.filter((t) => t.status === 'Done');
      const avg = done.length ? done.reduce((s, t) => s + Math.max(1, daysBetween(new Date(t.createdAt), new Date(t.updatedAt))), 0) / done.length : 3;
      const remaining = tasks.filter((t) => t.status !== 'Done').length;
      return { name: 'Forecast Timeline', description: 'Estimated completion based on historical cycle time', categories: ['Forecast'], series: [{ label: 'Forecast', values: [{ x: 'Remaining', y: remaining }, { x: 'Days to clear', y: Math.ceil(remaining * avg / Math.max(1, users.length)) }] }], summary: { avgCycleDays: Math.round(avg), remaining } };
    }
    case 'traffic_light': {
      const overdue = tasks.filter((t) => t.dueDate && new Date(t.dueDate) < now && t.status !== 'Done').length;
      const atRisk = tasks.filter((t) => t.dueDate && new Date(t.dueDate) >= now && daysBetween(now, new Date(t.dueDate)) <= 3 && t.status !== 'Done').length;
      const healthy = tasks.length - overdue - atRisk;
      return { name: 'Traffic Light Report', description: 'Health of issues by due date', categories: ['Management'], series: [{ label: 'Issues', values: [{ x: 'On Track', y: healthy }, { x: 'At Risk', y: atRisk }, { x: 'Overdue', y: overdue }] }] };
    }
    case 'deployment_frequency':
    case 'lead_time':
    case 'change_failure_rate':
    case 'mttr': {
      const done = tasks.filter((t) => t.status === 'Done');
      const avgLead = done.length ? done.reduce((s, t) => s + Math.max(1, daysBetween(new Date(t.createdAt), new Date(t.updatedAt))), 0) / done.length : 0;
      const labels: Record<string, string> = {
        deployment_frequency: 'Deployments / week',
        lead_time: 'Lead time (days)',
        change_failure_rate: 'Failed changes (%)',
        mttr: 'Mean time to restore (hours)',
      };
      return { name: labels[type], description: 'DevOps / DORA metric derived from completed work', categories: ['DevOps'], series: [{ label: labels[type], values: [{ x: 'Current', y: Math.round(type === 'lead_time' ? avgLead : type === 'change_failure_rate' ? 0 : done.length) }] }] };
    }
    default: {
      const byAssignee = new Map<string, number>();
      for (const t of tasks) {
        const name = users.find((u) => u.id === t.assigneeId)?.name || 'Unassigned';
        byAssignee.set(name, (byAssignee.get(name) || 0) + 1);
      }
      return { name: 'Issue Summary', description: 'Issues by assignee', categories: ['Management'], series: [{ label: 'Issues', values: [...byAssignee.entries()].map(([x, y]) => ({ x, y })) }] };
    }
  }
}

export function generateReportInsight(report: JiraReportData): string {
  const flat = report.series.flatMap((s) => s.values);
  if (!flat.length) return `No data yet for ${report.name}.`;
  const total = flat.reduce((s, p) => s + p.y, 0);
  const peak = flat.reduce((a, b) => (b.y > a.y ? b : a), flat[0]);
  return `${report.name}: ${flat.length} data points, total ${Math.round(total)}, peak "${peak.x}" at ${Math.round(peak.y)}.`;
}

export function writeAuditLog(
  supabase: { from: (table: string) => any },
  entry: Omit<JiraAuditLog, 'id' | 'createdAt'>
): Promise<unknown> {
  return supabase.from('jira_audit_logs').insert({
    project_id: entry.projectId,
    actor_id: entry.actorId,
    action: entry.action,
    entity_type: entry.entityType,
    entity_id: entry.entityId,
    details: entry.details || {},
  });
}
