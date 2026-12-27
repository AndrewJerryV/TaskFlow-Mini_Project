'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { Task, User } from '@/types';
import type { JiraGoal, JiraRelease } from '@/types/jira';
import { jiraRequest } from '@/lib/jira-client';
import { useToast } from '@/components/ui/Toast';
import { Calendar, Flag, GitBranch, Grid3X3, ListChecks, Rocket, Target, TrendingUp, Users, Zap } from 'lucide-react';

interface Props { projectId: string; tasks?: Task[]; users?: User[]; onRefresh?: () => void }

const TABS = ['Summary', 'Timeline', 'Program Board', 'Teams & Capacity', 'Dependencies', 'Scenarios', 'Releases', 'Goals'] as const;
type PlanTab = typeof TABS[number];

interface Allocation { id: string; userId: string; taskId?: string | null; weekStart: string; percent: number; hours?: number | null; category: string }

const CATEGORIES = ['work', 'leave', 'on-call', 'training', 'maintenance'] as const;

function weekStarts(count: number): string[] {
  const now = new Date();
  const monday = new Date(now.getTime() - ((now.getDay() + 6) % 7) * 86400000);
  return Array.from({ length: count }, (_, i) => new Date(monday.getTime() + i * 7 * 86400000).toISOString().slice(0, 10));
}

export default function PlansView({ projectId, tasks = [], users = [], onRefresh }: Props) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<PlanTab>('Summary');
  const [goals, setGoals] = useState<JiraGoal[]>([]);
  const [goalLinks, setGoalLinks] = useState<any[]>([]);
  const [releases, setReleases] = useState<JiraRelease[]>([]);
  const [releaseIssues, setReleaseIssues] = useState<any[]>([]);
  const [allocations, setAllocations] = useState<Allocation[]>([]);
  const [scenario, setScenario] = useState<{ taskId: string; days: number }[]>([]);
  const [newRelease, setNewRelease] = useState({ name: '', releaseDate: '', crossSpace: false });
  const [newGoal, setNewGoal] = useState({ title: '', targetDate: '' });
  const weeks = useMemo(() => weekStarts(8), []);

  const load = useCallback(async () => {
    try {
      const data = await jiraRequest<any>(`/api/jira/plans?projectId=${encodeURIComponent(projectId)}`);
      setGoals(data.goals || []);
      setGoalLinks(data.goalLinks || []);
      setReleases(data.releases || []);
      setReleaseIssues(data.releaseIssues || []);
      setAllocations(data.allocations || []);
    } catch { /* keep defaults */ }
  }, [projectId]);

  useEffect(() => { load(); }, [load]);

  const call = async (body: Record<string, unknown>, msg?: string) => {
    try {
      await jiraRequest('/api/jira/plans', { method: 'POST', body: { projectId, ...body } });
      if (msg) showToast?.({ type: 'success', message: msg });
      await load();
      onRefresh?.();
    } catch (e: any) { showToast?.({ type: 'error', message: e?.message || 'Action failed' }); }
  };

  const goalProgress = (goalId: string) => {
    const ids = goalLinks.filter((l) => l.goalId === goalId).map((l) => l.taskId);
    const linked = tasks.filter((t) => ids.includes(t.id));
    const done = linked.filter((t) => t.status === 'Done').length;
    return { percent: linked.length ? Math.round((done / linked.length) * 100) : 0, total: linked.length, done };
  };

  const releaseProgress = (releaseId: string) => {
    const ids = releaseIssues.filter((l) => l.releaseId === releaseId).map((l) => l.taskId);
    const linked = tasks.filter((t) => ids.includes(t.id));
    const done = linked.filter((t) => t.status === 'Done').length;
    return { percent: linked.length ? Math.round((done / linked.length) * 100) : 0, total: linked.length, done };
  };

  const allocationFor = (userId: string, week: string) =>
    allocations.filter((a) => a.userId === userId && a.weekStart === week).reduce((s, a) => s + (a.percent || 0), 0);

  const setAllocation = async (userId: string, week: string, taskId: string | null, percent: number, category: string) => {
    await call({ entity: 'allocation', userId, weekStart: week, taskId, percent, category });
  };

  const dateRange = useMemo(() => {
    const dates = tasks.flatMap((t) => [t.startDate, t.dueDate].filter(Boolean) as string[]).map((d) => new Date(d).getTime()).filter((n) => !Number.isNaN(n));
    const min = dates.length ? Math.min(...dates) : Date.now();
    const max = dates.length ? Math.max(...dates) : Date.now() + 30 * 86400000;
    const span = Math.max(1, max - min);
    return { min: new Date(min), span, toPct: (d?: string | null) => (d ? Math.max(0, Math.min(100, ((new Date(d).getTime() - min) / span) * 100)) : 0) };
  }, [tasks]);

  return (
    <div className="space-y-4 max-w-7xl">
      <div className="flex gap-1 overflow-x-auto no-scrollbar border-b border-gray-200 dark:border-gray-700">
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`px-3 py-2 text-sm whitespace-nowrap border-b-2 ${tab === t ? 'border-indigo-600 text-indigo-600 dark:text-indigo-300' : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'}`}>{t}</button>
        ))}
      </div>

      {tab === 'Summary' && (
        <div className="grid gap-3 md:grid-cols-3">
          <Stat icon={<ListChecks size={16} />} label="Work items in plan" value={tasks.length} />
          <Stat icon={<Rocket size={16} />} label="Releases" value={releases.length} />
          <Stat icon={<Target size={16} />} label="Goals" value={goals.length} />
          <div className="md:col-span-3 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
            <div className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-2">Progress across initiatives</div>
            {goals.length === 0 && <div className="text-sm text-gray-500">No goals yet — add one under Goals.</div>}
            {goals.slice(0, 6).map((g) => {
              const p = goalProgress(g.id);
              return (
                <div key={g.id} className="mb-2">
                  <div className="flex justify-between text-sm"><span className="truncate">{g.title}</span><b>{p.percent}%</b></div>
                  <div className="h-2 rounded bg-gray-200 dark:bg-gray-700 mt-1"><div className="h-2 rounded bg-indigo-500" style={{ width: `${p.percent}%` }} /></div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'Timeline' && (
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4 space-y-2">
          <div className="text-sm font-semibold text-gray-700 dark:text-gray-200 flex items-center gap-2"><Calendar size={15} /> Cross-project roadmap (drag-free scheduling below)</div>
          <div className="relative h-6 border-b border-gray-200 dark:border-gray-700 text-[10px] text-gray-400">
            {[0, 25, 50, 75, 100].map((p) => <span key={p} className="absolute" style={{ left: `${p}%` }}>{new Date(dateRange.min.getTime() + (dateRange.span * p) / 100).toLocaleDateString()}</span>)}
          </div>
          {tasks.filter((t) => !t.parentId).slice(0, 40).map((t) => {
            const left = dateRange.toPct(t.startDate || t.createdAt);
            const right = dateRange.toPct(t.dueDate || t.updatedAt);
            const width = Math.max(2, right - left);
            return (
              <div key={t.id} className="flex items-center gap-2 text-sm">
                <span className="w-56 truncate text-gray-700 dark:text-gray-200">{t.issueType || 'Task'}: {t.title}</span>
                <div className="relative flex-1 h-5 bg-gray-100 dark:bg-gray-900 rounded">
                  <div className="absolute h-5 rounded bg-indigo-500/80 text-[10px] text-white px-1.5 leading-5" style={{ left: `${left}%`, width: `${width}%` }}>{t.status}</div>
                </div>
                <input
                  type="date"
                  className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 text-xs px-1"
                  value={t.dueDate ? new Date(t.dueDate).toISOString().slice(0, 10) : ''}
                  onChange={(e) => {
                    const value = e.target.value;
                    setScenario((prev) => [...prev.filter((s) => s.taskId !== t.id), { taskId: t.id, days: value ? Math.round((new Date(value).getTime() - Date.now()) / 86400000) : 0 }]);
                  }}
                />
              </div>
            );
          })}
          <div className="text-xs text-gray-500">Set new due dates, then commit them from the Scenarios tab.</div>
        </div>
      )}

      {tab === 'Program Board' && (
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4 overflow-x-auto">
          <div className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-3 flex items-center gap-2"><Grid3X3 size={15} /> Program board — teams × iterations</div>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-gray-500 dark:text-gray-400"><th className="p-2">Team member</th>{[0, 1, 2, 3].map((w) => <th key={w} className="p-2">Iteration {w + 1}<div className="text-[10px]">{new Date(weekStarts(8)[w * 2]).toLocaleDateString()}</div></th>)}</tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-t border-gray-200 dark:border-gray-700">
                  <td className="p-2 text-gray-700 dark:text-gray-200">{u.name}</td>
                  {[0, 1, 2, 3].map((w) => {
                    const week = weekStarts(8)[w * 2];
                    const items = tasks.filter((t) => t.assigneeId === u.id).slice(w * 3, w * 3 + 3);
                    return (
                      <td key={w} className="p-2 align-top">
                        {items.map((t) => <div key={t.id} className="text-xs rounded bg-indigo-100 dark:bg-indigo-900/40 text-indigo-800 dark:text-indigo-200 px-1.5 py-0.5 mb-1 truncate max-w-[160px]" title={t.title}>{t.title}</div>)}
                        {!items.length && <span className="text-xs text-gray-400">—</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'Teams & Capacity' && (
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4 overflow-x-auto">
          <div className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-3 flex items-center gap-2"><Users size={15} /> Individual capacity (% per week)</div>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-gray-500 dark:text-gray-400"><th className="p-2">Person</th>{weeks.map((w) => <th key={w} className="p-2">{new Date(w).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</th>)}</tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-t border-gray-200 dark:border-gray-700">
                  <td className="p-2 text-gray-700 dark:text-gray-200 whitespace-nowrap">{u.name}</td>
                  {weeks.map((w) => {
                    const pct = allocationFor(u.id, w);
                    const over = pct > 100;
                    return (
                      <td key={w} className="p-2">
                        <div className={`rounded border px-2 py-1 text-xs ${over ? 'border-red-400 bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300' : 'border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200'}`}>
                          {pct}%
                          <input
                            type="number"
                            min={0}
                            max={200}
                            className="w-14 ml-2 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-1"
                            defaultValue={pct || 0}
                            onBlur={(e) => { const v = Number(e.target.value); if (v !== pct) setAllocation(u.id, w, null, v, 'work'); }}
                          />
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            {CATEGORIES.map((c) => (
              <button key={c} onClick={() => { const u = users[0]; if (u) setAllocation(u.id, weeks[0], null, 100, c); }} className="rounded border border-gray-300 dark:border-gray-600 px-2 py-1 text-gray-600 dark:text-gray-300">Mark {users[0]?.name?.split(' ')[0] || 'first'}: {c} (this week)</button>
            ))}
          </div>
        </div>
      )}

      {tab === 'Dependencies' && (
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
          <div className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-3 flex items-center gap-2"><GitBranch size={15} /> Dependency risk map</div>
          {(() => {
            const rows = tasks.flatMap((t) => (t.dependencies || []).map((depId) => ({ from: tasks.find((x) => x.id === depId), to: t })));
            if (!rows.length) return <div className="text-sm text-gray-500">No dependencies recorded.</div>;
            return rows.map((r, i) => {
              const risk = r.from && r.from.status !== 'Done' && r.to.status !== 'Done';
              return (
                <div key={i} className={`flex items-center gap-2 text-sm rounded px-2 py-1.5 mb-1 ${risk ? 'bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300' : 'text-gray-700 dark:text-gray-200'}`}>
                  <span className="truncate flex-1">{r.from?.title || 'Unknown'}</span>
                  <span>→</span>
                  <span className="truncate flex-1">{r.to.title}</span>
                  {risk ? <span className="text-xs font-semibold">At risk</span> : <span className="text-xs text-green-600 dark:text-green-400">Clear</span>}
                </div>
              );
            });
          })()}
        </div>
      )}

      {tab === 'Scenarios' && (
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
          <div className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-2 flex items-center gap-2"><TrendingUp size={15} /> Scenario sandbox (changes stay local until committed)</div>
          {scenario.length === 0 ? (
            <div className="text-sm text-gray-500">Edit due dates in the Timeline tab to build a scenario.</div>
          ) : (
            <div className="space-y-2">
              {scenario.map((s) => {
                const t = tasks.find((x) => x.id === s.taskId);
                return <div key={s.taskId} className="text-sm flex justify-between border-b border-gray-100 dark:border-gray-700 py-1"><span className="truncate mr-2">{t?.title}</span><span>{s.days >= 0 ? `+${s.days}` : s.days} days → {s.days ? new Date(Date.now() + s.days * 86400000).toLocaleDateString() : 'today'}</span></div>;
              })}
              <div className="flex gap-2 pt-2">
                <button onClick={() => { setScenario([]); showToast?.({ type: 'info', message: 'Scenario discarded' }); }} className="text-sm px-3 py-1.5 rounded border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200">Discard</button>
                <button
                  onClick={async () => {
                    for (const s of scenario) {
                      if (!s.days) continue;
                      await jiraRequest('/api/jira/work-items', { method: 'PATCH', body: { id: s.taskId, dueDate: new Date(Date.now() + s.days * 86400000).toISOString().slice(0, 10) } }).catch(() => null);
                    }
                    setScenario([]);
                    showToast?.({ type: 'success', message: 'Scenario committed to live plan' });
                    onRefresh?.();
                  }}
                  className="text-sm px-3 py-1.5 rounded bg-indigo-600 text-white hover:bg-indigo-700"
                >Review & commit changes</button>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'Releases' && (
        <div className="space-y-3">
          <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4 flex flex-wrap items-end gap-2">
            <div>
              <label className="block text-xs text-gray-600 dark:text-gray-300 mb-1">Release name</label>
              <input value={newRelease.name} onChange={(e) => setNewRelease({ ...newRelease, name: e.target.value })} placeholder="v1.4.0" className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 px-2 py-1.5 text-sm" />
            </div>
            <div>
              <label className="block text-xs text-gray-600 dark:text-gray-300 mb-1">Date</label>
              <input type="date" value={newRelease.releaseDate} onChange={(e) => setNewRelease({ ...newRelease, releaseDate: e.target.value })} className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 px-2 py-1.5 text-sm" />
            </div>
            <label className="flex items-center gap-1 text-xs text-gray-600 dark:text-gray-300"><input type="checkbox" checked={newRelease.crossSpace} onChange={(e) => setNewRelease({ ...newRelease, crossSpace: e.target.checked })} /> Cross-space</label>
            <button disabled={!newRelease.name.trim()} onClick={() => call({ entity: 'release', name: newRelease.name, releaseDate: newRelease.releaseDate || null, isCrossSpace: newRelease.crossSpace, status: 'unreleased' }, 'Release created')} className="rounded bg-indigo-600 text-white text-sm px-3 py-2 hover:bg-indigo-700 disabled:opacity-50">Create</button>
          </div>
          {releases.length === 0 && <div className="text-sm text-gray-500">No releases yet.</div>}
          {releases.map((r) => {
            const p = releaseProgress(r.id);
            return (
              <div key={r.id} className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-gray-800 dark:text-gray-100"><Flag size={14} /> {r.name} {r.isCrossSpace && <span className="text-[10px] rounded bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 px-1.5">cross-space</span>}</div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-gray-500">{r.releaseDate || 'unscheduled'} · {r.status}</span>
                    <select
                      className="text-xs rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 px-1"
                      value=""
                      onChange={(e) => e.target.value && call({ entity: 'releaseIssue', releaseId: r.id, taskId: e.target.value }, 'Issue linked')}
                    >
                      <option value="">Link issue…</option>
                      {tasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
                    </select>
                  </div>
                </div>
                <div className="h-2 rounded bg-gray-200 dark:bg-gray-700 mt-2"><div className="h-2 rounded bg-green-500" style={{ width: `${p.percent}%` }} /></div>
                <div className="text-xs text-gray-500 mt-1">{p.done}/{p.total} issues done</div>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'Goals' && (
        <div className="space-y-3">
          <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4 flex flex-wrap items-end gap-2">
            <div className="flex-1 min-w-[220px]">
              <label className="block text-xs text-gray-600 dark:text-gray-300 mb-1">Goal / OKR</label>
              <input value={newGoal.title} onChange={(e) => setNewGoal({ ...newGoal, title: e.target.value })} placeholder="Increase activation by 15%" className="w-full rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 px-2 py-1.5 text-sm" />
            </div>
            <div>
              <label className="block text-xs text-gray-600 dark:text-gray-300 mb-1">Target date</label>
              <input type="date" value={newGoal.targetDate} onChange={(e) => setNewGoal({ ...newGoal, targetDate: e.target.value })} className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 px-2 py-1.5 text-sm" />
            </div>
            <button disabled={!newGoal.title.trim()} onClick={() => call({ entity: 'goal', title: newGoal.title, targetDate: newGoal.targetDate || null, status: 'active' }, 'Goal created')} className="rounded bg-indigo-600 text-white text-sm px-3 py-2 hover:bg-indigo-700 disabled:opacity-50">Add goal</button>
          </div>
          {goals.length === 0 && <div className="text-sm text-gray-500">No goals yet.</div>}
          {goals.map((g) => {
            const p = goalProgress(g.id);
            return (
              <div key={g.id} className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-semibold text-gray-800 dark:text-gray-100"><Zap size={14} className="text-amber-500" /> {g.title}</div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-gray-500">{g.targetDate || 'no target date'}</span>
                    <select className="text-xs rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 px-1" value="" onChange={(e) => e.target.value && call({ entity: 'goalLink', goalId: g.id, taskId: e.target.value }, 'Work linked')}>
                      <option value="">Link work…</option>
                      {tasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
                    </select>
                  </div>
                </div>
                <div className="h-2 rounded bg-gray-200 dark:bg-gray-700 mt-2"><div className="h-2 rounded bg-amber-500" style={{ width: `${p.percent}%` }} /></div>
                <div className="text-xs text-gray-500 mt-1">{p.done}/{p.total} linked items done</div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return (
    <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
      <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">{icon} {label}</div>
      <div className="text-2xl font-bold text-gray-800 dark:text-gray-100 mt-1">{value}</div>
    </div>
  );
}
