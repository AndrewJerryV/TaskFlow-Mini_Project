'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { Task, User, Status } from '@/types';
import type { BoardConfig, BoardColumn, BoardSwimlane } from '@/types/jira';
import { jiraRequest, rowsToCamel } from '@/lib/jira-client';
import { DEFAULT_COLUMNS } from '@/lib/jira-core';
import { useToast } from '@/components/ui/Toast';
import { Columns3, Plus, Settings2, Trash2, AlertTriangle } from 'lucide-react';
import { TypeIcon, KeyBadge, CountBadge, DueChip, PriorityChip, Avatar } from './ui';

interface Props { projectId: string; tasks?: Task[]; users?: User[]; onRefresh?: () => void }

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
        <button onClick={() => setConfigOpen((v) => !v)} className="inline-flex items-center gap-1 text-sm px-3 py-2 rounded-md border border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/30">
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
            <div className="grid gap-3 overflow-x-auto pb-2" style={{ gridTemplateColumns: `repeat(${Math.max(columns.length, 1)}, minmax(240px, 1fr))` }}>
              {columns.map((col) => {
                const colTasks = group.tasks.filter((t) => statusOfColumn(col).includes(t.status));
                const overLimit = !!col.wipLimit && colTasks.length > col.wipLimit;
                return (
                  <div
                    key={col.id}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => { if (dragId) moveTask(dragId, col.statuses); setDragId(null); }}
                    className={`flex min-h-[240px] flex-col rounded-lg border transition-colors ${overLimit ? 'border-red-300 dark:border-red-700 bg-red-50/60 dark:bg-red-900/10' : 'border-gray-200 dark:border-gray-700 bg-gray-100/70 dark:bg-gray-900/50'}`}
                  >
                    <div className="flex items-center justify-between gap-2 px-3 pb-2 pt-2.5">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-gray-600 dark:text-gray-300">{col.name}</span>
                      <span className="flex items-center gap-1.5">
                        {overLimit && <AlertTriangle size={12} className="text-red-500" />}
                        <CountBadge value={colTasks.length} tone={overLimit ? 'red' : 'gray'} />
                      </span>
                    </div>
                    <div className="flex-1 space-y-2 px-2 pb-2">
                      {colTasks.map((task) => {
                        const assignee = users.find((u) => u.id === task.assigneeId);
                        return (
                          <article
                            key={task.id}
                            draggable
                            onDragStart={() => setDragId(task.id)}
                            onDragEnd={() => setDragId(null)}
                            className="group cursor-grab rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-3 shadow-sm transition-all hover:shadow-md hover:border-blue-300 dark:hover:border-blue-700 active:cursor-grabbing"
                          >
                            <div className="mb-1.5 flex items-center gap-2">
                              <TypeIcon type={task.issueType} />
                              <KeyBadge id={task.id} />
                              <span className="ml-auto"><PriorityChip priority={task.priority} /></span>
                            </div>
                            <div className="text-sm font-medium leading-snug text-gray-800 dark:text-gray-100">{task.title}</div>
                            <div className="mt-2.5 flex items-center gap-2">
                              {task.storyPoints != null && (
                                <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-gray-200 dark:bg-gray-700 px-1.5 text-[10px] font-semibold text-gray-600 dark:text-gray-300" title="Story points">{task.storyPoints}</span>
                              )}
                              <DueChip dueDate={task.dueDate} done={task.status === 'Done'} />
                              <span className="ml-auto">{assignee ? <Avatar name={assignee.name} /> : null}</span>
                            </div>
                          </article>
                        );
                      })}
                      {colTasks.length === 0 && (
                        <div className="rounded-md border border-dashed border-gray-300 dark:border-gray-600 px-2 py-8 text-center text-xs text-gray-400 dark:text-gray-500">
                          No issues
                        </div>
                      )}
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
