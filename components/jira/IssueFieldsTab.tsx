'use client';

import React, { useEffect, useState } from 'react';
import type { Task, User } from '@/types';
import IssueFieldsPanel from './IssueFieldsPanel';
import { jiraRequest, rowsToCamel } from '@/lib/jira-client';
import { useToast } from '@/components/ui/Toast';

interface Props {
  projectId: string;
  tasks?: Task[];
  users?: User[];
  onRefresh?: () => void;
}

export default function IssueFieldsTab({ projectId, tasks = [], users = [], onRefresh }: Props) {
  const [items, setItems] = useState<Task[]>(tasks);
  const [selectedId, setSelectedId] = useState<string>('');
  const { showToast } = useToast();

  const load = async () => {
    try {
      const data = await jiraRequest<any>(`/api/jira/work-items?projectId=${encodeURIComponent(projectId)}`);
      const list = Array.isArray(data) ? data : Array.isArray(data?.tasks) ? rowsToCamel<Task>(data.tasks) : [];
      setItems(list.length ? list : tasks);
      if (!selectedId && list.length) setSelectedId(list[0].id);
    } catch (e: any) {
      showToast?.({ type: 'error', message: e?.message || 'Failed to load work items' });
      if (tasks.length && !selectedId) setSelectedId(tasks[0].id);
    }
  };

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [projectId]);

  const selected = items.find((t) => t.id === selectedId) || items[0];

  return (
    <div className="space-y-4 max-w-5xl">
      <div className="flex flex-wrap items-center gap-3 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
        <label className="text-sm font-medium text-gray-700 dark:text-gray-200">Work item</label>
        <select
          className="flex-1 min-w-[240px] rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-sm text-gray-800 dark:text-gray-100 px-3 py-2"
          value={selected?.id || ''}
          onChange={(e) => setSelectedId(e.target.value)}
        >
          {items.map((t) => (
            <option key={t.id} value={t.id}>{t.issueType || 'Task'}: {t.title}</option>
          ))}
        </select>
        <button
          onClick={() => { load(); onRefresh?.(); }}
          className="px-3 py-2 text-sm rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700"
        >
          Refresh
        </button>
      </div>
      {selected ? (
        <IssueFieldsPanel
          task={selected}
          users={users}
          projectId={projectId}
          onSaved={() => { load(); onRefresh?.(); }}
        />
      ) : (
        <div className="text-sm text-gray-500 dark:text-gray-400 p-6 text-center bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700">
          No work items in this project yet.
        </div>
      )}
    </div>
  );
}
