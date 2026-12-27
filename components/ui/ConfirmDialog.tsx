'use client';

import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { AlertTriangle, HelpCircle } from 'lucide-react';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Danger styling for destructive actions (red confirm button). */
  danger?: boolean;
}

interface ActiveConfirm extends ConfirmOptions {
  resolve: (ok: boolean) => void;
}

interface ConfirmContextValue {
  confirmAction: (options: ConfirmOptions) => Promise<boolean>;
}

const ConfirmContext = createContext<ConfirmContextValue | undefined>(undefined);

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [active, setActive] = useState<ActiveConfirm | null>(null);
  const activeRef = useRef<ActiveConfirm | null>(null);

  const confirmAction = useCallback((options: ConfirmOptions): Promise<boolean> => {
    // Only one dialog at a time — resolve any previous one as cancelled
    activeRef.current?.resolve(false);
    return new Promise<boolean>(resolve => {
      const entry = { ...options, resolve };
      activeRef.current = entry;
      setActive(entry);
    });
  }, []);

  const settle = useCallback((ok: boolean) => {
    activeRef.current?.resolve(ok);
    activeRef.current = null;
    setActive(null);
  }, []);

  const value = useMemo(() => ({ confirmAction }), [confirmAction]);

  const Icon = active?.danger ? AlertTriangle : HelpCircle;

  return (
    <ConfirmContext.Provider value={value}>
      {children}
      {active && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 p-4" role="presentation">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
            aria-describedby="confirm-message"
            className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-6 shadow-xl dark:border-gray-700 dark:bg-gray-800"
          >
            <div className="mb-3 flex items-start gap-3">
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                  active.danger
                    ? 'bg-red-100 text-red-600 dark:bg-red-900/40 dark:text-red-400'
                    : 'bg-blue-100 text-blue-600 dark:bg-blue-900/40 dark:text-blue-400'
                }`}
              >
                <Icon size={20} />
              </div>
              <h2 id="confirm-title" className="pt-1.5 text-base font-bold text-gray-900 dark:text-white">
                {active.title}
              </h2>
            </div>
            <p id="confirm-message" className="mb-5 pl-[52px] text-sm leading-relaxed text-gray-500 dark:text-gray-300">
              {active.message}
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => settle(false)}
                autoFocus
                className="rounded-xl border border-gray-200 px-4 py-2 text-sm font-bold text-gray-600 transition hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700"
              >
                {active.cancelLabel ?? 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => settle(true)}
                className={`rounded-xl px-4 py-2 text-sm font-bold text-white shadow transition ${
                  active.danger ? 'bg-red-600 hover:bg-red-700' : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {active.confirmLabel ?? 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm must be used within a ConfirmProvider');
  return ctx;
}
