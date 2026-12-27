'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { Task, User, Status } from '@/types';
import type { BoardConfig, BoardColumn, BoardSwimlane } from '@/types/jira';
import { jiraRequest, rowsToCamel } from '@/lib/jira-client';
import { DEFAULT_COLUMNS } from '@/lib/jira-core';
import { useToast } from '@/components/ui/Toast';
import { Columns3, Plus, Settings2, Trash2, Zap, User as UserIcon, Bug, BookOpen, CheckSquare, GitBranch, AlertTriangle } from 'lucide-react';

interface Props { projectId: string; tasks?: Task[]; users?: User[]; onRefresh?: () => void }

const TYPE_META: Record<string, { icon: React.ReactNode; color: string }> = {
  Epic: { icon: <Zap size={13} />, color: '#7c3aed' },
  Story: { icon: <BookOpen size={13} />, color: '#22c55e' },
  Task: { icon: <CheckSquare size={13} />, color: '#3b82f6' },
  Bug: { icon: <Bug size={13} />, color: '#ef4444' },
  Subtask: { icon: <GitBranch size={13} />, color: '#64748b' },
};

export default function SprintBoardView({ projectId, tasks = [], users = [], onRefresh }: Props) {
  const { showToast } = useToast();
  const [boards, setBoards] = useState<BoardConfig[]>([]);
  const [board, setBoard] = useState<BoardConfig | null>(null);
  const [configOpen, setConfigOpen] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [localTasks, setLocalTasks] = useState<Task[]>(tasks);

  const load = useCallback(async () => {
    try {
      const data = await jiraRequest<any>(`/api/jira/boards?projectId=${encodeURIComponent(projectId)}`);
      setBoards(data.boards || []);
      setBoard(data.board || data.boards?.[0] || null);
    } catch (e: any) {
      setBoard({ id: 'default', projectId, name: 'Default Board', columns: DEFAULT_COLUMNS, swimlanes: [], isDefault: true });
    }
  }, [projectId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setLocalTasks(tasks); }, [tasks]);

  const columns: BoardColumn[] = board?.columns?.length ? board.columns : DEFAULT_COLUMNS;

  const swimlaneGroups = useMemo(() => {
    const list: Array<{ key: string; label: string; tasks: Task[] }> = [{ key: 'all', label: 'All work', tasks: localTasks }];
    const lanes: BoardSwimlane[] = board?.swimlanes || [];
    if (lanes.length) {
      return lanes.map((lane) => {
        let filtered: Task[] = [];
        switch (lane.type) {
          case 'assignee': filtered = localTasks.filter((t) => t.assigneeId === lane.value || (!lane.value && !t.assigneeId)); break;
          case 'epic': filtered = localTasks.filter((t) => t.epicId === lane.value || (!lane.value && !t.epicId)); break;
          case 'issueType': filtered = localTasks.filter((t) => (t.issueType || 'Task') === lane.value); break;
          case 'priority': filtered = localTasks.filter((t) => t.priority === lane.value); break;
          case 'label': filtered = localTasks.filter((t) => (t.tags || []).includes(lane.value || '')); break;
          default: filtered = localTasks;
        }
        return { key: `${lane.type}:${lane.value || 'none'}`, label: lane.type === 'assignee' ? (users.find((u) => u.id === lane.value)?.name || 'Unassigned') : `${lane.type}: ${lane.value || 'none'}`, tasks: filtered };
      });
    }
    return list;
  }, [localTasks, board, users]);

  const statusOfColumn = (col: BoardColumn) => col.statuses;

  const moveTask = async (taskId: string, targetStatuses: string[]) => {
    const task = localTasks.find((t) => t.id === taskId);
    if (!task || !targetStatuses.length) return;
    const targetStatus = targetStatuses[0];
    if (task.status === targetStatus) return;

    // WIP limit check
    const col = columns.find((c) => c.statuses.includes(targetStatus));
    if (col?.wipLimit) {
      const inCol = localTasks.filter((t) => col.statuses.includes(t.status) && t.id !== taskId).length;
      if (inCol >= col.wipLimit) {
        showToast?.({ type: 'error', message: `WIP limit reached for "${col.name}" (${col.wipLimit}). Finish work before pulling more.` });
        return;
      }
    }
    setLocalTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, status: targetStatus as Status } : t)));
    try {
      await jiraRequest('/api/jira/work-items', { method: 'PATCH', body: { id: taskId, status: targetStatus } });
      showToast?.({ type: 'success', message: `Moved to ${targetStatus}` });
      onRefresh?.();
    } catch (e: any) {
      setLocalTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, status: task.status } : t)));
      showToast?.({ type: 'error', message: e?.message || 'Move failed' });
    }
  };

  const saveBoard = async (patch: Partial<BoardConfig> & { id: string }) => {
    try {
      await jiraRequest('/api/jira/boards', { method: 'PATCH', body: patch });
      showToast?.({ type: 'success', message: 'Board updated' });
      load();
    } catch (e: any) { showToast?.({ type: 'error', message: e?.message }); }
  };

  const createBoard = async () => {
    try {
      await jiraRequest('/api/jira/boards', { method: 'POST', body: { projectId, name: `Board ${boards.length + 1}`, columns: DEFAULT_COLUMNS, swimlanes: [] } });
      showToast?.({ type: 'success', message: 'Board created' });
      load();
    } catch (e: any) { showToast?.({ type: 'error', message: e?.message }); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select
          className="rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-sm text-gray-800 dark:text-gray-100 px-3 py-2"
          value={board?.id || ''}
          onChange={(e) => setBoard(boards.find((b) => b.id === e.target.value) || null)}
        >
          {boards.map((b) => <option key={b.id} value={b.id}>{b.name}{b.isDefault ? ' (default)' : ''}</option>)}
        </select>
        <button onClick={createBoard} className="inline-flex items-center gap-1 text-sm px-3 py-2 rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800">
          <Plus size={14} /> New board
        </button>
        <button onClick={() => setConfigOpen((v) => !v)} className="inline-flex items-center gap-1 text-sm px-3 py-2 rounded-md border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-900/30">
          <Settings2 size={14} /> Configure board
        </button>
      </div>

      {configOpen && board && (
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-gray-800 dark:text-gray-100"><Columns3 size={16} /> Columns, status mapping & WIP limits</div>
          <div className="grid gap-2">
            {columns.map((col, idx) => (
              <div key={col.id} className="flex flex-wrap items-center gap-2 text-sm">
                <input
                  className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 px-2 py-1 w-40"
                  value={col.name}
                  onChange={(e) => {
                    const next = columns.map((c, i) => (i === idx ? { ...c, name: e.target.value } : c));
                    setBoard({ ...board, columns: next });
                  }}
                />
                <input
                  className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 px-2 py-1 flex-1 min-w-[200px]"
                  placeholder="Mapped statuses (comma separated)"
                  value={col.statuses.join(', ')}
                  onChange={(e) => {
                    const next = columns.map((c, i) => (i === idx ? { ...c, statuses: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) } : c));
                    setBoard({ ...board, columns: next });
                  }}
                />
                <input
                  type="number"
                  min={0}
                  className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 px-2 py-1 w-20"
                  placeholder="WIP"
                  value={col.wipLimit ?? ''}
                  onChange={(e) => {
                    const next = columns.map((c, i) => (i === idx ? { ...c, wipLimit: e.target.value ? Number(e.target.value) : null } : c));
                    setBoard({ ...board, columns: next });
                  }}
                />
                <button
                  onClick={() => setBoard({ ...board, columns: columns.filter((_, i) => i !== idx) })}
                  className="text-red-500 hover:text-red-600"
                  title="Remove column"
                ><Trash2 size={14} /></button>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setBoard({ ...board, columns: [...columns, { id: `col-${Date.now()}`, name: 'New column', statuses: ['To Do'], wipLimit: null }] })}
              className="text-sm px-3 py-1.5 rounded border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200"
            >Add column</button>
            <button
              onClick={() => saveBoard({ id: board.id, columns: board.columns, swimlanes: board.swimlanes })}
              className="text-sm px-3 py-1.5 rounded bg-blue-600 text-white hover:bg-blue-700"
            >Save board</button>
          </div>
          <div className="pt-2 border-t border-gray-200 dark:border-gray-700">
            <div className="text-sm font-semibold text-gray-800 dark:text-gray-100 mb-2">Swimlanes</div>
            <div className="flex flex-wrap gap-2 items-center text-sm">
              <select
                className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 px-2 py-1"
                value={board.swimlanes?.[0]?.type || ''}
                onChange={(e) => {
                  const type = e.target.value as BoardSwimlane['type'];
                  setBoard({ ...board, swimlanes: type ? [{ id: 'lane-1', type, value: '' }] : [] });
                }}
              >
                <option value="">No swimlanes</option>
                <option value="assignee">By assignee</option>
                <option value="epic">By epic</option>
                <option value="issueType">By issue type</option>
                <option value="priority">By priority</option>
                <option value="label">By label</option>
              </select>
              {board.swimlanes?.[0]?.type === 'assignee' && (
                <select
                  className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 px-2 py-1"
                  value={board.swimlanes[0].value || ''}
                  onChange={(e) => setBoard({ ...board, swimlanes: [{ ...board.swimlanes[0], value: e.target.value }] })}
                >
                  <option value="">Unassigned</option>
                  {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              )}
              {board.swimlanes?.[0]?.type === 'issueType' && (
                <select
                  className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 px-2 py-1"
                  value={board.swimlanes[0].value || 'Task'}
                  onChange={(e) => setBoard({ ...board, swimlanes: [{ ...board.swimlanes[0], value: e.target.value }] })}
                >
                  {['Epic', 'Story', 'Task', 'Bug', 'Subtask'].map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              )}
              {board.swimlanes?.[0]?.type === 'priority' && (
                <select
                  className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 px-2 py-1"
                  value={board.swimlanes[0].value || 'High'}
                  onChange={(e) => setBoard({ ...board, swimlanes: [{ ...board.swimlanes[0], value: e.target.value }] })}
                >
                  {['Low', 'Medium', 'High', 'Critical'].map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="space-y-4">
        {swimlaneGroups.map((group) => (
          <div key={group.key} className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{group.label} ({group.tasks.length})</div>
            <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${Math.max(columns.length, 1)}, minmax(220px, 1fr))` }}>
              {columns.map((col) => {
                const colTasks = group.tasks.filter((t) => statusOfColumn(col).includes(t.status));
                const overLimit = !!col.wipLimit && colTasks.length > col.wipLimit;
                return (
                  <div
                    key={col.id}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => { if (dragId) moveTask(dragId, col.statuses); setDragId(null); }}
                    className={`rounded-lg border p-2 min-h-[160px] ${overLimit ? 'border-red-400 dark:border-red-600 bg-red-50/40 dark:bg-red-900/10' : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800'}`}
                  >
                    <div className="flex items-center justify-between mb-2 px-1">
                      <span className="text-sm font-semibold text-gray-700 dark:text-gray-200">{col.name}</span>
                      <span className={`text-xs px-1.5 py-0.5 rounded ${overLimit ? 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300' : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300'}`}>
                        {colTasks.length}{col.wipLimit ? `/${col.wipLimit}` : ''}
                      </span>
                    </div>
                    {overLimit && (
                      <div className="flex items-center gap-1 text-[11px] text-red-600 dark:text-red-400 px-1 mb-1">
                        <AlertTriangle size={12} /> WIP limit exceeded
                      </div>
                    )}
                    <div className="space-y-2">
                      {colTasks.map((task) => {
                        const meta = TYPE_META[task.issueType || 'Task'] || TYPE_META.Task;
                        return (
                          <div
                            key={task.id}
                            draggable
                            onDragStart={() => setDragId(task.id)}
                            onDragEnd={() => setDragId(null)}
                            className="rounded-md border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 p-2 cursor-grab active:cursor-grabbing hover:shadow-sm"
                          >
                            <div className="flex items-center gap-1.5 mb-1">
                              <span style={{ color: meta.color }}>{meta.icon}</span>
                              <span className="text-xs text-gray-500 dark:text-gray-400">{task.issueType || 'Task'}</span>
                              {task.storyPoints != null && <span className="ml-auto text-[11px] rounded-full bg-gray-200 dark:bg-gray-700 px-1.5">{task.storyPoints}</span>}
                            </div>
                            <div className="text-sm font-medium text-gray-800 dark:text-gray-100 leading-snug">{task.title}</div>
                            <div className="flex items-center gap-2 mt-1.5 text-[11px] text-gray-500 dark:text-gray-400">
                              <span className={`rounded px-1.5 py-0.5 ${task.priority === 'Critical' || task.priority === 'High' ? 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300' : 'bg-gray-100 dark:bg-gray-700'}`}>{task.priority}</span>
                              {task.dueDate && <span>due {new Date(task.dueDate).toLocaleDateString()}</span>}
                              {task.assigneeId && (
                                <span className="inline-flex items-center gap-1"><UserIcon size={11} />{users.find((u) => u.id === task.assigneeId)?.name?.split(' ')[0] || 'Assigned'}</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
