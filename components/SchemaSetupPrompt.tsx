'use client';

import React, { useState } from 'react';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { apiFetch } from '@/lib/api/fetchWithSupabase';
import { resolveClientEnvValues } from '@/lib/device-env-vault';
import { probeSupabaseSchema } from '@/lib/schema-probe';

export function SchemaSetupPrompt() {
    const { needsSchemaSetup, setNeedsSchemaSetup, reloadSession } = useAuth();

    const [accessToken, setAccessToken] = useState('');
    const [showToken, setShowToken] = useState(false);
    const [setupSecret, setSetupSecret] = useState('');
    const [needsSecretInput, setNeedsSecretInput] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    if (!needsSchemaSetup) return null;

    const finishSetup = () => {
        setNeedsSchemaSetup(false);
        reloadSession();
    };

    const handleCreateTables = async () => {
        const env = resolveClientEnvValues();
        const supabaseUrl = env.SUPABASE_URL.trim();

        if (!supabaseUrl) {
            setError('No Supabase URL is configured on this device. Connect your workspace first.');
            return;
        }
        if (!accessToken.trim()) {
            setError('Enter your Supabase Access Token to create the tables.');
            return;
        }

        setIsLoading(true);
        setError(null);

        try {
            const res = await apiFetch('/api/setup/schema', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    supabaseUrl,
                    accessToken: accessToken.trim(),
                    ...(needsSecretInput ? { setupSecret: setupSecret.trim() } : {}),
                }),
            });

            const data = await res.json().catch(() => null);

            if (!res.ok || !data?.ok) {
                const message =
                    typeof data?.error === 'string'
                        ? data.error
                        : `Table creation failed (${res.status}).`;
                if (/setup secret|bootstrap secret|SETUP_BOOTSTRAP_SECRET/i.test(message)) {
                    setNeedsSecretInput(true);
                    setError(`${message} Enter the bootstrap secret below and try again.`);
                } else {
                    setError(message);
                }
                return;
            }

            const anonKey = env.SUPABASE_ANON_KEY.trim();
            if (anonKey) {
                const probe = await probeSupabaseSchema(supabaseUrl, anonKey);
                if (probe.status === 'missing') {
                    setError(
                        'Setup reported success but the tables still look missing. Make sure the access token belongs to the same project.',
                    );
                    return;
                }
            }

            // Tables exist now (either we just created them or someone else did).
            finishSetup();
        } catch {
            setError('Could not reach the server to create the tables. Please try again.');
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 animate-in fade-in duration-200">
            <div
                className="bg-white dark:bg-gray-800 rounded-lg shadow-xl w-full max-w-lg overflow-hidden animate-in zoom-in-95 duration-200"
                role="dialog"
                aria-modal="true"
                aria-labelledby="schema-setup-title"
            >
                <div className="flex items-center p-4 border-b border-gray-100 dark:border-gray-700">
                    <h3 id="schema-setup-title" className="text-lg font-semibold text-gray-900 dark:text-white">
                        Finish setting up your workspace
                    </h3>
                </div>
                <div className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
                    <p className="text-sm text-gray-500 dark:text-gray-400">
                        The TaskFlow tables don&apos;t exist yet in the connected Supabase project. Create them below
                        to start using the app — the first person to finish setup and sign up becomes the Admin.
                    </p>

                    <div>
                        <label htmlFor="supabase-access-token" className="block text-xs text-gray-500 dark:text-gray-400 mb-1.5">
                            Supabase Access Token
                        </label>
                        <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">
                            Find yours at{' '}
                            <a
                                href="https://supabase.com/dashboard/account/tokens"
                                target="_blank"
                                rel="noreferrer"
                                className="text-blue-600 dark:text-blue-400 hover:underline"
                            >
                                supabase.com
                            </a>{' '}
                            → Account → Access Tokens.
                        </p>
                        <div className="relative">
                            <input
                                id="supabase-access-token"
                                type={showToken ? 'text' : 'password'}
                                value={accessToken}
                                onChange={(e) => setAccessToken(e.target.value)}
                                placeholder="sbp_..."
                                autoComplete="off"
                                className="w-full border border-gray-300 dark:border-gray-600 rounded px-3 py-2 pr-11 text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                            />
                            <button
                                type="button"
                                onClick={() => setShowToken((prev) => !prev)}
                                className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                                aria-label={showToken ? 'Hide access token' : 'Show access token'}
                            >
                                {showToken ? <EyeOff size={16} /> : <Eye size={16} />}
                            </button>
                        </div>
                    </div>

                    {needsSecretInput && (
                        <div>
                            <label htmlFor="setup-secret" className="block text-xs text-gray-500 dark:text-gray-400 mb-1.5">
                                Setup Secret (optional)
                            </label>
                            <input
                                id="setup-secret"
                                type="password"
                                value={setupSecret}
                                onChange={(e) => setSetupSecret(e.target.value)}
                                placeholder="SETUP_BOOTSTRAP_SECRET"
                                autoComplete="off"
                                className="w-full border border-gray-300 dark:border-gray-600 rounded px-3 py-2 text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                            />
                        </div>
                    )}

                    {error && (
                        <div className="rounded-md px-3 py-2 text-sm bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-400">
                            {error}
                        </div>
                    )}

                    <button
                        onClick={handleCreateTables}
                        disabled={isLoading}
                        className="inline-flex items-center gap-2 px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        {isLoading && <Loader2 size={16} className="animate-spin" />}
                        {isLoading ? 'Creating tables...' : 'Create tables'}
                    </button>
                </div>
            </div>
        </div>
    );
}
