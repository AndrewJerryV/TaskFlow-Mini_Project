'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Task, User } from '@/types';
import { jiraRequest } from '@/lib/jira-client';
import { JQL_FIELDS, JQL_FUNCTIONS, JQL_OPERATORS, naturalLanguageToJql } from '@/lib/jira-core';
import { useToast } from '@/components/ui/Toast';
import { Bookmark, Download, Search, Sparkles, TriangleAlert } from 'lucide-react';

interface Props { projectId: string; tasks?: Task[]; users?: User[]; onRefresh?: () => void }

interface SavedFilter { id: string; name: string; jql: string; isShared: boolean }

const KIND_CLASS: Record<string, string> = {
  field: 'text-indigo-600 dark:text-indigo-300',
  operator: 'text-rose-600 dark:text-rose-300',
  value: 'text-emerald-600 dark:text-emerald-300',
  keyword: 'text-amber-600 dark:text-amber-300',
  function: 'text-sky-600 dark:text-sky-300',
};

export default function JqlSearchView({ projectId, tasks = [], users = [], onRefresh }: Props) {
  const { showToast } = useToast();
  const [mode, setMode] = useState<'basic' | 'jql'>('jql');
  const [jql, setJql] = useState('ORDER BY updated DESC');
  const [nl, setNl] = useState('');
  const [results, setResults] = useState<Task[]>([]);
  const [tokens, setTokens] = useState<Array<{ text: string; kind: string }>>([]);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<SavedFilter[]>([]);
  const [filterName, setFilterName] = useState('');
  const [basic, setBasic] = useState({ status: '', priority: '', assignee: '', text: '' });
  const [showSuggestions, setShowSuggestions] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const loadFilters = async () => {
    try {
      const data = await jiraRequest<any>('/api/jira/search?action=filters');
      setFilters(data.filters || []);
    } catch { /* ignore */ }
  };

  const run = async (query = jql) => {
    try {
      const data = await jiraRequest<any>('/api/jira/search', { method: 'POST', body: { action: 'execute', jql: query } });
      setResults(data.tasks || []);
      setTokens(data.tokens || []);
      setError(data.error || null);
    } catch (e: any) {
      // fall back to local evaluation when the API is unavailable
      const { evaluateJQL } = await import('@/lib/jira-core');
      const local = evaluateJQL(query, tasks, users, users[0]?.id || '');
      setResults(local.tasks);
      setTokens(local.tokens);
      setError(local.error);
    }
  };

  useEffect(() => { loadFilters(); run(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [projectId]);

  const buildFromBasic = () => {
    const parts: string[] = [];
    if (basic.status) parts.push(`status = "${basic.status}"`);
    if (basic.priority) parts.push(`priority = ${basic.priority}`);
    if (basic.assignee) parts.push(basic.assignee === 'unassigned' ? 'assignee IS EMPTY' : `assignee = "${basic.assignee}"`);
    if (basic.text) parts.push(`text ~ "${basic.text}"`);
    const query = parts.join(' AND ') || 'ORDER BY updated DESC';
    setJql(query);
    run(query);
  };

  const suggestions = useMemo(() => {
    const word = jql.split(/\s+/).pop()?.toLowerCase() || '';
    if (!word) return [];
    const pool = [...JQL_FIELDS, ...JQL_OPERATORS, ...JQL_FUNCTIONS.map((f) => f.replace('()', ''))];
    return pool.filter((p) => p.toLowerCase().startsWith(word)).slice(0, 8);
  }, [jql]);

  const applySuggestion = (s: string) => {
    const parts = jql.split(/\s+/);
    parts[parts.length - 1] = s;
    setJql(parts.join(' ') + ' ');
    inputRef.current?.focus();
  };

  const exportCsv = () => {
    const header = 'Key,Type,Summary,Status,Priority,Assignee,Updated\n';
    const rows = results.map((t) => [t.id, t.issueType || 'Task', `"${t.title.replace(/"/g, '""')}"`, t.status, t.priority, users.find((u) => u.id === t.assigneeId)?.name || '', t.updatedAt].join(','));
    const blob = new Blob([header + rows.join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jql-results-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const highlight = useMemo(() => {
    if (mode !== 'jql') return null;
    return (
      <div className="absolute inset-0 p-3 pointer-events-none whitespace-pre-wrap break-words text-sm font-mono leading-6">
        {tokens.length ? tokens.map((t, i) => (
          <span key={i} className={KIND_CLASS[t.kind] || ''}>{t.text} </span>
        )) : <span className="text-gray-500">{jql}</span>}
      </div>
    );
  }, [tokens, jql, mode]);

  return (
    <div className="space-y-4 max-w-6xl">
      <div className="flex gap-1 border-b border-gray-200 dark:border-gray-700">
        {(['basic', 'jql'] as const).map((m) => (
          <button key={m} onClick={() => setMode(m)} className={`px-3 py-2 text-sm border-b-2 capitalize ${mode === m ? 'border-indigo-600 text-indigo-600 dark:text-indigo-300' : 'border-transparent text-gray-500 dark:text-gray-400'}`}>{m === 'jql' ? 'JQL (advanced)' : 'Basic'}</button>
        ))}
      </div>

      {mode === 'basic' ? (
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4 flex flex-wrap items-end gap-2">
          <div>
            <label className="block text-xs text-gray-600 dark:text-gray-300 mb-1">Status</label>
            <select value={basic.status} onChange={(e) => setBasic({ ...basic, status: e.target.value })} className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-2 py-1.5">
              <option value="">Any</option>
              {['To Do', 'In Progress', 'Review', 'Done'].map((s) => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs text-gray-600 dark:text-gray-300 mb-1">Priority</label>
            <select value={basic.priority} onChange={(e) => setBasic({ ...basic, priority: e.target.value })} className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-2 py-1.5">
              <option value="">Any</option>
              {['Low', 'Medium', 'High', 'Critical'].map((p) => <option key={p}>{p}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs text-gray-600 dark:text-gray-300 mb-1">Assignee</label>
            <select value={basic.assignee} onChange={(e) => setBasic({ ...basic, assignee: e.target.value })} className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-2 py-1.5">
              <option value="">Anyone</option>
              <option value="unassigned">Unassigned</option>
              {users.map((u) => <option key={u.id} value={u.name}>{u.name}</option>)}
            </select>
          </div>
          <div className="flex-1 min-w-[180px]">
            <label className="block text-xs text-gray-600 dark:text-gray-300 mb-1">Contains text</label>
            <input value={basic.text} onChange={(e) => setBasic({ ...basic, text: e.target.value })} className="w-full rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-2 py-1.5" />
          </div>
          <button onClick={buildFromBasic} className="inline-flex items-center gap-1 rounded bg-blue-600 text-white text-sm px-3 py-2 hover:bg-blue-700"><Search size={14} /> Search</button>
        </div>
      ) : (
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4 space-y-3">
          <div className="relative">
            <textarea
              ref={inputRef}
              value={jql}
              onChange={(e) => setJql(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); run(); } }}
              onFocus={() => setShowSuggestions(true)}
              onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
              rows={3}
              className="w-full rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-sm font-mono p-3 text-transparent caret-gray-800 dark:caret-gray-100 leading-6"
              placeholder='status = "In Progress" AND priority = High ORDER BY updated DESC'
            />
            {highlight}
            {showSuggestions && suggestions.length > 0 && (
              <div className="absolute z-10 left-3 top-full mt-1 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded shadow-lg">
                {suggestions.map((s) => (
                  <button key={s} onMouseDown={(e) => { e.preventDefault(); applySuggestion(s); }} className="block w-full text-left text-sm px-3 py-1.5 text-gray-700 dark:text-gray-200 hover:bg-indigo-50 dark:hover:bg-indigo-900/40">{s}</button>
                ))}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => run()} className="inline-flex items-center gap-1 rounded bg-blue-600 text-white text-sm px-3 py-2 hover:bg-blue-700"><Search size={14} /> Run (Ctrl+↵)</button>
            <div className="flex items-center gap-1">
              <input value={nl} onChange={(e) => setNl(e.target.value)} placeholder="Ask in plain language…" className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-2 py-1.5 w-64" />
              <button
                onClick={async () => {
                  if (!nl.trim()) return;
                  try {
                    const data = await jiraRequest<any>('/api/jira/search', { method: 'POST', body: { action: 'translate', query: nl } });
                    setJql(data.jql);
                    run(data.jql);
                  } catch {
                    const q = naturalLanguageToJql(nl);
                    setJql(q);
                    run(q);
                  }
                }}
                className="inline-flex items-center gap-1 rounded border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 text-sm px-2 py-1.5"
              ><Sparkles size={13} /> Translate</button>
            </div>
            <button onClick={exportCsv} className="inline-flex items-center gap-1 rounded border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 text-sm px-2 py-1.5"><Download size={13} /> Export CSV</button>
            <div className="flex items-center gap-1 ml-auto">
              <input value={filterName} onChange={(e) => setFilterName(e.target.value)} placeholder="Filter name" className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-2 py-1.5" />
              <button
                onClick={async () => {
                  try {
                    await jiraRequest('/api/jira/search', { method: 'POST', body: { action: 'filters', name: filterName || 'Untitled filter', jql, isShared: false } });
                    showToast?.({ type: 'success', message: 'Filter saved' });
                    setFilterName('');
                    loadFilters();
                  } catch (e: any) { showToast?.({ type: 'error', message: e?.message }); }
                }}
                className="inline-flex items-center gap-1 rounded border border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300 text-sm px-2 py-1.5"
              ><Bookmark size={13} /> Save filter</button>
            </div>
          </div>
          {error && (
            <div className="flex items-start gap-2 rounded border border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 text-sm px-3 py-2">
              <TriangleAlert size={15} className="mt-0.5" />
              <div>
                <div>{error}</div>
                <button onClick={() => setJql('ORDER BY updated DESC')} className="underline text-xs mt-1">Suggested fix: reset to a valid query</button>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-3">
          <div className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-2">Saved filters</div>
          {filters.length === 0 && <div className="text-xs text-gray-500">No saved filters yet.</div>}
          {filters.map((f) => (
            <div key={f.id} className="group flex items-center gap-1 text-sm py-1 border-b border-gray-100 dark:border-gray-700 last:border-0">
              <button onClick={() => { setJql(f.jql); setMode('jql'); run(f.jql); }} className="flex-1 text-left truncate text-gray-700 dark:text-gray-200 hover:text-indigo-600">{f.name}{f.isShared ? ' ·' : ''}</button>
              <button onClick={async () => { await jiraRequest('/api/jira/search', { method: 'DELETE', body: { id: f.id } }).catch(() => null); loadFilters(); }} className="opacity-0 group-hover:opacity-100 text-gray-400 hover:text-red-500 text-xs">✕</button>
            </div>
          ))}
        </div>
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg">
          <div className="px-4 py-2 border-b border-gray-200 dark:border-gray-700 text-sm font-semibold text-gray-700 dark:text-gray-200">Results ({results.length})</div>
          <div className="max-h-[480px] overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-gray-50 dark:bg-gray-900 text-left text-xs text-gray-500 dark:text-gray-400">
                <tr><th className="p-2">Key</th><th className="p-2">Type</th><th className="p-2">Summary</th><th className="p-2">Status</th><th className="p-2">Priority</th><th className="p-2">Assignee</th><th className="p-2">Updated</th></tr>
              </thead>
              <tbody>
                {results.map((t) => (
                  <tr key={t.id} className="border-t border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/40">
                    <td className="p-2 font-mono text-xs text-gray-500">{t.id.slice(0, 8)}</td>
                    <td className="p-2">{t.issueType || 'Task'}</td>
                    <td className="p-2 text-gray-800 dark:text-gray-100">{t.title}</td>
                    <td className="p-2">{t.status}</td>
                    <td className="p-2">{t.priority}</td>
                    <td className="p-2">{users.find((u) => u.id === t.assigneeId)?.name || '—'}</td>
                    <td className="p-2 text-xs text-gray-500">{t.updatedAt ? new Date(t.updatedAt).toLocaleDateString() : '—'}</td>
                  </tr>
                ))}
                {results.length === 0 && <tr><td colSpan={7} className="p-4 text-center text-sm text-gray-500">No matching work items.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
