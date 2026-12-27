import { apiFetch } from '@/lib/api/fetchWithSupabase';

/** Typed request helper for all /api/jira routes (adds tenant headers & JWT). */
export async function jiraRequest<T = any>(
  path: string,
  options: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown } = {}
): Promise<T> {
  const res = await apiFetch(path.startsWith('/api/') ? path : `/api/jira/${path}`, {
    method: options.method || 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    throw new Error((data && typeof data === 'object' && data.error) || `Request failed (${res.status})`);
  }
  return data as T;
}

/** Convert snake_case DB row keys to camelCase recursively (one level). */
export function rowToCamel<T = any>(row: Record<string, any> | null | undefined): T {
  if (!row) return {} as T;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(row)) {
    const camel = k.replace(/_([a-z0-9])/g, (_, c) => String(c).toUpperCase());
    out[camel] = parseJsonIfNeeded(v);
  }
  return out as T;
}

export function rowsToCamel<T = any>(rows: any[] | null | undefined): T[] {
  return (rows || []).map((r) => rowToCamel<T>(r));
}

function parseJsonIfNeeded(v: any): any {
  if (typeof v === 'string' && (v.startsWith('{') || v.startsWith('['))) {
    try { return JSON.parse(v); } catch { return v; }
  }
  return v;
}

export function toSnake(obj: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    const snake = k.replace(/[A-Z]/g, (m) => '_' + m.toLowerCase());
    out[snake] = typeof v === 'object' && v !== null && !Array.isArray(v) ? JSON.stringify(v) : v;
  }
  return out;
}

export function formatDateShort(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toISOString().slice(0, 10);
}
