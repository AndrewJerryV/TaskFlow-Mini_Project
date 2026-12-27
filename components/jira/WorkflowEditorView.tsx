'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type { Task, User } from '@/types';
import type { WorkflowDefinition, WorkflowStatus, WorkflowTransition, AutomationRule } from '@/types/jira';
import { jiraRequest } from '@/lib/jira-client';
import { defaultWorkflow } from '@/lib/jira-core';
import { useToast } from '@/components/ui/Toast';
import { ArrowRight, Bot, CheckCircle2, GitBranch, Play, Plus, Trash2, Workflow as WorkflowIcon, Zap } from 'lucide-react';

interface Props { projectId: string; tasks?: Task[]; users?: User[]; onRefresh?: () => void }

const TABS = ['Workflow editor', 'Automation', 'Approvals'] as const;
type Tab = typeof TABS[number];

export default function WorkflowEditorView({ projectId, tasks = [], onRefresh }: Props) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<Tab>('Workflow editor');
  const [workflows, setWorkflows] = useState<WorkflowDefinition[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [rules, setRules] = useState<AutomationRule[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [approvals, setApprovals] = useState<any[]>([]);
  const [nlText, setNlText] = useState('');
  const [diagram, setDiagram] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await jiraRequest<any>(`/api/jira/workflows?projectId=${encodeURIComponent(projectId)}`);
      const wfs: WorkflowDefinition[] = (data.workflows || []).map((w: any) => ({
        id: w.id || 'default',
        projectId,
        name: w.name || 'Workflow',
        statuses: w.definition?.statuses || defaultWorkflow(projectId).statuses,
        transitions: w.definition?.transitions || defaultWorkflow(projectId).transitions,
        resolutions: w.definition?.resolutions || defaultWorkflow(projectId).resolutions,
        published: w.published ?? true,
      }));
      setWorkflows(wfs);
      setSelectedId(wfs[0]?.id || '');
      setRules(data.rules || []);
      setLogs(data.logs || []);
      setApprovals(data.approvals || []);
    } catch {
      setWorkflows([defaultWorkflow(projectId)]);
    }
  }, [projectId]);

  useEffect(() => { load(); }, [load]);

  const selected = workflows.find((w) => w.id === selectedId) || workflows[0] || defaultWorkflow(projectId);

  const persistWorkflow = async (wf: WorkflowDefinition) => {
    setBusy(true);
    try {
      if (wf.id === 'default') {
        await jiraRequest('/api/jira/workflows', { method: 'POST', body: { entity: 'workflow', name: wf.name, definition: { statuses: wf.statuses, transitions: wf.transitions, resolutions: wf.resolutions }, published: true } });
      } else {
        await jiraRequest('/api/jira/workflows', { method: 'POST', body: { entity: 'workflow', id: wf.id, name: wf.name, definition: { statuses: wf.statuses, transitions: wf.transitions, resolutions: wf.resolutions }, published: wf.published } });
      }
      showToast?.({ type: 'success', message: 'Workflow published' });
      load();
    } catch (e: any) { showToast?.({ type: 'error', message: e?.message }); }
    finally { setBusy(false); }
  };

  const updateSelected = (mutate: (wf: WorkflowDefinition) => WorkflowDefinition) => {
    setWorkflows((prev) => prev.map((w) => (w.id === selected.id ? mutate(w) : w)));
  };

  const runAutomation = async () => {
    setBusy(true);
    try {
      const res = await jiraRequest<any>('/api/jira/workflows', { method: 'POST', body: { action: 'run' } });
      showToast?.({ type: 'success', message: `Automation applied to ${res.applied} work item(s)` });
      load();
      onRefresh?.();
    } catch (e: any) { showToast?.({ type: 'error', message: e?.message }); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-4 max-w-6xl">
      <div className="flex gap-1 border-b border-gray-200 dark:border-gray-700">
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`px-3 py-2 text-sm border-b-2 ${tab === t ? 'border-indigo-600 text-indigo-600 dark:text-indigo-300' : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'}`}>{t}</button>
        ))}
      </div>

      {tab === 'Workflow editor' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <select value={selected.id} onChange={(e) => setSelectedId(e.target.value)} className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-2 py-1.5">
              {workflows.map((w) => <option key={w.id} value={w.id}>{w.name}{w.published ? '' : ' (draft)'}</option>)}
            </select>
            <button onClick={() => updateSelected((w) => ({ ...w, published: !w.published }))} className="text-sm px-3 py-1.5 rounded border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200">
              {selected.published ? 'Unpublish' : 'Publish'}
            </button>
            <button onClick={() => setDiagram((v) => !v)} className="text-sm px-3 py-1.5 rounded border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200">{diagram ? 'Text view' : 'Diagram view'}</button>
            <button disabled={busy} onClick={() => persistWorkflow(selected)} className="text-sm px-3 py-1.5 rounded bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50">Save & publish</button>
            <span className="text-xs text-gray-500">Affected projects: this project</span>
          </div>

          {diagram ? (
            <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4 overflow-x-auto">
              <div className="flex items-center gap-4 flex-wrap">
                {selected.statuses.map((s, i) => (
                  <React.Fragment key={s.id}>
                    <div className="flex flex-col items-center">
                      <div className="rounded-lg border-2 px-4 py-2 text-sm font-medium text-gray-800 dark:text-gray-100" style={{ borderColor: s.color }}>{s.name}</div>
                      <input
                        className="mt-1 w-28 text-[11px] rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300 px-1"
                        defaultValue={s.name}
                        onBlur={(e) => updateSelected((w) => ({ ...w, statuses: w.statuses.map((x) => (x.id === s.id ? { ...x, name: e.target.value } : x)) }))}
                      />
                    </div>
                    {i < selected.statuses.length - 1 && <ArrowRight size={16} className="text-gray-400" />}
                  </React.Fragment>
                ))}
              </div>
              <div className="mt-4 space-y-1">
                <div className="text-xs font-semibold uppercase text-gray-500">Transitions</div>
                {selected.transitions.map((t) => (
                  <div key={t.id} className="flex flex-wrap items-center gap-2 text-sm text-gray-700 dark:text-gray-200">
                    <GitBranch size={13} className="text-gray-400" />
                    <span className="font-medium">{t.name}</span>
                    <span className="text-xs text-gray-500">{t.from.join(' / ')} → {t.to}</span>
                    {t.rules?.map((r, ri) => <span key={ri} className="text-[10px] rounded bg-gray-100 dark:bg-gray-700 px-1.5">{r.type}: {r.name}</span>)}
                    <button onClick={() => updateSelected((w) => ({ ...w, transitions: w.transitions.filter((x) => x.id !== t.id) }))} className="text-gray-400 hover:text-red-500"><Trash2 size={12} /></button>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4 font-mono text-sm text-gray-800 dark:text-gray-100 whitespace-pre-wrap">
              {`workflow ${selected.name} {\n`}
              {selected.statuses.map((s) => `  status "${s.name}" (${s.category})\n`).join('')}
              {'\n'}
              {selected.transitions.map((t) => `  transition "${t.name}": ${t.from.join(' | ')} -> ${t.to}${t.rules?.length ? ` rules [${t.rules.map((r) => `${r.type}:${r.name}`).join(', ')}]` : ''}\n`).join('')}
              {`}`}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => updateSelected((w) => ({ ...w, statuses: [...w.statuses, { id: `s-${Date.now()}`, name: 'New status', category: 'inprogress', color: '#8b5cf6' } as WorkflowStatus] }))}
              className="text-sm px-3 py-1.5 rounded border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200"
            ><Plus size={13} className="inline" /> Add status</button>
            <button
              onClick={() => updateSelected((w) => ({ ...w, transitions: [...w.transitions, { id: `t-${Date.now()}`, name: 'New transition', from: ['To Do'], to: w.statuses[0]?.id || 'To Do', rules: [] } as WorkflowTransition] }))}
              className="text-sm px-3 py-1.5 rounded border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200"
            ><Plus size={13} className="inline" /> Add transition</button>
            <select
              className="text-sm rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 px-2"
              value=""
              onChange={(e) => {
                const [transitionId, ruleName, ruleType] = e.target.value.split('|');
                if (!transitionId) return;
                updateSelected((w) => ({
                  ...w,
                  transitions: w.transitions.map((t) => t.id === transitionId ? { ...t, rules: [...(t.rules || []), { type: ruleType as any, name: ruleName }] } : t),
                }));
              }}
            >
              <option value="">Add rule to transition…</option>
              {[
                ['Condition: field required', 'condition'],
                ['Validator: description required', 'validator'],
                ['Post-function: Set Resolution = Done', 'post-function'],
                ['Post-function: Notify assignee', 'post-function'],
              ].map(([label, type]) => (
                <option key={label} value={`${selected.transitions[0]?.id || ''}|${label}|${type}`}>{label} (first transition)</option>
              ))}
            </select>
          </div>
        </div>
      )}

      {tab === 'Automation' && (
        <div className="space-y-3">
          <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
            <div className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-2 flex items-center gap-2"><Zap size={15} /> Create rule with natural language</div>
            <div className="flex flex-wrap gap-2">
              <input
                value={nlText}
                onChange={(e) => setNlText(e.target.value)}
                placeholder='e.g. When a high priority bug is created, assign it and add comment "triaged"'
                className="flex-1 min-w-[280px] rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 px-3 py-2 text-sm"
              />
              <button
                disabled={busy || !nlText.trim()}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await jiraRequest('/api/jira/workflows', { method: 'POST', body: { action: 'fromNaturalLanguage', text: nlText } });
                    setNlText('');
                    showToast?.({ type: 'success', message: 'Rule created from description' });
                    load();
                  } catch (e: any) { showToast?.({ type: 'error', message: e?.message }); }
                  finally { setBusy(false); }
                }}
                className="rounded bg-indigo-600 text-white text-sm px-3 py-2 hover:bg-indigo-700 disabled:opacity-50"
              >Generate rule</button>
              <button disabled={busy} onClick={runAutomation} className="inline-flex items-center gap-1 rounded border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 text-sm px-3 py-2"><Play size={13} /> Run all rules</button>
            </div>
          </div>

          <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg">
            <div className="px-4 py-2 border-b border-gray-200 dark:border-gray-700 text-sm font-semibold text-gray-700 dark:text-gray-200">Rules ({rules.length})</div>
            <div className="p-2">
              {rules.length === 0 && <div className="text-sm text-gray-500 p-2">No rules yet — generate one above.</div>}
              {rules.map((r) => (
                <div key={r.id} className="flex flex-wrap items-center gap-2 text-sm rounded px-2 py-1.5 hover:bg-gray-50 dark:hover:bg-gray-700/50">
                  <Bot size={14} className="text-indigo-500" />
                  <span className="font-medium text-gray-800 dark:text-gray-100">{r.name}</span>
                  <span className="text-xs text-gray-500">trigger: {String(r.trigger?.type || 'manual')}</span>
                  <span className="text-xs text-gray-500">{(r.conditions || []).length} conditions · {(r.actions || []).length} actions</span>
                  <span className="text-xs text-gray-400 ml-auto">runs: {r.runCount ?? 0}</span>
                  <button
                    onClick={async () => { await jiraRequest('/api/jira/workflows', { method: 'POST', body: { entity: 'automation', id: r.id, enabled: !r.enabled, name: r.name, trigger: r.trigger, conditions: r.conditions, actions: r.actions } }).catch(() => null); load(); }}
                    className={`text-xs rounded px-2 py-0.5 ${r.enabled ? 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300' : 'bg-gray-100 dark:bg-gray-700 text-gray-500'}`}
                  >{r.enabled ? 'enabled' : 'disabled'}</button>
                  <button onClick={async () => { await jiraRequest('/api/jira/workflows', { method: 'DELETE', body: { entity: 'automation', id: r.id } }).catch(() => null); load(); }} className="text-gray-400 hover:text-red-500"><Trash2 size={13} /></button>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg">
            <div className="px-4 py-2 border-b border-gray-200 dark:border-gray-700 text-sm font-semibold text-gray-700 dark:text-gray-200">Execution audit log</div>
            <div className="p-2 max-h-56 overflow-y-auto">
              {logs.length === 0 && <div className="text-sm text-gray-500 p-2">No runs recorded yet.</div>}
              {logs.map((l) => (
                <div key={l.id} className="flex items-center gap-2 text-xs py-1 border-b border-gray-100 dark:border-gray-700 last:border-0">
                  <CheckCircle2 size={12} className={l.status === 'success' ? 'text-green-500' : 'text-red-500'} />
                  <span className="text-gray-600 dark:text-gray-300 flex-1 truncate">{l.details}</span>
                  <span className="text-gray-400">{new Date(l.ranAt || l.ran_at).toLocaleString()}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'Approvals' && (
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
          <div className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-3 flex items-center gap-2"><WorkflowIcon size={15} /> Human-in-the-loop approvals</div>
          {approvals.length === 0 && <div className="text-sm text-gray-500">No approval requests. Create one from an agent session in the Agents tab.</div>}
          {approvals.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center gap-2 text-sm border-b border-gray-100 dark:border-gray-700 py-2 last:border-0">
              <span className="flex-1 truncate text-gray-700 dark:text-gray-200">Approval for task {(a.taskId || '').slice(0, 8)}…</span>
              <span className={`text-xs rounded px-2 py-0.5 ${a.status === 'pending' ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300' : a.status === 'approved' ? 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300' : 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300'}`}>{a.status}</span>
              {a.status === 'pending' && (
                <>
                  <button onClick={async () => { await jiraRequest('/api/jira/workflows', { method: 'POST', body: { action: 'approval', mode: 'decide', approvalId: a.id, decision: 'approve' } }).catch(() => null); load(); }} className="text-xs rounded bg-green-600 text-white px-2 py-1">Approve</button>
                  <button onClick={async () => { await jiraRequest('/api/jira/workflows', { method: 'POST', body: { action: 'approval', mode: 'decide', approvalId: a.id, decision: 'reject' } }).catch(() => null); load(); }} className="text-xs rounded bg-red-600 text-white px-2 py-1">Reject</button>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
