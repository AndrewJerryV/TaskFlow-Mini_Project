'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type { Task, User } from '@/types';
import { jiraRequest } from '@/lib/jira-client';
import { useToast } from '@/components/ui/Toast';
import { Bot, CheckCircle2, ClipboardCheck, ListTree, Play, Plus, Trash2, XCircle } from 'lucide-react';

interface Props { projectId: string; tasks?: Task[]; users?: User[]; onRefresh?: () => void }

const TABS = ['Agent directory', 'Sessions', 'Approvals', 'Jira Planner', 'Work readiness'] as const;
type Tab = typeof TABS[number];

const PROVIDERS = ['rovo', 'claude', 'github-copilot', 'cursor', 'replit', 'figma', 'custom'];

export default function AgentsView({ projectId, tasks = [], users = [], onRefresh }: Props) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<Tab>('Agent directory');
  const [agents, setAgents] = useState<any[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const [approvals, setApprovals] = useState<any[]>([]);
  const [newAgent, setNewAgent] = useState({ name: '', provider: 'rovo', instructions: '', skills: '' });
  const [planGoal, setPlanGoal] = useState('');
  const [plan, setPlan] = useState<Array<{ title: string; description: string }>>([]);
  const [readiness, setReadiness] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await jiraRequest<any>(`/api/jira/agents?projectId=${encodeURIComponent(projectId)}`);
      setAgents(data.agents || []);
      setSessions(data.sessions || []);
      setApprovals(data.approvals || []);
    } catch { /* defaults */ }
  }, [projectId]);

  useEffect(() => { load(); }, [load]);

  const runReadiness = async () => {
    try {
      const data = await jiraRequest<any>('/api/jira/agents', { method: 'POST', body: { action: 'readiness', projectId } });
      setReadiness(data);
    } catch (e: any) { showToast?.({ type: 'error', message: e?.message }); }
  };

  return (
    <div className="space-y-4 max-w-6xl">
      <div className="flex gap-1 overflow-x-auto no-scrollbar border-b border-gray-200 dark:border-gray-700">
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`px-3 py-2 text-sm whitespace-nowrap border-b-2 ${tab === t ? 'border-indigo-600 text-indigo-600 dark:text-indigo-300' : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'}`}>{t}</button>
        ))}
      </div>

      {tab === 'Agent directory' && (
        <div className="space-y-3">
          <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
            <div className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-3">Register an agent</div>
            <div className="grid gap-2 md:grid-cols-2">
              <input value={newAgent.name} onChange={(e) => setNewAgent({ ...newAgent, name: e.target.value })} placeholder="Agent name" className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-3 py-2" />
              <select value={newAgent.provider} onChange={(e) => setNewAgent({ ...newAgent, provider: e.target.value })} className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-3 py-2">
                {PROVIDERS.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
              <input value={newAgent.skills} onChange={(e) => setNewAgent({ ...newAgent, skills: e.target.value })} placeholder="Skills, comma separated (code, triage)" className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-3 py-2 md:col-span-2" />
              <textarea value={newAgent.instructions} onChange={(e) => setNewAgent({ ...newAgent, instructions: e.target.value })} placeholder="Instructions / guardrails" rows={2} className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-3 py-2 md:col-span-2" />
            </div>
            <button
              disabled={busy || !newAgent.name.trim()}
              onClick={async () => {
                setBusy(true);
                try {
                  await jiraRequest('/api/jira/agents', { method: 'POST', body: { action: 'create', projectId, ...newAgent, skills: newAgent.skills.split(',').map((s) => s.trim()).filter(Boolean) } });
                  showToast?.({ type: 'success', message: 'Agent registered' });
                  setNewAgent({ name: '', provider: 'rovo', instructions: '', skills: '' });
                  load();
                } catch (e: any) { showToast?.({ type: 'error', message: e?.message }); }
                finally { setBusy(false); }
              }}
              className="mt-2 inline-flex items-center gap-1 rounded bg-indigo-600 text-white text-sm px-3 py-2 hover:bg-indigo-700 disabled:opacity-50"
            ><Plus size={14} /> Register agent</button>
          </div>

          <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg">
            <div className="px-4 py-2 border-b border-gray-200 dark:border-gray-700 text-sm font-semibold text-gray-700 dark:text-gray-200">Agents ({agents.length})</div>
            <div className="p-2">
              {agents.length === 0 && <div className="text-sm text-gray-500 p-2">No agents registered yet.</div>}
              {agents.map((a) => (
                <div key={a.id} className="flex flex-wrap items-center gap-2 text-sm rounded px-2 py-1.5 hover:bg-gray-50 dark:hover:bg-gray-700/50">
                  <Bot size={14} className="text-indigo-500" />
                  <span className="font-medium text-gray-800 dark:text-gray-100">{a.name}</span>
                  <span className="text-xs rounded bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 px-1.5">{a.provider}</span>
                  <span className="text-xs text-gray-500 truncate flex-1">{(a.skills || []).join(', ') || 'no skills'}</span>
                  <select
                    className="text-xs rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 px-1 py-0.5"
                    value=""
                    onChange={async (e) => {
                      if (!e.target.value) return;
                      try {
                        await jiraRequest('/api/jira/agents', { method: 'POST', body: { action: 'assign', projectId, agentId: a.id, taskId: e.target.value } });
                        showToast?.({ type: 'success', message: 'Agent started on work item' });
                        load();
                      } catch (e: any) { showToast?.({ type: 'error', message: e?.message }); }
                    }}
                  >
                    <option value="">Assign to work item…</option>
                    {tasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
                  </select>
                  <button onClick={async () => { await jiraRequest('/api/jira/agents', { method: 'POST', body: { action: 'delete', projectId, id: a.id } }).catch(() => null); load(); }} className="text-gray-400 hover:text-red-500"><Trash2 size={13} /></button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'Sessions' && (
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4 space-y-2">
          <div className="text-sm font-semibold text-gray-700 dark:text-gray-200">Agent activity feed</div>
          {sessions.length === 0 && <div className="text-sm text-gray-500">No agent sessions yet — assign an agent to a work item.</div>}
          {sessions.map((s) => {
            const agent = agents.find((a) => a.id === s.agentId);
            const task = tasks.find((t) => t.id === s.taskId);
            return (
              <div key={s.id} className="border border-gray-200 dark:border-gray-700 rounded-lg p-3">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Bot size={14} className="text-indigo-500" />
                  <span className="font-medium text-gray-800 dark:text-gray-100">{agent?.name || 'Agent'}</span>
                  <span className="text-gray-500">on</span>
                  <span className="text-gray-700 dark:text-gray-200 truncate flex-1">{task?.title || s.taskId?.slice(0, 8)}</span>
                  <span className={`text-xs rounded px-2 py-0.5 ${s.status === 'completed' ? 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300' : s.status === 'ready_for_review' ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300' : 'bg-gray-100 dark:bg-gray-700 text-gray-500'}`}>{s.status?.replace(/_/g, ' ')}</span>
                  {s.status === 'ready_for_review' && (
                    <>
                      <button onClick={async () => { await jiraRequest('/api/jira/agents', { method: 'POST', body: { action: 'decide', projectId, sessionId: s.id, decision: 'approve' } }).catch(() => null); load(); onRefresh?.(); }} className="inline-flex items-center gap-1 text-xs rounded bg-green-600 text-white px-2 py-1"><CheckCircle2 size={12} /> Approve</button>
                      <button onClick={async () => { await jiraRequest('/api/jira/agents', { method: 'POST', body: { action: 'decide', projectId, sessionId: s.id, decision: 'reject' } }).catch(() => null); load(); }} className="inline-flex items-center gap-1 text-xs rounded bg-red-600 text-white px-2 py-1"><XCircle size={12} /> Reject</button>
                    </>
                  )}
                </div>
                {s.output && <pre className="mt-2 text-xs whitespace-pre-wrap text-gray-600 dark:text-gray-300 bg-gray-50 dark:bg-gray-900 rounded p-2 max-h-40 overflow-y-auto">{s.output}</pre>}
              </div>
            );
          })}
        </div>
      )}

      {tab === 'Approvals' && (
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
          <div className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-3 flex items-center gap-2"><ClipboardCheck size={15} /> Approval queue</div>
          {approvals.length === 0 && <div className="text-sm text-gray-500">No pending approvals.</div>}
          {approvals.map((a) => (
            <div key={a.id} className="flex items-center gap-2 text-sm border-b border-gray-100 dark:border-gray-700 py-2">
              <span className="flex-1 truncate text-gray-700 dark:text-gray-200">Task {(a.taskId || '').slice(0, 8)}…</span>
              <span className={`text-xs rounded px-2 py-0.5 ${a.status === 'pending' ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300' : a.status === 'approved' ? 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300' : 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300'}`}>{a.status}</span>
            </div>
          ))}
        </div>
      )}

      {tab === 'Jira Planner' && (
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4 space-y-3">
          <div className="text-sm font-semibold text-gray-700 dark:text-gray-200 flex items-center gap-2"><ListTree size={15} /> Turn an idea into an agent-ready plan</div>
          <div className="flex gap-2">
            <input value={planGoal} onChange={(e) => setPlanGoal(e.target.value)} placeholder="e.g. Launch self-serve onboarding" className="flex-1 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-3 py-2" />
            <button
              onClick={async () => {
                try {
                  const data = await jiraRequest<any>('/api/jira/agents', { method: 'POST', body: { action: 'plan', projectId, goal: planGoal } });
                  setPlan(data.plan || []);
                } catch (e: any) { showToast?.({ type: 'error', message: e?.message }); }
              }}
              className="inline-flex items-center gap-1 rounded bg-indigo-600 text-white text-sm px-3 py-2 hover:bg-indigo-700"
            ><Play size={14} /> Generate plan</button>
          </div>
          {plan.length > 0 && (
            <ol className="list-decimal pl-5 space-y-1 text-sm text-gray-700 dark:text-gray-200">
              {plan.map((p, i) => (
                <li key={i}>
                  <span className="font-medium">{p.title}</span>
                  <div className="text-xs text-gray-500">{p.description}</div>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      {tab === 'Work readiness' && (
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-sm font-semibold text-gray-700 dark:text-gray-200">Work readiness checker</div>
            <button onClick={runReadiness} className="rounded bg-indigo-600 text-white text-sm px-3 py-1.5 hover:bg-indigo-700">Check now</button>
          </div>
          {readiness && (
            <div className="text-sm text-gray-600 dark:text-gray-300">{readiness.ready}/{readiness.total} work items are ready for agents.</div>
          )}
          {readiness?.checks?.slice(0, 20).map((c: any) => (
            <div key={c.taskId} className={`flex items-center gap-2 text-sm rounded px-2 py-1.5 ${c.ready ? 'bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-300' : 'bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300'}`}>
              <span className="truncate flex-1">{c.title}</span>
              <span className="text-xs">{c.ready ? 'ready' : `missing: ${c.missing.join(', ')}`}</span>
            </div>
          ))}
          {!readiness && <div className="text-sm text-gray-500">Run a check to evaluate whether work items have enough context for agents.</div>}
        </div>
      )}
    </div>
  );
}
