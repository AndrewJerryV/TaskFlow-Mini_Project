// Jira Cloud parity types — additive to the core TaskFlow model.

export type IssueTypeKind = 'epic' | 'story' | 'task' | 'bug' | 'subtask' | 'incident' | 'service_request' | 'custom';

export interface IssueTypeConfig {
  id: string;
  projectId: string | null;
  name: string;
  kind: IssueTypeKind;
  icon: string;
  color: string;
  isSubtask: boolean;
  isEpic: boolean;
  rank: number;
  workflowName?: string;
}

export type CustomFieldType =
  | 'text'
  | 'number'
  | 'currency'
  | 'percentage'
  | 'date'
  | 'datetime'
  | 'select'
  | 'multiselect'
  | 'cascading'
  | 'user'
  | 'team'
  | 'group'
  | 'url'
  | 'labels'
  | 'checkbox'
  | 'formula';

export interface CustomFieldDefinition {
  id: string;
  projectId: string | null;
  name: string;
  fieldType: CustomFieldType;
  config: {
    options?: string[];
    parentOptions?: Record<string, string[]>;
    precision?: number;
    required?: boolean;
    description?: string;
    outputType?: 'number' | 'text' | 'date' | 'duration';
    format?: 'decimal' | 'currency' | 'percentage';
  };
  formula?: string;
  appliesTo?: string[];
  createdAt?: string;
}

export interface CustomFieldValue {
  id?: string;
  taskId: string;
  fieldId: string;
  value: unknown;
}

export interface JiraWorkItemLink {
  id: string;
  projectId: string;
  sourceTaskId: string;
  targetTaskId: string;
  linkType: 'blocks' | 'is blocked by' | 'relates to' | 'duplicates' | 'clones' | 'depends on';
  createdAt?: string;
}

export interface ChecklistItem {
  id: string;
  taskId: string;
  label: string;
  done: boolean;
  sortOrder: number;
}

export interface JiraTaskExtension {
  issueType?: string;
  epicId?: string | null;
  parentId?: string | null;
  resolution?: string | null;
  storyPoints?: number | null;
  reporterId?: string | null;
  fixVersion?: string | null;
  affectedVersion?: string | null;
  components?: string[];
  environment?: string | null;
  securityLevelId?: string | null;
  rank?: number | null;
  originalEstimateMinutes?: number | null;
  remainingEstimateMinutes?: number | null;
  sprintId?: string | null;
  customFields?: Record<string, unknown>;
  links?: JiraWorkItemLink[];
  checklist?: ChecklistItem[];
}

export interface WorkflowStatus {
  id: string;
  name: string;
  category: 'todo' | 'inprogress' | 'done';
  color: string;
}

export interface WorkflowRule {
  type: 'condition' | 'validator' | 'post-function';
  name: string;
  config?: Record<string, unknown>;
}

export interface WorkflowTransition {
  id: string;
  name: string;
  from: string[];
  to: string;
  rules?: WorkflowRule[];
}

export interface WorkflowDefinition {
  id: string;
  projectId: string;
  name: string;
  statuses: WorkflowStatus[];
  transitions: WorkflowTransition[];
  resolutions: string[];
  published: boolean;
  updatedAt?: string;
}

export type AutomationTriggerType =
  | 'issue_created'
  | 'issue_transitioned'
  | 'issue_updated'
  | 'issue_commented'
  | 'scheduled'
  | 'manual';

export type AutomationActionType =
  | 'assign_issue'
  | 'transition_issue'
  | 'update_field'
  | 'add_comment'
  | 'send_notification'
  | 'set_priority'
  | 'add_label'
  | 'call_agent'
  | 'create_webhook_request';

export interface AutomationRule {
  id: string;
  projectId: string;
  name: string;
  description?: string;
  enabled: boolean;
  trigger: { type: AutomationTriggerType; config?: Record<string, unknown> };
  conditions: Array<{ field: string; operator: string; value: string }>;
  actions: Array<{ type: AutomationActionType; config: Record<string, unknown> }>;
  createdBy?: string | null;
  runCount?: number;
  lastRunAt?: string | null;
  createdAt?: string;
}

export interface AutomationLog {
  id: string;
  ruleId: string;
  projectId: string;
  status: 'success' | 'failed' | 'skipped';
  details: string;
  ranAt: string;
}

export interface JiraSprint {
  id: string;
  projectId: string;
  name: string;
  goal?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  state: 'future' | 'active' | 'completed';
  createdAt?: string;
  completedAt?: string | null;
}

export interface SprintItem {
  sprintId: string;
  taskId: string;
  rank: number;
}

export interface BoardColumn {
  id: string;
  name: string;
  statuses: string[];
  wipLimit?: number | null;
}

export interface BoardSwimlane {
  id: string;
  type: 'assignee' | 'epic' | 'issueType' | 'priority' | 'label' | 'jql';
  value?: string;
}

export interface BoardConfig {
  id: string;
  projectId: string;
  name: string;
  columns: BoardColumn[];
  swimlanes: BoardSwimlane[];
  filter?: string;
  subFilter?: string;
  isDefault: boolean;
}

export interface JiraSavedFilter {
  id: string;
  projectId: string | null;
  userId: string;
  name: string;
  jql: string;
  isShared: boolean;
  createdAt?: string;
}

export interface JiraDashboard {
  id: string;
  projectId: string | null;
  userId: string;
  name: string;
  isShared: boolean;
  isSystem: boolean;
  gadgets: JiraGadget[];
  createdAt?: string;
}

export interface JiraGadget {
  id: string;
  type:
    | 'assigned_to_me'
    | 'activity_stream'
    | 'project_summary'
    | 'burndown'
    | 'burnup'
    | 'velocity'
    | 'cumulative_flow'
    | 'control_chart'
    | 'created_vs_resolved'
    | 'issue_statistics'
    | 'work_distribution'
    | 'deployment_frequency'
    | 'lead_time'
    | 'change_failure_rate'
    | 'mttr'
    | 'forecast'
    | 'traffic_light'
    | 'custom_chart';
  title: string;
  config?: Record<string, unknown>;
}

export interface JiraRelease {
  id: string;
  projectId: string;
  name: string;
  description?: string | null;
  releaseDate?: string | null;
  status: 'unreleased' | 'released' | 'archived';
  isCrossSpace: boolean;
  taskIds?: string[];
}

export interface JiraGoal {
  id: string;
  projectId: string | null;
  title: string;
  description?: string | null;
  ownerId?: string | null;
  targetDate?: string | null;
  status: 'active' | 'completed' | 'archived';
  parentId?: string | null;
  createdAt?: string;
}

export interface CapacityAllocation {
  id: string;
  projectId: string;
  userId: string;
  taskId?: string | null;
  weekStart: string;
  percent: number;
  hours?: number | null;
  category: 'work' | 'leave' | 'on-call' | 'training' | 'maintenance';
  note?: string | null;
}

export interface PermissionSchemeRule {
  permission: string;
  holderType: 'role' | 'group' | 'user';
  holder: string;
}

export interface PermissionScheme {
  id: string;
  name: string;
  projectId: string | null;
  rules: PermissionSchemeRule[];
}

export interface SecurityLevel {
  id: string;
  projectId: string;
  name: string;
  description?: string | null;
  allowedRoles: string[];
  allowedUserIds: string[];
}

export interface JiraAuditLog {
  id: string;
  projectId: string | null;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface JiraAgent {
  id: string;
  projectId: string | null;
  name: string;
  provider: 'rovo' | 'claude' | 'github-copilot' | 'cursor' | 'replit' | 'figma' | 'custom';
  model?: string | null;
  instructions: string;
  skills: string[];
  knowledgeSources: string[];
  createdBy?: string | null;
}

export interface JiraAgentSession {
  id: string;
  agentId: string;
  projectId: string;
  taskId: string | null;
  status: 'running' | 'ready_for_review' | 'waiting_for_input' | 'completed' | 'failed';
  output?: string | null;
  approvalStatus: 'not_required' | 'pending' | 'approved' | 'rejected';
  startedAt: string;
  finishedAt?: string | null;
}

export interface JiraApproval {
  id: string;
  projectId: string;
  taskId: string;
  sessionId?: string | null;
  status: 'pending' | 'approved' | 'rejected';
  requestedBy: string;
  decidedBy?: string | null;
  createdAt: string;
}

export interface JiraWebhook {
  id: string;
  projectId: string;
  url: string;
  events: string[];
  secret: string;
  enabled: boolean;
}

export interface ServiceRequest {
  id: string;
  projectId: string;
  taskId: string;
  customerEmail: string;
  queue: string;
  requestType: 'incident' | 'problem' | 'change' | 'service_request' | 'asset';
  slaMinutes: number;
  dueAt: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed' | 'breached';
}

export interface ProductIdea {
  id: string;
  projectId: string;
  title: string;
  description?: string | null;
  impact: number;
  confidence: number;
  effort: number;
  score: number;
  status: 'new' | 'under_review' | 'accepted' | 'declined';
  createdBy?: string | null;
  createdAt?: string;
}

export interface ProjectTemplate {
  id: string;
  name: string;
  category: string;
  description: string;
  config: {
    issueTypes: string[];
    statuses: string[];
    columns: string[];
    workflows: string[];
  };
}

export interface JiraReportData {
  name: string;
  description: string;
  categories: string[];
  series: Array<{ label: string; values: Array<{ x: string; y: number }> }>;
  summary?: Record<string, number | string>;
  aiSummary?: string;
}
