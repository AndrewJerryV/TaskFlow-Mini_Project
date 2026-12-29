'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type { Task, User } from '@/types';
import { jiraRequest } from '@/lib/jira-client';
import { useToast } from '@/components/ui/Toast';
import { Activity, Calendar, ChevronDown, ChevronUp, Layers, PlayCircle, Plus, Target, Trash2, TrendingUp } from 'lucide-react';
import { TypeIcon, KeyBadge, PriorityChip, Avatar, DueChip } from './ui';

interface Props { projectId: string; tasks?: Task[]; users?: User[]; onRefresh?: () => void; onTaskCreate?: () => void; onTaskDelete?: (taskId: string) => void }

interface SprintRow { id: string; name: string; goal?: string; startDate?: string; endDate?: string; state: string }

export default function SprintBacklogView({ projectId, tasks = [], users = [], onRefresh, onTaskCreate, onTaskDelete }: Props) {
  const { showToast } = useToast();
  const [sprints, setSprints] = useState<SprintRow[]>([]);
  const [sprintItems, setSprintItems] = useState<Array<{ sprintId: string; taskId: string; rank: number }>>([]);
  const [insights, setInsights] = useState<any>(null);
  const [showInsights, setShowInsights] = useState(true);
  const [newSprint, setNewSprint] = useState({ name: '', goal: '', startDate: '', endDate: '' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await jiraRequest<any>(`/api/jira/sprints?projectId=${encodeURIComponent(projectId)}`);
      setSprints(data.sprints || []);
      setSprintItems(data.sprintItems || []);
      setInsights(data.insights || null);
    } catch (e: any) {
      setInsights(null);
    }
  }, [projectId]);

  useEffect(() => { load(); }, [load]);

  const active = sprints.find((s) => s.state === 'active');
  const sprintTaskIds = new Set(sprintItems.map((i) => i.taskId));
  const sprintTasks = tasks.filter((t) => sprintTaskIds.has(t.id) && (!active || sprintItems.find((i) => i.taskId === t.id)?.sprintId === active.id));
  const backlogTasks = tasks.filter((t) => !sprintTaskIds.has(t.id)).sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999));

  const call = async (body: Record<string, unknown>, successMsg?: string) => {
    setBusy(true);
    try {
      await jiraRequest('/api/jira/sprints', { method: 'POST', body: { projectId, ...body } });
      if (successMsg) showToast?.({ type: 'success', message: successMsg });
      await load();
      onRefresh?.();
    } catch (e: any) {
      showToast?.({ type: 'error', message: e?.message || 'Action failed' });
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-4 max-w-6xl">
      <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex-1 min-w-[180px]">
            <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">New sprint name</label>
            <input value={newSprint.name} onChange={(e) => setNewSprint({ ...newSprint, name: e.target.value })} placeholder="Sprint 24" className="w-full rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 px-2 py-1.5 text-sm" />
          </div>
          <div className="flex-1 min-w-[180px]">
            <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">Sprint goal</label>
            <input value={newSprint.goal} onChange={(e) => setNewSprint({ ...newSprint, goal: e.target.value })} placeholder="Ship checkout flow" className="w-full rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 px-2 py-1.5 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">Start</label>
            <input type="date" value={newSprint.startDate} onChange={(e) => setNewSprint({ ...newSprint, startDate: e.target.value })} className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 px-2 py-1.5 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">End</label>
            <input type="date" value={newSprint.endDate} onChange={(e) => setNewSprint({ ...newSprint, endDate: e.target.value })} className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 px-2 py-1.5 text-sm" />
          </div>
          <button
            disabled={busy || !newSprint.name.trim()}
            onClick={async () => { await call({ action: 'create', ...newSprint }, 'Sprint created'); setNewSprint({ name: '', goal: '', startDate: '', endDate: '' }); }}
            className="inline-flex items-center gap-1 rounded bg-blue-600 text-white text-sm px-3 py-2 hover:bg-blue-700 disabled:opacity-50"
          ><Plus size={14} /> Create sprint</button>
        </div>
      </div>

      {active && (
        <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-blue-800 dark:text-blue-200"><PlayCircle size={16} /> {active.name} (active)</div>
              {active.goal && <div className="text-xs text-blue-700 dark:text-blue-300 mt-0.5 flex items-center gap-1"><Target size={12} /> {active.goal}</div>}
              <div className="text-[11px] text-blue-600/70 dark:text-blue-400/70 mt-0.5 flex items-center gap-1">
                <Calendar size={11} /> {active.startDate || '—'} → {active.endDate || '—'} · {sprintTasks.length} items · {sprintTasks.reduce((s, t) => s + (t.storyPoints ?? 1), 0)} pts
              </div>
            </div>
            <div className="flex gap-2">
              <button disabled={busy} onClick={() => call({ action: 'complete', sprintId: active.id }, 'Sprint completed — incomplete work moved to backlog')} className="text-sm px-3 py-1.5 rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50">Complete sprint</button>
            </div>
          </div>
          <div className="mt-3 space-y-1">
            {sprintTasks.length === 0 && <div className="text-sm text-gray-500 dark:text-gray-400">No items in the active sprint — add from the backlog below.</div>}
            {sprintTasks.map((t, idx) => (
              <div key={t.id} className="flex items-center gap-2.5 text-sm bg-white dark:bg-gray-800 rounded-md border border-gray-200 dark:border-gray-700 px-2.5 py-2">
                <TypeIcon type={t.issueType} />
                <KeyBadge id={t.id} />
                <span className="flex-1 text-gray-800 dark:text-gray-100 truncate">{t.title}</span>
                <span className="text-xs text-gray-500 dark:text-gray-400">{t.status}</span>
                <span className="text-xs rounded-full bg-gray-100 dark:bg-gray-700 px-2">{t.storyPoints ?? 1}</span>
                <button disabled={busy} onClick={() => call({ action: 'move', mode: 'remove', taskId: t.id })} className="text-gray-400 hover:text-red-500" title="Remove from sprint"><Trash2 size={13} /></button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg">
        <div className="flex items-center justify-between px-4 py-2 border-b border-gray-200 dark:border-gray-700">
          <div className="flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-gray-200"><Layers size={15} /> Backlog ({backlogTasks.length})</div>
          <div className="flex items-center gap-2">
          {onTaskCreate && (
            <button onClick={onTaskCreate} className="inline-flex items-center gap-1 text-xs rounded bg-blue-600 text-white px-2 py-1 hover:bg-blue-700"><Plus size={12} /> Create issue</button>
          )}
          <button onClick={() => setShowInsights((v) => !v)} className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-300">
            <Activity size={13} /> {showInsights ? 'Hide insights' : 'Show insights'}
            {showInsights ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
          </div>
        </div>
        <div className="p-2">
          {backlogTasks.length === 0 && <div className="text-sm text-gray-500 dark:text-gray-400 p-3">Backlog is empty.</div>}
          {backlogTasks.map((t, idx) => {
            const otherSprints = sprints.filter((s) => s.state !== 'completed');
            return (
              <div key={t.id} className="flex items-center gap-2.5 text-sm rounded-md px-2 py-2 hover:bg-gray-50 dark:hover:bg-gray-700/50">
                <TypeIcon type={t.issueType} />
                <KeyBadge id={t.id} />
                <span className="flex-1 text-gray-800 dark:text-gray-100 truncate">{t.title}</span>
                <PriorityChip priority={t.priority} />
                {t.storyPoints != null && <span className="hidden sm:inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-gray-200 dark:bg-gray-700 px-1.5 text-[10px] font-semibold text-gray-600 dark:text-gray-300">{t.storyPoints}</span>}
                <DueChip dueDate={t.dueDate} done={t.status === 'Done'} />
                <span className="hidden md:block">{users.find((u) => u.id === t.assigneeId) ? <Avatar name={users.find((u) => u.id === t.assigneeId)!.name} size={20} /> : null}</span>
                <select
                  disabled={busy || !otherSprints.length}
                  className="text-xs rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 px-1 py-0.5"
                  value=""
                  onChange={(e) => e.target.value && call({ action: 'move', sprintId: e.target.value, taskId: t.id }, 'Added to sprint')}
                >
                  <option value="">Add to sprint…</option>
                  {otherSprints.map((s) => <option key={s.id} value={s.id}>{s.name}{s.state === 'active' ? ' (active)' : ''}</option>)}
                </select>
                {onTaskDelete && (
                  <button onClick={() => onTaskDelete(t.id)} className="text-gray-400 hover:text-red-500" title="Delete issue"><Trash2 size={13} /></button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {showInsights && insights && (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          <InsightCard title="Sprint Commitment" icon={<Target size={14} />}>
            <div className="text-sm">Committed <b>{insights.sprintCommitment?.committed ?? 0} pts</b> vs target <b>{insights.sprintCommitment?.target ?? 0} pts</b></div>
            <div className={`mt-1 text-xs px-2 py-0.5 rounded-full inline-block ${insights.sprintCommitment?.status === 'Overcommitted' ? 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300' : 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300'}`}>{insights.sprintCommitment?.status || 'Unknown'}</div>
          </InsightCard>
          <InsightCard title="Issue Type Breakdown" icon={<Layers size={14} />}>
            {(insights.issueTypeBreakdown || []).map((row: any) => (
              <div key={row.type} className="flex justify-between text-sm"><span>{row.type}</span><b>{row.count}</b></div>
            ))}
            {!(insights.issueTypeBreakdown || []).length && <div className="text-sm text-gray-500">No data</div>}
          </InsightCard>
          <InsightCard title="Sprint Progress" icon={<TrendingUp size={14} />}>
            <div className="text-2xl font-bold text-gray-800 dark:text-gray-100">{insights.sprintProgress?.percent ?? 0}%</div>
            <div className="text-xs text-gray-500 dark:text-gray-400">{insights.sprintProgress?.done ?? 0} of {insights.sprintProgress?.total ?? 0} done</div>
          </InsightCard>
          <InsightCard title="Burndown Insight" icon={<Activity size={14} />}>
            <p className="text-sm text-gray-600 dark:text-gray-300">{insights.burndown || 'No active sprint data yet.'}</p>
          </InsightCard>
          <InsightCard title="Issues Needing Attention" icon={<AlertDiamond />}>
            {(insights.needsAttention || []).length === 0 && <div className="text-sm text-gray-500">Nothing stuck 🎉</div>}
            {(insights.needsAttention || []).slice(0, 5).map((t: any) => (
              <div key={t.id} className="text-sm truncate">• {t.title}</div>
            ))}
          </InsightCard>
          <InsightCard title="Epic Progress" icon={<Target size={14} />}>
            {(insights.epicProgress || []).length === 0 && <div className="text-sm text-gray-500">No epics yet.</div>}
            {(insights.epicProgress || []).slice(0, 5).map((row: any) => (
              <div key={row.epicId} className="text-sm">
                <div className="flex justify-between"><span className="truncate mr-2">{row.epic}</span><b>{row.percent}%</b></div>
                <div className="h-1.5 rounded bg-gray-200 dark:bg-gray-700 mt-1"><div className="h-1.5 rounded bg-blue-500" style={{ width: `${row.percent}%` }} /></div>
              </div>
            ))}
          </InsightCard>
        </div>
      )}
    </div>
  );
}

function AlertDiamond() { return <TrendingUp size={14} />; }

function InsightCard({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
      <div className="flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-gray-200 mb-2">{icon} {title}</div>
      <div className="space-y-1 text-gray-700 dark:text-gray-300">{children}</div>
    </div>
  );
}
