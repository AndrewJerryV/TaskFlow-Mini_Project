'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { jiraRequest } from '@/lib/jira-client';
import { DEFAULT_ISSUE_TYPES, DEFAULT_RESOLUTIONS, evaluateFormula } from '@/lib/jira-core';
import { useToast } from '@/components/ui/Toast';
import { Plus, Save, Trash2, TriangleAlert } from 'lucide-react';

interface Props { projectId: string }

interface IssueType { id: string; name: string; kind: string; color: string; isSubtask: boolean; isEpic: boolean }
interface CustomField { id?: string; name: string; fieldType: string; config: any; formula?: string }
interface SecurityLevel { id?: string; name: string; description?: string; allowedRoles: string[] }

const FIELD_TYPES = ['text', 'number', 'currency', 'percentage', 'date', 'select', 'multiselect', 'user', 'url', 'labels', 'checkbox', 'formula'];
const ROLES = ['Admin', 'Manager', 'Member'];
const LINK_TYPES = ['blocks', 'is blocked by', 'relates to', 'duplicates', 'clones', 'depends on'];

export default function WorkItemTypesSettings({ projectId }: Props) {
  const { showToast } = useToast();
  const [issueTypes, setIssueTypes] = useState<IssueType[]>(DEFAULT_ISSUE_TYPES);
  const [customFields, setCustomFields] = useState<CustomField[]>([]);
  const [securityLevels, setSecurityLevels] = useState<SecurityLevel[]>([]);
  const [newType, setNewType] = useState({ name: '', kind: 'custom', color: '#6366f1' });
  const [newField, setNewField] = useState<CustomField>({ name: '', fieldType: 'text', config: {} });
  const [newLevel, setNewLevel] = useState<SecurityLevel>({ name: '', description: '', allowedRoles: ['Admin'] });
  const [formulaPreview, setFormulaPreview] = useState<string>('');

  const load = useCallback(async () => {
    try {
      const data = await jiraRequest<any>(`/api/jira/config?projectId=${encodeURIComponent(projectId)}`);
      setIssueTypes(data.issueTypes || DEFAULT_ISSUE_TYPES);
      setCustomFields(data.customFields || []);
      setSecurityLevels(data.securityLevels || []);
    } catch { /* keep defaults */ }
  }, [projectId]);

  useEffect(() => { load(); }, [load]);

  const saveEntity = async (entity: string, body: Record<string, any>) => {
    try {
      await jiraRequest('/api/jira/config', { method: 'POST', body: { entity, ...body } });
      showToast?.({ type: 'success', message: `${entity} saved` });
      load();
    } catch (e: any) { showToast?.({ type: 'error', message: e?.message }); }
  };

  const deleteEntity = async (entity: string, id: string) => {
    try {
      await jiraRequest('/api/jira/config', { method: 'DELETE', body: { entity, id } });
      load();
    } catch (e: any) { showToast?.({ type: 'error', message: e?.message }); }
  };

  return (
    <div className="space-y-4 max-w-5xl">
      {/* Issue types */}
      <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
        <div className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-3">Issue types</div>
        <div className="space-y-1 mb-3">
          {issueTypes.map((t) => (
            <div key={t.id} className="flex items-center gap-2 text-sm">
              <span className="w-3 h-3 rounded-full" style={{ background: t.color }} />
              <span className="flex-1 text-gray-800 dark:text-gray-100">{t.name}</span>
              <span className="text-xs text-gray-500">{t.kind}</span>
              {t.isEpic && <span className="text-[10px] rounded bg-violet-100 dark:bg-violet-900/40 text-violet-700 dark:text-violet-300 px-1.5">epic</span>}
              {t.isSubtask && <span className="text-[10px] rounded bg-gray-100 dark:bg-gray-700 text-gray-500 px-1.5">subtask</span>}
              {!['Epic', 'Story', 'Task', 'Bug', 'Subtask', 'Incident', 'Service Request'].includes(t.name) && (
                <button onClick={() => deleteEntity('issueType', t.id)} className="text-gray-400 hover:text-red-500"><Trash2 size={13} /></button>
              )}
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          <input value={newType.name} onChange={(e) => setNewType({ ...newType, name: e.target.value })} placeholder="New type name" className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-2 py-1.5" />
          <input type="color" value={newType.color} onChange={(e) => setNewType({ ...newType, color: e.target.value })} className="rounded w-9 h-9 border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900" />
          <select value={newType.kind} onChange={(e) => setNewType({ ...newType, kind: e.target.value })} className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-2 py-1.5">
            {['custom', 'epic', 'story', 'task', 'bug', 'subtask', 'incident', 'service_request'].map((k) => <option key={k}>{k}</option>)}
          </select>
          <button disabled={!newType.name.trim()} onClick={() => { saveEntity('issueType', { ...newType, isSubtask: newType.kind === 'subtask', isEpic: newType.kind === 'epic' }); setNewType({ name: '', kind: 'custom', color: '#6366f1' }); }} className="inline-flex items-center gap-1 rounded bg-indigo-600 text-white text-sm px-3 py-1.5 hover:bg-indigo-700 disabled:opacity-50"><Plus size={13} /> Add</button>
        </div>
      </div>

      {/* Custom + formula fields */}
      <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
        <div className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-3">Custom fields</div>
        <div className="space-y-1 mb-3">
          {customFields.length === 0 && <div className="text-sm text-gray-500">No custom fields yet.</div>}
          {customFields.map((f) => (
            <div key={f.id} className="flex items-center gap-2 text-sm">
              <span className="flex-1 text-gray-800 dark:text-gray-100">{f.name}</span>
              <span className="text-xs rounded bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 px-1.5">{f.fieldType}</span>
              {f.formula && <span className="text-xs font-mono text-indigo-600 dark:text-indigo-300 truncate max-w-[200px]">{f.formula}</span>}
              <button onClick={() => deleteEntity('customField', f.id!)} className="text-gray-400 hover:text-red-500"><Trash2 size={13} /></button>
            </div>
          ))}
        </div>
        <div className="grid gap-2 md:grid-cols-2 border-t border-gray-200 dark:border-gray-700 pt-3">
          <div className="space-y-2">
            <input value={newField.name} onChange={(e) => setNewField({ ...newField, name: e.target.value })} placeholder="Field name (e.g. Campaign budget)" className="w-full rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-2 py-1.5" />
            <select value={newField.fieldType} onChange={(e) => setNewField({ ...newField, fieldType: e.target.value })} className="w-full rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-2 py-1.5">
              {FIELD_TYPES.map((t) => <option key={t}>{t}</option>)}
            </select>
            {newField.fieldType === 'select' && (
              <input placeholder="Options, comma separated" onChange={(e) => setNewField({ ...newField, config: { ...newField.config, options: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) } })} className="w-full rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-2 py-1.5" />
            )}
            {newField.fieldType === 'formula' && (
              <input
                value={newField.formula || ''}
                onChange={(e) => {
                  setNewField({ ...newField, formula: e.target.value });
                  try {
                    const preview = evaluateFormula(e.target.value, { budget: 5000, spent: 1234.5, daysLeft: 12 });
                    setFormulaPreview(`preview = ${preview}`);
                  } catch { setFormulaPreview('invalid formula'); }
                }}
                placeholder='{budget} - {spent}'
                className="w-full rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm font-mono px-2 py-1.5"
              />
            )}
            <button
              disabled={!newField.name.trim()}
              onClick={() => { saveEntity('customField', { name: newField.name, fieldType: newField.fieldType, config: newField.config, formula: newField.formula || null }); setNewField({ name: '', fieldType: 'text', config: {} }); }}
              className="inline-flex items-center gap-1 rounded bg-indigo-600 text-white text-sm px-3 py-1.5 hover:bg-indigo-700 disabled:opacity-50"
            ><Save size={13} /> Create field</button>
          </div>
          <div className="text-xs text-gray-500 dark:text-gray-400 space-y-1">
            <div className="flex items-start gap-1"><TriangleAlert size={12} className="mt-0.5 shrink-0" /> Formula fields compute per work item, e.g. {'{budget} - {spent}'} or daysBetween({'{dueDate}'}, now()).</div>
            {formulaPreview && <div className="font-mono text-indigo-600 dark:text-indigo-300">{formulaPreview}</div>}
            <div>Supported functions: min, max, round, abs, floor, ceil, daysBetween, if(cond, a, b), now.</div>
          </div>
        </div>
      </div>

      {/* Resolutions & link types */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
          <div className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-2">Resolutions</div>
          <ul className="text-sm text-gray-700 dark:text-gray-300 list-disc pl-5">
            {DEFAULT_RESOLUTIONS.map((r) => <li key={r}>{r}</li>)}
          </ul>
        </div>
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
          <div className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-2">Link types</div>
          <ul className="text-sm text-gray-700 dark:text-gray-300 list-disc pl-5">
            {LINK_TYPES.map((r) => <li key={r}>{r}</li>)}
          </ul>
        </div>
      </div>

      {/* Security levels */}
      <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
        <div className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-3">Issue security levels</div>
        <div className="space-y-1 mb-3">
          {securityLevels.length === 0 && <div className="text-sm text-gray-500">No security levels yet.</div>}
          {securityLevels.map((l) => (
            <div key={l.id} className="flex items-center gap-2 text-sm">
              <span className="flex-1 text-gray-800 dark:text-gray-100">{l.name}</span>
              <span className="text-xs text-gray-500">roles: {(l.allowedRoles || []).join(', ') || '—'}</span>
              <button onClick={() => deleteEntity('securityLevel', l.id!)} className="text-gray-400 hover:text-red-500"><Trash2 size={13} /></button>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          <input value={newLevel.name} onChange={(e) => setNewLevel({ ...newLevel, name: e.target.value })} placeholder="Level name (e.g. Restricted)" className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-2 py-1.5" />
          <div className="flex gap-2">
            {ROLES.map((r) => (
              <label key={r} className="flex items-center gap-1 text-xs text-gray-600 dark:text-gray-300">
                <input
                  type="checkbox"
                  checked={newLevel.allowedRoles.includes(r)}
                  onChange={(e) => setNewLevel({
                    ...newLevel,
                    allowedRoles: e.target.checked ? [...newLevel.allowedRoles, r] : newLevel.allowedRoles.filter((x) => x !== r),
                  })}
                /> {r}
              </label>
            ))}
          </div>
          <button disabled={!newLevel.name.trim()} onClick={() => { saveEntity('securityLevel', { ...newLevel }); setNewLevel({ name: '', description: '', allowedRoles: ['Admin'] }); }} className="inline-flex items-center gap-1 rounded bg-indigo-600 text-white text-sm px-3 py-1.5 hover:bg-indigo-700 disabled:opacity-50"><Plus size={13} /> Add</button>
        </div>
      </div>
    </div>
  );
}
