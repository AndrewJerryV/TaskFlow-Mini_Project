'use client';

import React from 'react';
import { AlertTriangle, BookOpen, Bug, CheckSquare, GitBranch, Layers, LifeBuoy, Zap } from 'lucide-react';

/** Shared visual primitives so every Jira view matches one design language. */

export const btnPrimary =
  'inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500/40 disabled:opacity-50 disabled:cursor-not-allowed';
export const btnGhost =
  'inline-flex items-center gap-1.5 rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-1.5 text-sm font-medium text-gray-700 dark:text-gray-200 transition-colors hover:bg-gray-50 dark:hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30 disabled:opacity-50';
export const btnDanger =
  'inline-flex items-center gap-1.5 rounded-md border border-red-300 dark:border-red-700 bg-white dark:bg-gray-800 px-3 py-1.5 text-sm font-medium text-red-600 dark:text-red-300 transition-colors hover:bg-red-50 dark:hover:bg-red-900/20';
export const inputCls =
  'w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-2.5 py-1.5 text-sm text-gray-800 dark:text-gray-100 placeholder-gray-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500/40';

export const TYPE_STYLE: Record<string, { icon: React.ReactNode; color: string; bg: string }> = {
  Epic: { icon: <Zap size={12} />, color: 'text-violet-600 dark:text-violet-400', bg: 'bg-violet-100 dark:bg-violet-900/40' },
  Story: { icon: <BookOpen size={12} />, color: 'text-green-600 dark:text-green-400', bg: 'bg-green-100 dark:bg-green-900/40' },
  Task: { icon: <CheckSquare size={12} />, color: 'text-blue-600 dark:text-blue-400', bg: 'bg-blue-100 dark:bg-blue-900/40' },
  Bug: { icon: <Bug size={12} />, color: 'text-red-600 dark:text-red-400', bg: 'bg-red-100 dark:bg-red-900/40' },
  Subtask: { icon: <GitBranch size={12} />, color: 'text-slate-500 dark:text-slate-400', bg: 'bg-slate-100 dark:bg-slate-700/60' },
  Incident: { icon: <AlertTriangle size={12} />, color: 'text-orange-600 dark:text-orange-400', bg: 'bg-orange-100 dark:bg-orange-900/40' },
  'Service Request': { icon: <LifeBuoy size={12} />, color: 'text-cyan-600 dark:text-cyan-400', bg: 'bg-cyan-100 dark:bg-cyan-900/40' },
};

export function TypeIcon({ type }: { type?: string }) {
  const style = TYPE_STYLE[type || 'Task'] || TYPE_STYLE.Task;
  return (
    <span className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded ${style.bg} ${style.color}`} title={type || 'Task'}>
      {style.icon}
    </span>
  );
}

export function Avatar({ name, size = 22 }: { name?: string | null; size?: number }) {
  if (!name) return null;
  const initials = name.split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() || '').join('');
  const hue = [...name].reduce((s, c) => s + c.charCodeAt(0), 0) % 360;
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white"
      style={{ width: size, height: size, fontSize: size * 0.42, background: `hsl(${hue} 62% 46%)` }}
      title={name}
    >
      {initials || '?'}
    </span>
  );
}

export function KeyBadge({ id, prefix = 'TF' }: { id: string; prefix?: string }) {
  const n = String(id).replace(/-/g, '').slice(0, 4).toUpperCase();
  return (
    <span className="font-mono text-[10px] font-medium tracking-tight text-gray-500 dark:text-gray-400">
      {prefix}-{parseInt(n, 36).toString().slice(0, 4)}
    </span>
  );
}

export function CountBadge({ value, tone = 'gray' }: { value: number; tone?: 'gray' | 'red' | 'green' | 'blue' }) {
  const tones: Record<string, string> = {
    gray: 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300',
    red: 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300',
    green: 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300',
    blue: 'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300',
  };
  return <span className={`inline-flex min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] font-semibold ${tones[tone]}`}>{value}</span>;
}

export function Panel({
  title, subtitle, actions, children, className = '',
}: { title?: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-sm ${className}`}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 dark:border-gray-700 px-4 py-2.5">
          <div>
            <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">{title}</h3>
            {subtitle && <p className="text-xs text-gray-500 dark:text-gray-400">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function EmptyState({
  icon, title, hint, action,
}: { icon?: React.ReactNode; title: string; hint?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-gray-300 dark:border-gray-600 px-6 py-10 text-center">
      <span className="text-gray-300 dark:text-gray-600">{icon || <Layers size={28} />}</span>
      <div className="text-sm font-medium text-gray-700 dark:text-gray-200">{title}</div>
      {hint && <div className="max-w-sm text-xs text-gray-500 dark:text-gray-400">{hint}</div>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}

export function DueChip({ dueDate, done }: { dueDate?: string | null; done?: boolean }) {
  if (!dueDate) return null;
  const d = new Date(dueDate);
  if (Number.isNaN(d.getTime())) return null;
  const overdue = !done && d < new Date();
  const soon = !overdue && !done && d.getTime() - Date.now() < 3 * 86400000;
  return (
    <span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium ${overdue ? 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300' : soon ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300' : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300'}`}>
      {overdue ? 'Overdue' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
    </span>
  );
}

export function PriorityChip({ priority }: { priority: string }) {
  const map: Record<string, string> = {
    Critical: 'bg-red-600 text-white',
    High: 'bg-orange-500 text-white',
    Medium: 'bg-gray-200 dark:bg-gray-600 text-gray-700 dark:text-gray-200',
    Low: 'bg-gray-100 dark:bg-gray-700 text-gray-500 dark:text-gray-400',
  };
  return <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${map[priority] || map.Medium}`}>{priority}</span>;
}
