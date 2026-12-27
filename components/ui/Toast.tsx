'use client';

import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { CheckCircle2, XCircle, Info, X } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'info';

export interface ToastOptions {
  type?: ToastType;
  message: string;
  /** Auto-dismiss duration in ms. Default 4000 (errors 6000). */
  duration?: number;
  /** Optional inline action, e.g. an Undo button. */
  action?: { label: string; onClick: () => void };
}

interface ActiveToast extends Required<Pick<ToastOptions, 'message'>> {
  id: string;
  type: ToastType;
  duration: number;
  action?: ToastOptions['action'];
}

interface ToastContextValue {
  showToast: (options: ToastOptions) => void;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

const TYPE_STYLES: Record<ToastType, { icon: React.ReactNode; accent: string }> = {
  success: {
    icon: <CheckCircle2 size={18} className="shrink-0 text-emerald-500" />,
    accent: 'border-l-emerald-500',
  },
  error: {
    icon: <XCircle size={18} className="shrink-0 text-red-500" />,
    accent: 'border-l-red-500',
  },
  info: {
    icon: <Info size={18} className="shrink-0 text-blue-500" />,
    accent: 'border-l-blue-500',
  },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ActiveToast[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const showToast = useCallback((options: ToastOptions) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const toast: ActiveToast = {
      id,
      message: options.message,
      type: options.type ?? 'info',
      duration: options.duration ?? (options.type === 'error' ? 6000 : 4000),
      action: options.action,
    };

    setToasts(prev => [...prev.slice(-4), toast]); // keep at most 5 on screen
    timersRef.current.set(
      id,
      setTimeout(() => dismissToast(id), toast.duration)
    );
  }, [dismissToast]);

  const value = useMemo(() => ({ showToast, dismissToast }), [showToast, dismissToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-label="Notifications"
        className="pointer-events-none fixed bottom-5 right-5 z-[100] flex w-full max-w-sm flex-col gap-2 px-2"
      >
        {toasts.map(toast => (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-3 rounded-xl border border-l-4 border-gray-200 bg-white/95 p-3.5 shadow-lg backdrop-blur animate-[toastIn_180ms_ease-out] dark:border-gray-700 dark:bg-gray-800/95 ${TYPE_STYLES[toast.type].accent}`}
          >
            {TYPE_STYLES[toast.type].icon}
            <p className="min-w-0 flex-1 break-words text-sm font-medium leading-snug text-gray-800 dark:text-gray-100">
              {toast.message}
            </p>
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  toast.action!.onClick();
                  dismissToast(toast.id);
                }}
                className="shrink-0 rounded-lg px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-blue-600 transition hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-900/40"
              >
                {toast.action.label}
              </button>
            )}
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="shrink-0 rounded-md p-0.5 text-gray-400 transition hover:text-gray-600 dark:hover:text-gray-200"
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within a ToastProvider');
  return ctx;
}
