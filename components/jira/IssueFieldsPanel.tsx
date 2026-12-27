'use client';

import React, { useEffect, useState } from 'react';
import type { Task, User } from '@/types';
import { jiraRequest } from '@/lib/jira-client';
import { DEFAULT_ISSUE_TYPES, DEFAULT_RESOLUTIONS } from '@/lib/jira-core';
import { useToast } from '@/components/ui/Toast';
import { CheckSquare, Link2, ListChecks, Plus, Save, Square, X } from 'lucide-react';

interface Props { task: Task; users: User[]; projectId: string; onSaved?: () => void }

interface Config {
  issueTypes: Array<{ id: string; name: string; kind: string }>;
  customFields: Array<{ id: string; name: string; fieldType: string; config: any; formula?: string }>;
  resolutions: string[];
  securityLevels: Array<{ id: string; name: string }>;
  links: Array<{ id: string; sourceTaskId: string; targetTaskId: string; linkType: string }>;
  checklists: Array<{ id: string; taskId: string; label: string; done: boolean }>;
}

const FIELD_TYPES = ['text', 'number', 'currency', 'percentage', 'date', 'select', 'multiselect', 'user', 'url', 'labels', 'checkbox', 'formula'] as const;

export default function IssueFieldsPanel({ task, users, projectId, onSaved }: Props) {
  const { showToast } = useToast();
  const [config, setConfig] = useState<Config>({ issueTypes: DEFAULT_ISSUE_TYPES, customFields: [], resolutions: DEFAULT_RESOLUTIONS, securityLevels: [], links: [], checklists: [] });
  const [allTasks, setAllTasks] = useState<Task[]>([]);
  const [form, setForm] = useState<Record<string, any>>({});
  const [cfValues, setCfValues] = useState<Record<string, any>>({});
  const [linkType, setLinkType] = useState('relates to');
  const [linkTarget, setLinkTarget] = useState('');
  const [checkItem, setCheckItem] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const data = await jiraRequest<any>(`/api/jira/work-items?projectId=${encodeURIComponent(projectId)}`);
      setConfig({
        issueTypes: data.issueTypes?.length ? data.issueTypes : DEFAULT_ISSUE_TYPES,
        customFields: data.customFields || [],
        resolutions: DEFAULT_RESOLUTIONS,
        securityLevels: data.securityLevels || [],
        links: (data.links || []).filter((l: any) => l.sourceTaskId === task.id || l.targetTaskId === task.id),
        checklists: (data.checklists || []).filter((c: any) => c.taskId === task.id),
      });
      setAllTasks(data.tasks || []);
      const stored: Record<string, any> = {};
      for (const v of data.fieldValues || []) {
        if (v.taskId === task.id) stored[v.fieldId] = v.value;
      }
      setCfValues(stored);
      setForm({
        issueType: task.issueType || 'Task',
        epicId: task.epicId || '',
        parentId: task.parentId || '',
        resolution: task.resolution || '',
        storyPoints: task.storyPoints ?? '',
        reporterId: task.reporterId || '',
        fixVersion: task.fixVersion || '',
        affectedVersion: task.affectedVersion || '',
        components: (task.components || []).join(', '),
        environment: task.environment || '',
        securityLevelId: task.securityLevelId || '',
        originalEstimateMinutes: task.originalEstimateMinutes ?? '',
        remainingEstimateMinutes: task.remainingEstimateMinutes ?? '',
      });
    } catch {
      setForm({ issueType: task.issueType || 'Task', resolution: '', storyPoints: task.storyPoints ?? '' });
    }
  };

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [task.id, projectId]);

  const save = async () => {
    setBusy(true);
    try {
      await jiraRequest('/api/jira/work-items', {
        method: 'PATCH',
        body: {
          id: task.id,
          projectId,
          ...form,
          storyPoints: form.storyPoints === '' ? null : Number(form.storyPoints),
          components: String(form.components || '').split(',').map((s: string) => s.trim()).filter(Boolean),
          securityLevelId: form.securityLevelId || null,
          epicId: form.epicId || null,
          parentId: form.parentId || null,
          originalEstimateMinutes: form.originalEstimateMinutes === '' ? null : Number(form.originalEstimateMinutes),
          remainingEstimateMinutes: form.remainingEstimateMinutes === '' ? null : Number(form.remainingEstimateMinutes),
          customFields: config.customFields.map((f) => ({ fieldId: f.id, value: cfValues[f.id] ?? null })),
        },
      });
      showToast?.({ type: 'success', message: 'Work item saved' });
      onSaved?.();
      load();
    } catch (e: any) { showToast?.({ type: 'error', message: e?.message }); }
    finally { setBusy(false); }
  };

  const addLink = async () => {
    if (!linkTarget) return;
    try {
      await jiraRequest('/api/jira/work-items', { method: 'POST', body: { action: 'link', projectId, sourceTaskId: task.id, targetTaskId: linkTarget, linkType } });
      showToast?.({ type: 'success', message: 'Link created' });
      setLinkTarget('');
      load();
    } catch (e: any) { showToast?.({ type: 'error', message: e?.message }); }
  };

  const addChecklist = async () => {
    if (!checkItem.trim()) return;
    try {
      await jiraRequest('/api/jira/work-items', { method: 'POST', body: { action: 'checklist', mode: 'add', projectId, taskId: task.id, label: checkItem, sortOrder: config.checklists.length } });
      setCheckItem('');
      load();
    } catch (e: any) { showToast?.({ type: 'error', message: e?.message }); }
  };

  const epics = allTasks.filter((t) => (t.issueType || 'Task') === 'Epic' && t.id !== task.id);
  const linkCandidates = allTasks.filter((t) => t.id !== task.id);

  const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <div className="grid grid-cols-[150px_1fr] gap-2 items-center py-1.5">
      <label className="text-xs font-medium text-gray-600 dark:text-gray-300">{label}</label>
      {children}
    </div>
  );
  const inputCls = 'w-full rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-2 py-1.5';

  return (
    <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4 space-y-4">
      <div className="flex items-center justify-between">
        <div className="text-sm font-semibold text-gray-700 dark:text-gray-200">Work item details — {task.title}</div>
        <button disabled={busy} onClick={save} className="inline-flex items-center gap-1 rounded bg-indigo-600 text-white text-sm px-3 py-1.5 hover:bg-indigo-700 disabled:opacity-50"><Save size={13} /> Save</button>
      </div>

      <div className="grid gap-x-6 md:grid-cols-2">
        <div>
          <Row label="Issue type">
            <select className={inputCls} value={form.issueType} onChange={(e) => setForm({ ...form, issueType: e.target.value })}>
              {config.issueTypes.map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}
            </select>
          </Row>
          <Row label="Epic">
            <select className={inputCls} value={form.epicId} onChange={(e) => setForm({ ...form, epicId: e.target.value })}>
              <option value="">None</option>
              {epics.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
            </select>
          </Row>
          <Row label="Parent">
            <select className={inputCls} value={form.parentId} onChange={(e) => setForm({ ...form, parentId: e.target.value })}>
              <option value="">None</option>
              {linkCandidates.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
            </select>
          </Row>
          <Row label="Resolution">
            <select className={inputCls} value={form.resolution} onChange={(e) => setForm({ ...form, resolution: e.target.value })}>
              <option value="">Unresolved</option>
              {config.resolutions.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </Row>
          <Row label="Story points">
            <input type="number" min={0} className={inputCls} value={form.storyPoints} onChange={(e) => setForm({ ...form, storyPoints: e.target.value })} />
          </Row>
          <Row label="Reporter">
            <select className={inputCls} value={form.reporterId} onChange={(e) => setForm({ ...form, reporterId: e.target.value })}>
              <option value="">Unassigned</option>
              {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </Row>
        </div>
        <div>
          <Row label="Fix version">
            <input className={inputCls} value={form.fixVersion} onChange={(e) => setForm({ ...form, fixVersion: e.target.value })} placeholder="v1.2.0" />
          </Row>
          <Row label="Affects version">
            <input className={inputCls} value={form.affectedVersion} onChange={(e) => setForm({ ...form, affectedVersion: e.target.value })} />
          </Row>
          <Row label="Components">
            <input className={inputCls} value={form.components} onChange={(e) => setForm({ ...form, components: e.target.value })} placeholder="api, ui" />
          </Row>
          <Row label="Environment">
            <input className={inputCls} value={form.environment} onChange={(e) => setForm({ ...form, environment: e.target.value })} placeholder="prod, staging" />
          </Row>
          <Row label="Security level">
            <select className={inputCls} value={form.securityLevelId} onChange={(e) => setForm({ ...form, securityLevelId: e.target.value })}>
              <option value="">Public</option>
              {config.securityLevels.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Row>
          <Row label="Original est. (min)">
            <input type="number" min={0} className={inputCls} value={form.originalEstimateMinutes} onChange={(e) => setForm({ ...form, originalEstimateMinutes: e.target.value })} />
          </Row>
          <Row label="Remaining est. (min)">
            <input type="number" min={0} className={inputCls} value={form.remainingEstimateMinutes} onChange={(e) => setForm({ ...form, remainingEstimateMinutes: e.target.value })} />
          </Row>
        </div>
      </div>

      {config.customFields.length > 0 && (
        <div className="border-t border-gray-200 dark:border-gray-700 pt-3">
          <div className="text-xs font-semibold uppercase text-gray-500 mb-2">Custom fields</div>
          <div className="grid gap-x-6 md:grid-cols-2">
            {config.customFields.map((f) => (
              <Row key={f.id} label={f.name + (f.fieldType === 'formula' ? ' (formula)' : '')}>
                {f.fieldType === 'formula' ? (
                  <div className="text-sm text-indigo-700 dark:text-indigo-300 font-mono">{String(cfValues[f.id] ?? '—')}</div>
                ) : f.fieldType === 'select' ? (
                  <select className={inputCls} value={cfValues[f.id] ?? ''} onChange={(e) => setCfValues({ ...cfValues, [f.id]: e.target.value })}>
                    <option value="">—</option>
                    {(f.config?.options || []).map((o: string) => <option key={o} value={o}>{o}</option>)}
                  </select>
                ) : f.fieldType === 'checkbox' ? (
                  <input type="checkbox" checked={!!cfValues[f.id]} onChange={(e) => setCfValues({ ...cfValues, [f.id]: e.target.checked })} />
                ) : f.fieldType === 'multiselect' || f.fieldType === 'labels' ? (
                  <input className={inputCls} value={Array.isArray(cfValues[f.id]) ? (cfValues[f.id] as string[]).join(', ') : ''} onChange={(e) => setCfValues({ ...cfValues, [f.id]: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })} />
                ) : f.fieldType === 'user' ? (
                  <select className={inputCls} value={cfValues[f.id] ?? ''} onChange={(e) => setCfValues({ ...cfValues, [f.id]: e.target.value })}>
                    <option value="">—</option>
                    {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                  </select>
                ) : (
                  <input
                    type={f.fieldType === 'number' || f.fieldType === 'currency' || f.fieldType === 'percentage' ? 'number' : f.fieldType === 'date' ? 'date' : 'text'}
                    className={inputCls}
                    value={cfValues[f.id] ?? ''}
                    onChange={(e) => setCfValues({ ...cfValues, [f.id]: e.target.value })}
                  />
                )}
              </Row>
            ))}
          </div>
        </div>
      )}

      <div className="border-t border-gray-200 dark:border-gray-700 pt-3">
        <div className="text-xs font-semibold uppercase text-gray-500 mb-2 flex items-center gap-1"><Link2 size={12} /> Links</div>
        <div className="flex flex-wrap gap-2 mb-2">
          <select className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-2 py-1.5" value={linkType} onChange={(e) => setLinkType(e.target.value)}>
            {['blocks', 'is blocked by', 'relates to', 'duplicates', 'clones', 'depends on'].map((t) => <option key={t}>{t}</option>)}
          </select>
          <select className="flex-1 min-w-[200px] rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-2 py-1.5" value={linkTarget} onChange={(e) => setLinkTarget(e.target.value)}>
            <option value="">Select work item…</option>
            {linkCandidates.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </select>
          <button onClick={addLink} className="inline-flex items-center gap-1 rounded border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 text-sm px-2 py-1.5"><Plus size={13} /> Link</button>
        </div>
        {config.links.map((l) => (
          <div key={l.id} className="flex items-center gap-2 text-sm py-1 border-b border-gray-100 dark:border-gray-700 last:border-0">
            <span className="rounded bg-gray-100 dark:bg-gray-700 px-1.5 text-xs">{l.linkType}</span>
            <span className="truncate flex-1 text-gray-700 dark:text-gray-200">
              {l.sourceTaskId === task.id ? '→ ' : '← '}
              {(allTasks.find((t) => t.id === (l.sourceTaskId === task.id ? l.targetTaskId : l.sourceTaskId)) || {}).title}
            </span>
            <button onClick={async () => { await jiraRequest('/api/jira/work-items', { method: 'POST', body: { action: 'unlink', linkId: l.id } }).catch(() => null); load(); }} className="text-gray-400 hover:text-red-500"><X size={13} /></button>
          </div>
        ))}
      </div>

      <div className="border-t border-gray-200 dark:border-gray-700 pt-3">
        <div className="text-xs font-semibold uppercase text-gray-500 mb-2 flex items-center gap-1"><ListChecks size={12} /> Checklist / subtasks</div>
        <div className="flex gap-2 mb-2">
          <input className="flex-1 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-2 py-1.5" value={checkItem} onChange={(e) => setCheckItem(e.target.value)} placeholder="Add checklist item…" onKeyDown={(e) => { if (e.key === 'Enter') addChecklist(); }} />
          <button onClick={addChecklist} className="inline-flex items-center gap-1 rounded bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 text-sm px-3"><Plus size={13} /></button>
        </div>
        {config.checklists.map((c) => (
          <div key={c.id} className="flex items-center gap-2 text-sm py-1">
            <button onClick={async () => { await jiraRequest('/api/jira/work-items', { method: 'POST', body: { action: 'checklist', mode: 'toggle', itemId: c.id, done: !c.done } }).catch(() => null); load(); }}>
              {c.done ? <CheckSquare size={15} className="text-green-600" /> : <Square size={15} className="text-gray-400" />}
            </button>
            <span className={`flex-1 truncate ${c.done ? 'line-through text-gray-400' : 'text-gray-700 dark:text-gray-200'}`}>{c.label}</span>
            <button onClick={async () => { await jiraRequest('/api/jira/work-items', { method: 'POST', body: { action: 'checklist', mode: 'delete', itemId: c.id } }).catch(() => null); load(); }} className="text-gray-400 hover:text-red-500"><X size={13} /></button>
          </div>
        ))}
      </div>
    </div>
  );
}
