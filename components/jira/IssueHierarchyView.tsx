'use client';

import React, { useMemo, useState } from 'react';
import type { Task, User } from '@/types';
import { jiraRequest } from '@/lib/jira-client';
import { useToast } from '@/components/ui/Toast';
import { ChevronDown, ChevronRight, GitBranch, Link2, Trash2, Zap } from 'lucide-react';

interface Props { projectId: string; tasks?: Task[]; users?: User[]; onRefresh?: () => void }

const TYPE_COLOR: Record<string, string> = {
  Epic: 'bg-violet-100 dark:bg-violet-900/40 text-violet-700 dark:text-violet-300',
  Story: 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300',
  Task: 'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300',
  Bug: 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300',
  Subtask: 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300',
};

export default function IssueHierarchyView({ projectId, tasks = [], users = [], onRefresh }: Props) {
  const { showToast } = useToast();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [linkTaskId, setLinkTaskId] = useState('');
  const [linkType, setLinkType] = useState('relates to');
  const [bulk, setBulk] = useState({ status: '', priority: '', assigneeId: '' });

  const roots = useMemo(() => tasks.filter((t) => !t.parentId && !t.epicId), [tasks]);
  const epics = useMemo(() => tasks.filter((t) => (t.issueType || 'Task') === 'Epic' || t.epicId || t.parentId), [tasks]);

  const childrenOf = (parentId: string) =>
    tasks.filter((t) => t.parentId === parentId || t.epicId === parentId);

  const rollup = (id: string): { total: number; done: number } => {
    const kids = childrenOf(id);
    let total = kids.length, done = kids.filter((k) => k.status === 'Done').length;
    for (const k of kids) {
      const r = rollup(k.id);
      total += r.total; done += r.done;
    }
    return { total, done };
  };

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const runBulk = async (mode: 'update' | 'delete') => {
    const ids = [...selected];
    if (!ids.length) return;
    try {
      if (mode === 'delete') {
        await jiraRequest('/api/jira/work-items', { method: 'POST', body: { action: 'bulk', projectId, taskIds: ids, delete: true } });
        showToast?.({ type: 'success', message: `Deleted ${ids.length} work item(s)` });
      } else {
        const patch: Record<string, unknown> = {};
        if (bulk.status) patch.status = bulk.status;
        if (bulk.priority) patch.priority = bulk.priority;
        if (bulk.assigneeId) patch.assigneeId = bulk.assigneeId;
        await jiraRequest('/api/jira/work-items', { method: 'POST', body: { action: 'bulk', projectId, taskIds: ids, patch } });
        showToast?.({ type: 'success', message: `Updated ${ids.length} work item(s)` });
      }
      setSelected(new Set());
      onRefresh?.();
    } catch (e: any) { showToast?.({ type: 'error', message: e?.message }); }
  };

  const convertType = async (taskId: string, issueType: string) => {
    try {
      await jiraRequest('/api/jira/work-items', { method: 'POST', body: { action: 'convert', projectId, taskId, issueType } });
      showToast?.({ type: 'success', message: `Converted to ${issueType}` });
      onRefresh?.();
    } catch (e: any) { showToast?.({ type: 'error', message: e?.message }); }
  };

  const addLink = async () => {
    if (!linkTaskId) return;
    try {
      await jiraRequest('/api/jira/work-items', { method: 'POST', body: { action: 'link', projectId, sourceTaskId: [...selected][0] || tasks[0]?.id, targetTaskId: linkTaskId, linkType } });
      showToast?.({ type: 'success', message: 'Link created' });
      setLinkTaskId('');
      onRefresh?.();
    } catch (e: any) { showToast?.({ type: 'error', message: e?.message }); }
  };

  const Row = ({ task, depth }: { task: Task; depth: number }) => {
    const kids = childrenOf(task.id);
    const isCollapsed = collapsed[task.id];
    const r = rollup(task.id);
    return (
      <>
        <div className={`flex items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-gray-50 dark:hover:bg-gray-700/50 ${selected.has(task.id) ? 'bg-indigo-50 dark:bg-indigo-900/30' : ''}`} style={{ paddingLeft: depth * 20 + 8 }}>
          <button onClick={() => setCollapsed((c) => ({ ...c, [task.id]: !c[task.id] }))} className="text-gray-400">
            {kids.length ? (isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />) : <span className="inline-block w-[14px]" />}
          </button>
          <input type="checkbox" checked={selected.has(task.id)} onChange={() => toggleSelect(task.id)} className="accent-indigo-600" />
          <span className={`text-[10px] rounded px-1.5 py-0.5 font-medium ${TYPE_COLOR[task.issueType || 'Task'] || TYPE_COLOR.Task}`}>{task.issueType || 'Task'}</span>
          <span className="flex-1 truncate text-gray-800 dark:text-gray-100">{task.title}</span>
          {kids.length > 0 && <span className="text-[11px] text-gray-500">{r.done}/{r.total} done</span>}
          <span className="text-xs text-gray-500 w-20 text-right">{task.status}</span>
          <span className="text-xs text-gray-500 w-16 text-right hidden sm:inline">{users.find((u) => u.id === task.assigneeId)?.name?.split(' ')[0] || '—'}</span>
          <select value="" onChange={(e) => e.target.value && convertType(task.id, e.target.value)} className="text-[11px] rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-500 px-1 py-0.5">
            <option value="">Convert…</option>
            {['Epic', 'Story', 'Task', 'Bug', 'Subtask'].map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <button onClick={async () => { await jiraRequest('/api/jira/work-items', { method: 'DELETE', body: { id: task.id } }).catch(() => null); onRefresh?.(); }} className="text-gray-400 hover:text-red-500"><Trash2 size={13} /></button>
        </div>
        {!isCollapsed && kids.map((k) => <Row key={k.id} task={k} depth={depth + 1} />)}
      </>
    );
  };

  return (
    <div className="space-y-4 max-w-6xl">
      <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4 space-y-2">
        <div className="text-sm font-semibold text-gray-700 dark:text-gray-200">Bulk operations ({selected.size} selected)</div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={bulk.status} onChange={(e) => setBulk({ ...bulk, status: e.target.value })} className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-2 py-1.5">
            <option value="">Status…</option>
            {['To Do', 'In Progress', 'Review', 'Done'].map((s) => <option key={s}>{s}</option>)}
          </select>
          <select value={bulk.priority} onChange={(e) => setBulk({ ...bulk, priority: e.target.value })} className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-2 py-1.5">
            <option value="">Priority…</option>
            {['Low', 'Medium', 'High', 'Critical'].map((p) => <option key={p}>{p}</option>)}
          </select>
          <select value={bulk.assigneeId} onChange={(e) => setBulk({ ...bulk, assigneeId: e.target.value })} className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-2 py-1.5">
            <option value="">Assignee…</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          <button disabled={!selected.size} onClick={() => runBulk('update')} className="rounded bg-indigo-600 text-white text-sm px-3 py-1.5 hover:bg-indigo-700 disabled:opacity-50">Apply</button>
          <button disabled={!selected.size} onClick={() => runBulk('delete')} className="rounded border border-red-300 dark:border-red-700 text-red-600 dark:text-red-300 text-sm px-3 py-1.5 disabled:opacity-50">Delete selected</button>
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Link2 size={14} className="text-gray-400" />
          <select value={linkType} onChange={(e) => setLinkType(e.target.value)} className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-2 py-1.5">
            {['blocks', 'is blocked by', 'relates to', 'duplicates', 'clones', 'depends on'].map((t) => <option key={t}>{t}</option>)}
          </select>
          <select value={linkTaskId} onChange={(e) => setLinkTaskId(e.target.value)} className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-2 py-1.5">
            <option value="">Link selected to…</option>
            {tasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </select>
          <button disabled={!linkTaskId || !selected.size} onClick={addLink} className="rounded border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 text-sm px-3 py-1.5 disabled:opacity-50">Link</button>
        </div>
      </div>

      <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg">
        <div className="px-4 py-2 border-b border-gray-200 dark:border-gray-700 text-sm font-semibold text-gray-700 dark:text-gray-200 flex items-center gap-2">
          <GitBranch size={14} /> Epic → Story/Task/Bug → Subtask hierarchy
        </div>
        <div className="p-2">
          {roots.length === 0 && epics.length === 0 && <div className="text-sm text-gray-500 p-3">No work items yet.</div>}
          {roots.map((t) => <Row key={t.id} task={t} depth={0} />)}
        </div>
      </div>
    </div>
  );
}
