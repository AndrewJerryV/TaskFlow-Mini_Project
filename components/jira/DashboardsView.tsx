'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { Task, User } from '@/types';
import type { JiraDashboard, JiraGadget, JiraReportData } from '@/types/jira';
import { jiraRequest } from '@/lib/jira-client';
import { DEFAULT_GADGETS, computeReport, generateReportInsight } from '@/lib/jira-core';
import { useToast } from '@/components/ui/Toast';
import { Activity, BarChart3, LayoutDashboard, Plus, Share2, Sparkles, Trash2, Users } from 'lucide-react';

interface Props { projectId: string; tasks?: Task[]; users?: User[]; onRefresh?: () => void }

const GADGET_CATALOG: Array<{ type: JiraGadget['type']; label: string }> = [
  { type: 'assigned_to_me', label: 'Assigned to me' },
  { type: 'activity_stream', label: 'Activity stream' },
  { type: 'project_summary', label: 'Project summary' },
  { type: 'burndown', label: 'Sprint burndown' },
  { type: 'burnup', label: 'Burnup' },
  { type: 'velocity', label: 'Velocity' },
  { type: 'cumulative_flow', label: 'Cumulative flow' },
  { type: 'control_chart', label: 'Control chart' },
  { type: 'created_vs_resolved', label: 'Created vs resolved' },
  { type: 'issue_statistics', label: 'Issue statistics' },
  { type: 'work_distribution', label: 'Work distribution' },
  { type: 'deployment_frequency', label: 'Deployment frequency' },
  { type: 'lead_time', label: 'Lead time' },
  { type: 'change_failure_rate', label: 'Change failure rate' },
  { type: 'mttr', label: 'MTTR' },
  { type: 'forecast', label: 'Forecast timeline' },
  { type: 'traffic_light', label: 'Traffic light' },
  { type: 'custom_chart', label: 'Custom chart' },
];

const REPORT_GROUPS: Array<{ group: string; types: JiraGadget['type'][] }> = [
  { group: 'Agile', types: ['burndown', 'burnup', 'velocity', 'cumulative_flow', 'control_chart'] },
  { group: 'DevOps', types: ['deployment_frequency', 'lead_time', 'change_failure_rate', 'mttr'] },
  { group: 'Issue analysis', types: ['created_vs_resolved', 'issue_statistics', 'work_distribution'] },
  { group: 'Forecast & management', types: ['forecast', 'traffic_light'] },
];

export default function DashboardsView({ projectId, tasks = [], users = [], onRefresh }: Props) {
  const { showToast } = useToast();
  const [dashboards, setDashboards] = useState<JiraDashboard[]>([]);
  const [activeId, setActiveId] = useState<string>('');
  const [reports, setReports] = useState<Record<string, JiraReportData>>({});
  const [nlText, setNlText] = useState('');
  const [newName, setNewName] = useState('');

  const load = useCallback(async () => {
    try {
      const data = await jiraRequest<any>('/api/jira/dashboards?projectId=' + encodeURIComponent(projectId));
      const list: JiraDashboard[] = data.dashboards || [];
      if (!list.some((d) => d.isSystem)) {
        list.unshift({ id: 'system', projectId: null, userId: '', name: 'System Dashboard', isShared: true, isSystem: true, gadgets: DEFAULT_GADGETS });
      }
      setDashboards(list);
      setActiveId((prev) => (prev && list.some((d) => d.id === prev) ? prev : list[0]?.id || ''));
    } catch {
      setDashboards([{ id: 'system', projectId: null, userId: '', name: 'System Dashboard', isShared: true, isSystem: true, gadgets: DEFAULT_GADGETS }]);
      setActiveId('system');
    }
  }, [projectId]);

  useEffect(() => { load(); }, [load]);

  const active = dashboards.find((d) => d.id === activeId) || dashboards[0];

  const reportFor = useCallback(async (type: JiraGadget['type']) => {
    if (reports[type]) return reports[type];
    try {
      const data = await jiraRequest<any>(`/api/jira/dashboards?action=report&type=${type}&projectId=${encodeURIComponent(projectId)}`);
      const report: JiraReportData = { name: data.name, description: data.description, categories: data.categories, series: data.series, aiSummary: data.aiSummary };
      setReports((prev) => ({ ...prev, [type]: report }));
      return report;
    } catch {
      const local = computeReport(type, tasks, users, {});
      setReports((prev) => ({ ...prev, [type]: local }));
      return local;
    }
  }, [projectId, reports, tasks, users]);

  useEffect(() => {
    const types = new Set<JiraGadget['type']>();
    dashboards.forEach((d) => d.gadgets.forEach((g) => types.add(g.type)));
    types.forEach((t) => { if (!reports[t]) reportFor(t); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dashboards]);

  const saveGadgets = async (gadgets: JiraGadget[]) => {
    if (!active || active.isSystem) { showToast?.({ type: 'info', message: 'Duplicate the system dashboard to edit it' }); return; }
    try {
      await jiraRequest('/api/jira/dashboards', { method: 'PATCH', body: { id: active.id, gadgets } });
      load();
    } catch (e: any) { showToast?.({ type: 'error', message: e?.message }); }
  };

  const addGadget = (type: JiraGadget['type']) => {
    if (!active) return;
    saveGadgets([...(active.gadgets || []), { id: `g-${Date.now()}`, type, title: GADGET_CATALOG.find((g) => g.type === type)?.label || type }]);
  };

  const removeGadget = (gadgetId: string) => {
    if (!active) return;
    saveGadgets((active.gadgets || []).filter((g) => g.id !== gadgetId));
  };

  const createDashboard = async () => {
    try {
      await jiraRequest('/api/jira/dashboards', { method: 'POST', body: { name: newName || `Dashboard ${dashboards.length}`, gadgets: [], isShared: false } });
      setNewName('');
      showToast?.({ type: 'success', message: 'Dashboard created' });
      load();
    } catch (e: any) { showToast?.({ type: 'error', message: e?.message }); }
  };

  const createFromNl = async () => {
    if (!nlText.trim()) return;
    try {
      const data = await jiraRequest<any>('/api/jira/dashboards', { method: 'POST', body: { action: 'naturalLanguageChart', text: nlText } });
      setReports((prev) => ({ ...prev, [data.suggestedType]: data }));
      if (active && !active.isSystem) {
        await jiraRequest('/api/jira/dashboards', { method: 'PATCH', body: { id: active.id, gadgets: [...(active.gadgets || []), { id: `g-${Date.now()}`, type: data.suggestedType, title: nlText.slice(0, 60) }] } });
        load();
      }
      showToast?.({ type: 'success', message: `Chart created: ${data.name}` });
      setNlText('');
    } catch (e: any) {
      const type = 'issue_statistics' as JiraGadget['type'];
      addGadget(type);
      showToast?.({ type: 'info', message: 'Added default chart locally' });
    }
  };

  return (
    <div className="space-y-4 max-w-7xl">
      <div className="flex flex-wrap items-center gap-2">
        <select value={active?.id || ''} onChange={(e) => setActiveId(e.target.value)} className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-3 py-2">
          {dashboards.map((d) => <option key={d.id} value={d.id}>{d.name}{d.isSystem ? ' (system)' : d.isShared ? ' (shared)' : ''}</option>)}
        </select>
        <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New dashboard name" className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-2 py-2" />
        <button onClick={createDashboard} className="inline-flex items-center gap-1 rounded bg-blue-600 text-white text-sm px-3 py-2 hover:bg-blue-700"><Plus size={14} /> Create</button>
        {active && !active.isSystem && (
          <>
            <button onClick={async () => { await jiraRequest('/api/jira/dashboards', { method: 'PATCH', body: { id: active.id, isShared: !active.isShared, name: active.name, gadgets: active.gadgets } }).catch(() => null); load(); }} className="inline-flex items-center gap-1 rounded border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 text-sm px-3 py-2"><Share2 size={14} /> {active.isShared ? 'Make private' : 'Share'}</button>
            <button onClick={async () => { await jiraRequest('/api/jira/dashboards', { method: 'DELETE', body: { id: active.id } }).catch(() => null); load(); }} className="inline-flex items-center gap-1 rounded border border-red-300 dark:border-red-700 text-red-600 dark:text-red-300 text-sm px-3 py-2"><Trash2 size={14} /> Delete</button>
          </>
        )}
      </div>

      <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
        <div className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-2 flex items-center gap-2"><Sparkles size={15} /> Space Insights — describe a chart in plain language</div>
        <div className="flex flex-wrap gap-2">
          <input value={nlText} onChange={(e) => setNlText(e.target.value)} placeholder="e.g. show burndown for this sprint, or created vs resolved where status != Done" className="flex-1 min-w-[260px] rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-3 py-2" />
          <button onClick={createFromNl} className="rounded bg-indigo-600 text-white text-sm px-3 py-2 hover:bg-indigo-700">Create chart</button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1">
        {GADGET_CATALOG.map((g) => (
          <button key={g.type} onClick={() => addGadget(g.type)} className="text-xs rounded-full border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 px-2.5 py-1 hover:bg-gray-50 dark:hover:bg-gray-700">+ {g.label}</button>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {(active?.gadgets || []).map((g) => (
          <GadgetCard
            key={g.id}
            gadget={g}
            report={reports[g.type]}
            tasks={tasks}
            users={users}
            onRemove={() => removeGadget(g.id)}
            canRemove={!active?.isSystem}
          />
        ))}
        {!active?.gadgets?.length && (
          <div className="md:col-span-2 text-sm text-gray-500 bg-white dark:bg-gray-800 border border-dashed border-gray-300 dark:border-gray-600 rounded-lg p-8 text-center">
            No gadgets yet — add one from the catalog above or describe it in Space Insights.
          </div>
        )}
      </div>

      <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
        <div className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-3 flex items-center gap-2"><BarChart3 size={15} /> Built-in report catalog</div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {REPORT_GROUPS.map((group) => (
            <div key={group.group}>
              <div className="text-xs font-semibold uppercase text-gray-500 dark:text-gray-400 mb-1">{group.group}</div>
              {group.types.map((t) => (
                <button key={t} onClick={async () => { const r = await reportFor(t); showToast?.({ type: 'info', message: r.aiSummary || r.name }); }} className="block w-full text-left text-sm py-1 text-gray-700 dark:text-gray-200 hover:text-indigo-600">
                  {GADGET_CATALOG.find((g) => g.type === t)?.label || t}
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function GadgetCard({ gadget, report, tasks, users, onRemove, canRemove }: {
  gadget: JiraGadget;
  report?: JiraReportData;
  tasks: Task[];
  users: User[];
  onRemove: () => void;
  canRemove: boolean;
}) {
  const data = report || computeReport(gadget.type, tasks, users, {});
  return (
    <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-gray-200">
          <Activity size={14} /> {gadget.title}
        </div>
        {canRemove && <button onClick={onRemove} className="text-gray-400 hover:text-red-500"><Trash2 size={13} /></button>}
      </div>
      {gadget.type === 'assigned_to_me' ? (
        <ul className="text-sm space-y-1">
          {tasks.filter((t) => t.status !== 'Done').slice(0, 6).map((t) => (
            <li key={t.id} className="flex justify-between gap-2"><span className="truncate">{t.title}</span><span className="text-xs text-gray-500">{t.status}</span></li>
          ))}
          {!tasks.length && <li className="text-gray-500">Nothing assigned.</li>}
        </ul>
      ) : gadget.type === 'activity_stream' ? (
        <ul className="text-sm space-y-1">
          {[...tasks].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()).slice(0, 6).map((t) => (
            <li key={t.id} className="text-gray-600 dark:text-gray-300 truncate">• {t.title} — updated {new Date(t.updatedAt).toLocaleDateString()}</li>
          ))}
        </ul>
      ) : gadget.type === 'project_summary' ? (
        <div className="text-sm space-y-1">
          <div className="flex justify-between"><span>Total</span><b>{tasks.length}</b></div>
          <div className="flex justify-between"><span>Done</span><b>{tasks.filter((t) => t.status === 'Done').length}</b></div>
          <div className="flex justify-between"><span>In progress</span><b>{tasks.filter((t) => t.status === 'In Progress').length}</b></div>
          <div className="flex justify-between"><span>Overdue</span><b>{tasks.filter((t) => t.dueDate && new Date(t.dueDate) < new Date() && t.status !== 'Done').length}</b></div>
        </div>
      ) : (
        <>
          <SimpleChart report={data} />
          <p className="mt-2 text-xs text-gray-500 dark:text-gray-400 flex items-start gap-1"><Sparkles size={11} className="mt-0.5 shrink-0" /> {data.aiSummary || generateReportInsight(data)}</p>
        </>
      )}
    </div>
  );
}

export function SimpleChart({ report }: { report: JiraReportData }) {
  const flat = report.series[0]?.values || [];
  const max = Math.max(1, ...report.series.flatMap((s) => s.values.map((v) => v.y)));
  if (!flat.length) return <div className="text-sm text-gray-500 py-6 text-center">No data yet.</div>;
  const isMulti = report.series.length > 1 && report.series[0].values.length > 1;
  const w = 480, h = 180, pad = 28;

  if (isMulti) {
    return (
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full">
        {report.series.map((s, si) => {
          const pts = s.values.map((v, i) => `${pad + (i * (w - pad * 2)) / Math.max(1, s.values.length - 1)},${h - pad - (v.y / max) * (h - pad * 2)}`).join(' ');
          const colors = ['#6366f1', '#22c55e', '#f59e0b', '#ef4444'];
          return <polyline key={si} points={pts} fill="none" stroke={colors[si % colors.length]} strokeWidth={2} />;
        })}
        <line x1={pad} y1={h - pad} x2={w - pad} y2={h - pad} stroke="#9ca3af" strokeWidth={1} />
        <line x1={pad} y1={pad} x2={pad} y2={h - pad} stroke="#9ca3af" strokeWidth={1} />
      </svg>
    );
  }

  const barWidth = Math.max(8, (w - pad * 2) / flat.length - 4);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full">
      {flat.map((v, i) => {
        const barH = (v.y / max) * (h - pad * 2);
        return (
          <g key={i}>
            <rect x={pad + i * ((w - pad * 2) / flat.length)} y={h - pad - barH} width={barWidth} height={Math.max(1, barH)} rx={2} fill="#6366f1" />
            {i % Math.ceil(flat.length / 8) === 0 && (
              <text x={pad + i * ((w - pad * 2) / flat.length) + barWidth / 2} y={h - 8} fontSize={8} textAnchor="middle" fill="#9ca3af">{String(v.x).slice(5)}</text>
            )}
            <text x={pad + i * ((w - pad * 2) / flat.length) + barWidth / 2} y={h - pad - barH - 3} fontSize={8} textAnchor="middle" fill="#6b7280">{v.y}</text>
          </g>
        );
      })}
      <line x1={pad} y1={h - pad} x2={w - pad} y2={h - pad} stroke="#9ca3af" strokeWidth={1} />
    </svg>
  );
}
