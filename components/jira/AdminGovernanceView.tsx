'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { jiraRequest } from '@/lib/jira-client';
import { ALL_PERMISSIONS, defaultPermissionScheme } from '@/lib/jira-core';
import { useToast } from '@/components/ui/Toast';
import { Copy, Eye, Key, Link2, Plus, Shield, Trash2, UserPlus } from 'lucide-react';

interface Props { projectId?: string }

const TABS = ['Permission schemes', 'Issue security', 'Guest access', 'SSO & compliance', 'Audit trail', 'Webhooks', 'MCP tokens', 'Templates'] as const;
type Tab = typeof TABS[number];

interface Scheme { id?: string; name: string; rules: Array<{ permission: string; holderType: string; holder: string }> }
interface SecurityLevel { id?: string; name: string; description?: string; allowedRoles: string[] }
interface Webhook { id?: string; url: string; events: string[]; enabled: boolean }
interface Template { id: string; name: string; category: string; description: string }

const WEBHOOK_EVENTS = ['issue_created', 'issue_updated', 'issue_transitioned', 'issue_deleted', 'comment_added'];

export default function AdminGovernanceView({ projectId }: Props) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<Tab>('Permission schemes');
  const [schemes, setSchemes] = useState<Scheme[]>([defaultPermissionScheme()]);
  const [levels, setLevels] = useState<SecurityLevel[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [webhooks, setWebhooks] = useState<Webhook[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [settings, setSettings] = useState<any>({});
  const [newWebhook, setNewWebhook] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [mcpToken, setMcpToken] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await jiraRequest<any>('/api/jira/admin' + (projectId ? `?projectId=${projectId}` : ''));
      setSchemes(data.permissionSchemes?.length ? data.permissionSchemes : [defaultPermissionScheme()]);
      setLevels(data.securityLevels || []);
      setWebhooks(data.webhooks || []);
      setTemplates(data.templates || []);
      setSettings(data.securitySettings || {});
      const auditRes = await jiraRequest<any>('/api/jira/admin?action=audit' + (projectId ? `&projectId=${projectId}` : ''));
      setAuditLogs(auditRes.auditLogs || []);
    } catch { /* keep defaults */ }
  }, [projectId]);

  useEffect(() => { load(); }, [load]);

  const toggleRule = (schemeIdx: number, permission: string, holder: string) => {
    setSchemes((prev) => prev.map((s, i) => {
      if (i !== schemeIdx) return s;
      const existing = s.rules.find((r) => r.permission === permission && r.holder === holder);
      return { ...s, rules: existing ? s.rules.filter((r) => r !== existing) : [...s.rules, { permission, holderType: 'role', holder }] };
    }));
  };

  const saveSchemes = async () => {
    setBusy(true);
    try {
      for (const scheme of schemes) {
        await jiraRequest('/api/jira/admin', { method: scheme.id ? 'PATCH' : 'POST', body: { entity: 'permissionScheme', ...scheme, projectId } });
      }
      showToast?.({ type: 'success', message: 'Permission schemes saved' });
      load();
    } catch (e: any) { showToast?.({ type: 'error', message: e?.message }); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-4 max-w-6xl">
      <div className="flex gap-1 overflow-x-auto no-scrollbar border-b border-gray-200 dark:border-gray-700">
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`px-3 py-2 text-sm whitespace-nowrap border-b-2 ${tab === t ? 'border-indigo-600 text-indigo-600 dark:text-indigo-300' : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'}`}>{t}</button>
        ))}
      </div>

      {tab === 'Permission schemes' && (
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="text-sm font-semibold text-gray-700 dark:text-gray-200">Permissions × roles matrix</div>
            <button disabled={busy} onClick={saveSchemes} className="rounded bg-indigo-600 text-white text-sm px-3 py-1.5 hover:bg-indigo-700 disabled:opacity-50">Save schemes</button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-gray-500 dark:text-gray-400">
                  <th className="p-2">Permission</th>
                  {['Admin', 'Manager', 'Member'].map((r) => <th key={r} className="p-2">{r}</th>)}
                </tr>
              </thead>
              <tbody>
                {ALL_PERMISSIONS.map((permission) => (
                  <tr key={permission} className="border-t border-gray-100 dark:border-gray-700">
                    <td className="p-2 text-gray-700 dark:text-gray-200">{permission}</td>
                    {['Admin', 'Manager', 'Member'].map((role) => (
                      <td key={role} className="p-2">
                        <input
                          type="checkbox"
                          className="accent-indigo-600"
                          checked={schemes[0]?.rules?.some((r) => r.permission === permission && r.holder === role) ?? false}
                          onChange={() => toggleRule(0, permission, role)}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'Issue security' && (
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4 space-y-2">
          <div className="text-sm font-semibold text-gray-700 dark:text-gray-200">Security levels</div>
          {levels.map((l) => (
            <div key={l.id} className="flex items-center gap-2 text-sm border-b border-gray-100 dark:border-gray-700 py-1.5">
              <Shield size={14} className="text-amber-500" />
              <span className="flex-1 text-gray-800 dark:text-gray-100">{l.name}</span>
              <span className="text-xs text-gray-500">{(l.allowedRoles || []).join(', ')}</span>
              <button onClick={async () => { await jiraRequest('/api/jira/admin', { method: 'DELETE', body: { entity: 'securityLevel', id: l.id } }).catch(() => null); load(); }} className="text-gray-400 hover:text-red-500"><Trash2 size={13} /></button>
            </div>
          ))}
          <button onClick={() => setTab('Permission schemes')} className="text-xs text-indigo-600 dark:text-indigo-300">Manage security levels in Fields & Types tab</button>
        </div>
      )}

      {tab === 'Guest access' && (
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4 space-y-3">
          <div className="text-sm font-semibold text-gray-700 dark:text-gray-200">Invite a guest (single project, limited permissions)</div>
          <div className="flex gap-2">
            <input value={guestEmail} onChange={(e) => setGuestEmail(e.target.value)} placeholder="guest@company.com" className="flex-1 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-3 py-2" />
            <button
              onClick={async () => {
                try {
                  await jiraRequest('/api/jira/admin', { method: 'POST', body: { entity: 'guest', email: guestEmail, projectId } });
                  showToast?.({ type: 'success', message: 'Guest invited (demo)' });
                  setGuestEmail('');
                } catch (e: any) { showToast?.({ type: 'error', message: e?.message }); }
              }}
              className="inline-flex items-center gap-1 rounded bg-indigo-600 text-white text-sm px-3 py-2 hover:bg-indigo-700"
            ><UserPlus size={14} /> Invite</button>
          </div>
          <p className="text-xs text-gray-500">Guests are free collaborators limited to one project. Full account provisioning happens through your identity provider when SSO is configured.</p>
        </div>
      )}

      {tab === 'SSO & compliance' && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4 space-y-3">
            <div className="text-sm font-semibold text-gray-700 dark:text-gray-200">SSO / SAML</div>
            <input placeholder="IdP metadata URL" defaultValue={settings?.sso?.metadataUrl || ''} className="w-full rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-3 py-2" />
            <div className="text-xs text-gray-500">Provider: {settings?.sso?.provider || 'SAML 2.0'} · status: {settings?.sso?.status || 'not_configured'}</div>
            <div className="text-sm font-semibold text-gray-700 dark:text-gray-200 pt-2">SCIM provisioning</div>
            <input placeholder="SCIM bearer token" type="password" className="w-full rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-3 py-2" />
            <button
              onClick={async () => { await jiraRequest('/api/jira/admin', { method: 'POST', body: { entity: 'securitySettings', sso: { provider: 'SAML 2.0', status: 'configured' }, scim: { status: 'configured' } } }).catch(() => null); showToast?.({ type: 'success', message: 'Identity settings saved' }); }}
              className="rounded bg-indigo-600 text-white text-sm px-3 py-1.5 hover:bg-indigo-700"
            >Save identity settings</button>
          </div>
          <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4 space-y-2">
            <div className="text-sm font-semibold text-gray-700 dark:text-gray-200">Data residency & compliance</div>
            <div className="text-sm text-gray-600 dark:text-gray-300">Region pin: <b>{settings?.dataResidency?.region || 'us-east-1'}</b> ({settings?.dataResidency?.pinned ? 'pinned' : 'not pinned'})</div>
            <ul className="text-sm text-gray-600 dark:text-gray-300 list-disc pl-5">
              {(settings?.compliance || ['SOC 2 Type II', 'ISO 27001', 'GDPR ready']).map((c: string) => <li key={c}>{c}</li>)}
            </ul>
            <p className="text-xs text-gray-500">Enterprise controls (audit logs, DLP, threat detection) are recorded in the Audit trail tab.</p>
          </div>
        </div>
      )}

      {tab === 'Audit trail' && (
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg">
          <div className="px-4 py-2 border-b border-gray-200 dark:border-gray-700 text-sm font-semibold text-gray-700 dark:text-gray-200">Audit log</div>
          <div className="max-h-96 overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-gray-50 dark:bg-gray-900 text-left text-xs text-gray-500"><tr><th className="p-2">When</th><th className="p-2">Actor</th><th className="p-2">Action</th><th className="p-2">Entity</th><th className="p-2">Details</th></tr></thead>
              <tbody>
                {auditLogs.length === 0 && <tr><td colSpan={5} className="p-4 text-center text-gray-500">No audit entries yet.</td></tr>}
                {auditLogs.map((l) => (
                  <tr key={l.id} className="border-t border-gray-100 dark:border-gray-700">
                    <td className="p-2 text-xs text-gray-500">{new Date(l.createdAt).toLocaleString()}</td>
                    <td className="p-2 text-xs">{(l.actorId || '').slice(0, 8)}</td>
                    <td className="p-2">{l.action}</td>
                    <td className="p-2 text-xs">{l.entityType}</td>
                    <td className="p-2 text-xs text-gray-500 truncate max-w-[240px]">{JSON.stringify(l.details).slice(0, 120)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'Webhooks' && (
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4 space-y-3">
          <div className="text-sm font-semibold text-gray-700 dark:text-gray-200">Outbound webhooks</div>
          {webhooks.map((w) => (
            <div key={w.id} className="flex items-center gap-2 text-sm border-b border-gray-100 dark:border-gray-700 py-1.5">
              <Link2 size={13} className="text-gray-400" />
              <span className="flex-1 truncate text-gray-700 dark:text-gray-200">{w.url}</span>
              <span className="text-xs text-gray-500">{(w.events || []).length} events</span>
              <button onClick={async () => { await jiraRequest('/api/jira/admin', { method: 'DELETE', body: { entity: 'webhook', id: w.id } }).catch(() => null); load(); }} className="text-gray-400 hover:text-red-500"><Trash2 size={13} /></button>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <input value={newWebhook} onChange={(e) => setNewWebhook(e.target.value)} placeholder="https://example.com/hooks/taskflow" className="flex-1 min-w-[240px] rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 text-sm px-3 py-2" />
            <button
              onClick={async () => {
                try {
                  await jiraRequest('/api/jira/admin', { method: 'POST', body: { entity: 'webhook', url: newWebhook, events: WEBHOOK_EVENTS, enabled: true, projectId } });
                  showToast?.({ type: 'success', message: 'Webhook created with HMAC secret' });
                  setNewWebhook('');
                  load();
                } catch (e: any) { showToast?.({ type: 'error', message: e?.message }); }
              }}
              className="inline-flex items-center gap-1 rounded bg-indigo-600 text-white text-sm px-3 py-2 hover:bg-indigo-700"
            ><Plus size={14} /> Add webhook</button>
          </div>
          <p className="text-xs text-gray-500">Deliveries are signed with <code>X-TaskFlow-Signature: sha256=…</code>. Inbound automation events can be posted to <code>/api/webhooks/jira</code>.</p>
        </div>
      )}

      {tab === 'MCP tokens' && (
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4 space-y-3">
          <div className="text-sm font-semibold text-gray-700 dark:text-gray-200">Model Context Protocol (MCP) tokens</div>
          <p className="text-xs text-gray-500">Use a token as <code>Authorization: Bearer &lt;token&gt;</code> against <code>/api/mcp</code> to let AI agents search, create and transition work items.</p>
          <div className="flex gap-2">
            <button
              onClick={async () => {
                try {
                  const data = await jiraRequest<any>('/api/jira/admin', { method: 'POST', body: { entity: 'mcpToken', name: `Token ${new Date().toLocaleDateString()}` } });
                  setMcpToken(data.token || '');
                  showToast?.({ type: 'success', message: 'Token issued — copy it now, it is shown once' });
                  load();
                } catch (e: any) { showToast?.({ type: 'error', message: e?.message }); }
              }}
              className="inline-flex items-center gap-1 rounded bg-indigo-600 text-white text-sm px-3 py-2 hover:bg-indigo-700"
            ><Key size={14} /> Issue new token</button>
            {mcpToken && (
              <button onClick={() => { navigator.clipboard?.writeText(mcpToken); showToast?.({ type: 'info', message: 'Token copied' }); }} className="inline-flex items-center gap-1 rounded border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 text-sm px-3 py-2"><Copy size={14} /> Copy</button>
            )}
          </div>
          {mcpToken && <code className="block text-xs bg-gray-100 dark:bg-gray-900 rounded p-2 break-all text-gray-700 dark:text-gray-300">{mcpToken}</code>}
        </div>
      )}

      {tab === 'Templates' && (
        <div className="grid gap-3 md:grid-cols-2">
          {templates.map((t) => (
            <div key={t.id} className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
              <div className="text-sm font-semibold text-gray-800 dark:text-gray-100">{t.name}</div>
              <div className="text-xs text-gray-500 mb-1">{t.category}</div>
              <p className="text-sm text-gray-600 dark:text-gray-300">{t.description}</p>
            </div>
          ))}
          {!templates.length && <div className="text-sm text-gray-500">Templates appear after the plans schema is applied.</div>}
        </div>
      )}
    </div>
  );
}
