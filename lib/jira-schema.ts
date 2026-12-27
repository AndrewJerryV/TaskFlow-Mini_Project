/**
 * Idempotent SQL extension that adds Jira Cloud parity entities to a TaskFlow
 * Supabase project. Applied on fresh setup and via /api/setup/upgrade for
 * existing projects (never drops or mutates existing rows).
 */
export const JIRA_SCHEMA_SQL = `
create extension if not exists pgcrypto;

alter table public.tasks
  add column if not exists issue_type text not null default 'Task',
  add column if not exists epic_id uuid,
  add column if not exists parent_id uuid,
  add column if not exists resolution text,
  add column if not exists story_points numeric,
  add column if not exists reporter_id uuid references public.users(id) on delete set null,
  add column if not exists fix_version text,
  add column if not exists affected_version text,
  add column if not exists components text[] not null default '{}'::text[],
  add column if not exists environment text,
  add column if not exists security_level_id uuid,
  add column if not exists rank integer,
  add column if not exists original_estimate_minutes integer,
  add column if not exists remaining_estimate_minutes integer;

create table if not exists public.jira_issue_types (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete cascade,
  name text not null,
  kind text not null default 'custom',
  icon text not null default 'Circle',
  color text not null default '#6366f1',
  is_subtask boolean not null default false,
  is_epic boolean not null default false,
  rank integer not null default 0,
  workflow_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.jira_custom_fields (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete cascade,
  name text not null,
  field_type text not null,
  config jsonb not null default '{}'::jsonb,
  formula text,
  applies_to jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.jira_field_values (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  field_id uuid not null references public.jira_custom_fields(id) on delete cascade,
  value jsonb,
  updated_at timestamptz not null default now(),
  unique (task_id, field_id)
);

create table if not exists public.jira_workflow_schemes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null,
  definition jsonb not null default '{}'::jsonb,
  published boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.jira_automation_rules (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null,
  description text,
  enabled boolean not null default true,
  trigger jsonb not null default '{}'::jsonb,
  conditions jsonb not null default '[]'::jsonb,
  actions jsonb not null default '[]'::jsonb,
  created_by uuid references public.users(id) on delete set null,
  run_count integer not null default 0,
  last_run_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.jira_automation_logs (
  id uuid primary key default gen_random_uuid(),
  rule_id uuid not null references public.jira_automation_rules(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  status text not null,
  details text,
  ran_at timestamptz not null default now()
);

create table if not exists public.jira_sprints (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null,
  goal text,
  start_date date,
  end_date date,
  state text not null default 'future' check (state in ('future','active','completed')),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create table if not exists public.jira_sprint_items (
  sprint_id uuid not null references public.jira_sprints(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  rank integer not null default 0,
  primary key (sprint_id, task_id)
);

create table if not exists public.jira_backlog_ranks (
  project_id uuid not null references public.projects(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  rank integer not null default 0,
  primary key (project_id, task_id)
);

create table if not exists public.jira_board_configs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null default 'Default Board',
  columns jsonb not null default '[]'::jsonb,
  swimlanes jsonb not null default '[]'::jsonb,
  filter text,
  sub_filter text,
  is_default boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.jira_work_item_links (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  source_task_id uuid not null references public.tasks(id) on delete cascade,
  target_task_id uuid not null references public.tasks(id) on delete cascade,
  link_type text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.jira_checklists (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  label text not null,
  done boolean not null default false,
  sort_order integer not null default 0
);

create table if not exists public.jira_saved_filters (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  name text not null,
  jql text not null,
  is_shared boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.jira_dashboards (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  name text not null,
  is_shared boolean not null default false,
  is_system boolean not null default false,
  gadgets jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.jira_releases (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null,
  description text,
  release_date date,
  status text not null default 'unreleased',
  is_cross_space boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.jira_release_issues (
  release_id uuid not null references public.jira_releases(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  primary key (release_id, task_id)
);

create table if not exists public.jira_goals (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete cascade,
  title text not null,
  description text,
  owner_id uuid references public.users(id) on delete set null,
  target_date date,
  status text not null default 'active',
  parent_id uuid references public.jira_goals(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.jira_goal_links (
  goal_id uuid not null references public.jira_goals(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  primary key (goal_id, task_id)
);

create table if not exists public.jira_capacity_allocations (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  task_id uuid references public.tasks(id) on delete set null,
  week_start date not null,
  percent integer not null default 0,
  hours numeric,
  category text not null default 'work',
  note text
);

create table if not exists public.jira_permission_schemes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  project_id uuid references public.projects(id) on delete cascade,
  rules jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.jira_security_levels (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null,
  description text,
  allowed_roles jsonb not null default '[]'::jsonb,
  allowed_user_ids jsonb not null default '[]'::jsonb
);

create table if not exists public.jira_audit_logs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete cascade,
  actor_id uuid references public.users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.jira_agents (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete cascade,
  name text not null,
  provider text not null default 'rovo',
  model text,
  instructions text not null default '',
  skills jsonb not null default '[]'::jsonb,
  knowledge_sources jsonb not null default '[]'::jsonb,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.jira_agent_sessions (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.jira_agents(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  task_id uuid references public.tasks(id) on delete set null,
  status text not null default 'running',
  output text,
  approval_status text not null default 'not_required',
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

create table if not exists public.jira_approvals (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  session_id uuid references public.jira_agent_sessions(id) on delete set null,
  status text not null default 'pending',
  requested_by uuid references public.users(id) on delete set null,
  decided_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.jira_webhooks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  url text not null,
  events jsonb not null default '[]'::jsonb,
  secret text not null,
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.jira_service_requests (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  customer_email text not null,
  queue text not null default 'Default',
  request_type text not null default 'service_request',
  sla_minutes integer not null default 1440,
  due_at timestamptz not null,
  status text not null default 'open'
);

create table if not exists public.jira_ideas (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null,
  description text,
  impact integer not null default 3,
  confidence integer not null default 3,
  effort integer not null default 3,
  score numeric not null default 0,
  status text not null default 'new',
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.jira_project_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  category text not null default 'Software',
  description text,
  config jsonb not null default '{}'::jsonb
);

create table if not exists public.jira_mcp_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  name text not null,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

create index if not exists idx_jira_issue_types_project on public.jira_issue_types(project_id);
create index if not exists idx_jira_custom_fields_project on public.jira_custom_fields(project_id);
create index if not exists idx_jira_field_values_task on public.jira_field_values(task_id);
create index if not exists idx_jira_automation_rules_project on public.jira_automation_rules(project_id);
create index if not exists idx_jira_automation_logs_rule on public.jira_automation_logs(rule_id);
create index if not exists idx_jira_sprints_project on public.jira_sprints(project_id);
create index if not exists idx_jira_sprint_items_sprint on public.jira_sprint_items(sprint_id);
create index if not exists idx_jira_board_configs_project on public.jira_board_configs(project_id);
create index if not exists idx_jira_links_project on public.jira_work_item_links(project_id);
create index if not exists idx_jira_checklists_task on public.jira_checklists(task_id);
create index if not exists idx_jira_filters_user on public.jira_saved_filters(user_id);
create index if not exists idx_jira_dashboards_project on public.jira_dashboards(project_id);
create index if not exists idx_jira_releases_project on public.jira_releases(project_id);
create index if not exists idx_jira_goals_project on public.jira_goals(project_id);
create index if not exists idx_jira_capacity_project on public.jira_capacity_allocations(project_id);
create index if not exists idx_jira_audit_project on public.jira_audit_logs(project_id);
create index if not exists idx_jira_agents_project on public.jira_agents(project_id);
create index if not exists idx_jira_sessions_project on public.jira_agent_sessions(project_id);
create index if not exists idx_jira_webhooks_project on public.jira_webhooks(project_id);
create index if not exists idx_jira_requests_project on public.jira_service_requests(project_id);
create index if not exists idx_jira_ideas_project on public.jira_ideas(project_id);
`;
