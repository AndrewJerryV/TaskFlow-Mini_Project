'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type { Task, User } from '@/types';
import { jiraRequest } from '@/lib/jira-client';
import { useToast } from '@/components/ui/Toast';
import { LifeBuoy, Lightbulb, MonitorSmartphone, Plus, ThumbsDown, ThumbsUp, Timer } from 'lucide-react';

interface Props { projectId: string; tasks?: Task[]; users?: User[]; onRefresh?: () => void }

const TABS = ['Service desk', 'Product discovery', 'Templates', 'Mobile preview'] as const;
type Tab = typeof TABS[number];

const REQUEST_TYPES = ['incident', 'problem', 'change', 'service_request', 'asset'] as const;

export default function ServiceDeskView({ projectId, tasks = [], users = [], onRefresh }: Props) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<Tab>('Service desk');
  const [ideas, setIdeas] = useState<any[]>([]);
  const [newIdea, setNewIdea] = useState({ title: '', impact: 3, confidence: 3, effort: 3 });
  const [newRequest, setNewRequest] = useState({ title: '', customerEmail: '', queue: 'Default', requestType: 'service_request', slaMinutes: 1440 });
  const [templates, setTemplates] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await jiraRequest<any>(`/api/jira/plans?projectId=${encodeURIComponent(projectId)}`);
      setTemplates(data.templates || []);
    } catch { /* defaults */ }
  }, [projectId]);

  useEffect(() => { load(); }, [load]);

  const createRequest = async () => {
    setBusy(true);
    try {
      const task = await jiraRequest<any>('/api/jira/work-items', {
        method: 'POST',
        body: { projectId, title: newRequest.title, issueType: newRequest.requestType === 'incident' ? 'Incident' : 'Service Request', description: `Customer: ${newRequest.customerEmail}\nQueue: ${newRequest.queue}` },
      });
      const due = new Date(Date.now() + newRequest.slaMinutes * 60000).toISOString();
      await jiraRequest('/api/jira/admin', {
        method: 'POST',
        body: { entity: 'serviceRequest', projectId, taskId: task.task?.id, customerEmail: newRequest.customerEmail, queue: newRequest.queue, requestType: newRequest.requestType, slaMinutes: newRequest.slaMinutes, dueAt: due, status: 'open' },
      }).catch(() => null);
      showToast?.({ type: 'success', message: 'Request created with SLA' });
      setNewRequest({ title: '', customerEmail: '', queue: 'Default', requestType: 'service_request', slaMinutes: 1440 });
      onRefresh?.();
    } catch (e: any) { showToast?.({ type: 'error', message: e?.message }); }
    finally { setBusy(false); }
  };

  const ideaScore = (i: { impact: number; confidence: number; effort: number }) =>
    Math.round(((i.impact * i.confidence) / Math.max(1, i.effort)) * 100) / 100;

  const openIncidents = tasks.filter((t) => (t.issueType || '') === 'Incident' && t.status !== 'Done');
  const queues = ['Default', 'Billing', 'Technical', 'Escalations'];

  return (
    <div className="space-y-4 max-w-6xl">
      <div className="flex gap-1 overflow-x-auto no-scrollbar border-b border-gray-200 dark:border-gray-700">
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`px-3 py-2 text-sm whitespace-nowrap border-b-2 ${tab === t ? 'border-indigo-600 text-indigo-600 dark:text-indigo-300' : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'}`}>{t}</button>
        ))}
      </div>

      {tab === 'Service desk' && (
        <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
          <div className="space-y-3">
            <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
              <div className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-3 flex items-center gap-2"><LifeBuoy size={15} /> Queues</div>
              <div className="flex flex-wrap gap-2 mb-3">
                {queues.map((q) => {
                  const count = openIncidents.filter((t) => (t.environment || 'Default') === q).length;
                  return <span key={q} className="text-xs rounded-full bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 px-2.5 py-1">{q} · {count}</span>;
                })}
              </div>
              <div className="space-y-1">
                {openIncidents.length === 0 && <div className="text-sm text-gray-500">No open incidents/service requests. Create one on the right.</div>}
                {openIncidents.map((t) => {
                  const due = t.dueDate ? new Date(t.dueDate) : null;
                  const breached = due && due < new Date();
                  return (
                    <div key={t.id} className="flex items-center gap-2 text-sm border-b border-gray-100 dark:border-gray-700 py-1.5">
                      <span className={`text-[10px] rounded px-1.5 py-0.5 font-medium ${breached ? 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300' : 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300'}`}>
                        {breached ? 'SLA breached' : 'SLA running'}
                      </span>
                      <span className="flex-1 truncate text-gray-800 dark:text-gray-100">{t.title}</span>
                      <span className="text-xs text-gray-500">{t.status}</span>
                      {due && <span className="text-xs text-gray-400 flex items-center gap-1"><Timer size={11} /> {due.toLocaleString()}</span>}
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
              <div className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-2">Request types</div>
              <div className="flex flex-wrap gap-2">
                {REQUEST_TYPES.map((r) => (
                  <span key={r} className="text-xs rounded-full bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 px-2.5 py-1">{r.replace('_', ' ')}</span>
                ))}
              </div>
            </div>
          </div>
          <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4 space-y-2">
            <div className="text-sm font-semibold text-gray-700 dark:text-gray-200">Customer portal</div>
            <input value={newRequest.title} onChange={(e) => setNewRequest({ ...newRequest, title: e.target.value })} placeholder="What do you need help with?" className="w-full rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-3 py-2" />
            <input value={newRequest.customerEmail} onChange={(e) => setNewRequest({ ...newRequest, customerEmail: e.target.value })} placeholder="Your email" className="w-full rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-3 py-2" />
            <select value={newRequest.queue} onChange={(e) => setNewRequest({ ...newRequest, queue: e.target.value })} className="w-full rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-3 py-2">
              {queues.map((q) => <option key={q}>{q}</option>)}
            </select>
            <select value={newRequest.requestType} onChange={(e) => setNewRequest({ ...newRequest, requestType: e.target.value })} className="w-full rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-3 py-2">
              {REQUEST_TYPES.map((r) => <option key={r} value={r}>{r.replace('_', ' ')}</option>)}
            </select>
            <select value={newRequest.slaMinutes} onChange={(e) => setNewRequest({ ...newRequest, slaMinutes: Number(e.target.value) })} className="w-full rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-3 py-2">
              <option value={240}>4 hour SLA</option>
              <option value={480}>8 hour SLA</option>
              <option value={1440}>1 day SLA</option>
              <option value={10080}>1 week SLA</option>
            </select>
            <button disabled={busy || !newRequest.title.trim()} onClick={createRequest} className="w-full rounded bg-indigo-600 text-white text-sm px-3 py-2 hover:bg-indigo-700 disabled:opacity-50">Submit request</button>
          </div>
        </div>
      )}

      {tab === 'Product discovery' && (
        <div className="space-y-3">
          <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
            <div className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-3 flex items-center gap-2"><Lightbulb size={15} /> Capture an idea</div>
            <div className="grid gap-2 md:grid-cols-[1fr_repeat(3,90px)_auto] items-end">
              <input value={newIdea.title} onChange={(e) => setNewIdea({ ...newIdea, title: e.target.value })} placeholder="Idea title" className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-3 py-2" />
              {(['impact', 'confidence', 'effort'] as const).map((k) => (
                <div key={k}>
                  <label className="block text-[10px] uppercase text-gray-500">{k}</label>
                  <input type="number" min={1} max={5} value={newIdea[k]} onChange={(e) => setNewIdea({ ...newIdea, [k]: Number(e.target.value) })} className="w-full rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-2 py-1.5" />
                </div>
              ))}
              <button
                disabled={busy || !newIdea.title.trim()}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await jiraRequest('/api/jira/work-items', { method: 'POST', body: { projectId, title: `[Idea] ${newIdea.title}`, issueType: 'Story', description: `Impact ${newIdea.impact} · Confidence ${newIdea.confidence} · Effort ${newIdea.effort} · Score ${ideaScore(newIdea)}` } });
                    showToast?.({ type: 'success', message: 'Idea captured as a Story' });
                    setNewIdea({ title: '', impact: 3, confidence: 3, effort: 3 });
                    onRefresh?.();
                  } catch (e: any) { showToast?.({ type: 'error', message: e?.message }); }
                  finally { setBusy(false); }
                }}
                className="rounded bg-indigo-600 text-white text-sm px-3 py-2 hover:bg-indigo-700 disabled:opacity-50"
              ><Plus size={14} /> Capture</button>
            </div>
          </div>
          <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
            <div className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-3">Ideas backlog (impact × confidence ÷ effort)</div>
            {(() => {
              const ideaTasks = tasks.filter((t) => (t.title || '').startsWith('[Idea]'));
              if (!ideaTasks.length) return <div className="text-sm text-gray-500">No ideas captured yet.</div>;
              return ideaTasks.map((t) => (
                <div key={t.id} className="flex items-center gap-2 text-sm border-b border-gray-100 dark:border-gray-700 py-1.5">
                  <span className="flex-1 truncate text-gray-800 dark:text-gray-100">{t.title.replace('[Idea] ', '')}</span>
                  <button className="text-green-600 dark:text-green-400" title="Promote"><ThumbsUp size={14} /></button>
                  <button className="text-red-500" title="Decline"><ThumbsDown size={14} /></button>
                </div>
              ));
            })()}
          </div>
        </div>
      )}

      {tab === 'Templates' && (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {templates.map((t) => (
            <div key={t.id} className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
              <div className="text-sm font-semibold text-gray-800 dark:text-gray-100">{t.name}</div>
              <div className="text-xs text-gray-500 mb-1">{t.category}</div>
              <p className="text-sm text-gray-600 dark:text-gray-300 mb-2">{t.description}</p>
              <div className="text-xs text-gray-500">Issue types: {(t.config?.issueTypes || []).join(', ')}</div>
            </div>
          ))}
          {!templates.length && <div className="text-sm text-gray-500">Templates appear after the plans schema is applied.</div>}
        </div>
      )}

      {tab === 'Mobile preview' && (
        <div className="flex justify-center">
          <div className="w-[360px] rounded-[2.5rem] border-8 border-gray-800 dark:border-gray-900 bg-white dark:bg-gray-900 overflow-hidden shadow-xl">
            <div className="bg-gray-800 dark:bg-black text-white text-xs text-center py-1.5">TaskFlow Mobile</div>
            <div className="p-3 space-y-2">
              <div className="text-sm font-semibold text-gray-800 dark:text-gray-100">My work</div>
              {tasks.slice(0, 6).map((t) => (
                <div key={t.id} className="rounded-lg border border-gray-200 dark:border-gray-700 p-2">
                  <div className="text-xs text-gray-500">{t.issueType || 'Task'} · {t.priority}</div>
                  <div className="text-sm text-gray-800 dark:text-gray-100 truncate">{t.title}</div>
                  <div className="text-xs text-gray-500">{t.status}</div>
                </div>
              ))}
              {!tasks.length && <div className="text-sm text-gray-500">No work items.</div>}
              <div className="pt-2 grid grid-cols-4 gap-1 text-center text-[10px] text-gray-500">
                {['Board', 'Chat', 'Reports', 'More'].map((x) => <div key={x} className="rounded bg-gray-100 dark:bg-gray-800 py-2">{x}</div>)}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
