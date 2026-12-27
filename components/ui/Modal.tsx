'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

// Module-level counter so overlapping modals share one body scroll-lock
let openModalCount = 0;
let prevBodyOverflow: string | null = null;

const FOCUSABLE_SELECTOR =
    'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface ModalProps {
    isOpen: boolean;
    onClose: () => void;
    title: React.ReactNode;
    children: React.ReactNode;
    maxWidth?: string;
    ariaLabel?: string;
    ariaLabelledBy?: string;
}

export function Modal({ isOpen, onClose, title, children, maxWidth = 'max-w-lg', ariaLabel, ariaLabelledBy }: ModalProps) {
    const [mounted, setMounted] = useState(false);
    const panelRef = useRef<HTMLDivElement>(null);
    const previouslyFocusedRef = useRef<HTMLElement | null>(null);

    useEffect(() => {
        setMounted(true);
    }, []);

    // Lock body scroll on first open, unlock only when the last modal closes
    useEffect(() => {
        if (!isOpen) return;

        if (openModalCount === 0) {
            prevBodyOverflow = document.body.style.overflow;
            document.body.style.overflow = 'hidden';
        }
        openModalCount += 1;

        return () => {
            openModalCount -= 1;
            if (openModalCount === 0) {
                document.body.style.overflow = prevBodyOverflow ?? 'unset';
                prevBodyOverflow = null;
            }
        };
    }, [isOpen]);

    // Focus management, Escape-to-close and Tab focus trap
    useEffect(() => {
        if (!isOpen) return;

        previouslyFocusedRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;

        const panel = panelRef.current;
        if (panel) {
            const focusables = panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
            const first = focusables.length > 0 ? focusables[0] : panel;
            first.focus();
        }

        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                e.stopPropagation();
                onClose();
                return;
            }

            if (e.key === 'Tab' && panelRef.current) {
                const focusables = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
                if (focusables.length === 0) {
                    e.preventDefault();
                    panelRef.current.focus();
                    return;
                }
                const firstEl = focusables[0];
                const lastEl = focusables[focusables.length - 1];
                const activeEl = document.activeElement;
                if (e.shiftKey) {
                    if (!(activeEl instanceof HTMLElement) || !panelRef.current.contains(activeEl) || activeEl === firstEl) {
                        e.preventDefault();
                        lastEl.focus();
                    }
                } else {
                    if (!(activeEl instanceof HTMLElement) || !panelRef.current.contains(activeEl) || activeEl === lastEl) {
                        e.preventDefault();
                        firstEl.focus();
                    }
                }
            }
        };

        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('keydown', handleKeyDown);
            const prev = previouslyFocusedRef.current;
            previouslyFocusedRef.current = null;
            if (prev && typeof prev.focus === 'function') {
                prev.focus();
            }
        };
    }, [isOpen, onClose]);

    if (!mounted || !isOpen) return null;

    const ariaProps: React.AriaAttributes = ariaLabelledBy
        ? { 'aria-labelledby': ariaLabelledBy }
        : { 'aria-label': ariaLabel ?? 'Dialog' };

    return createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 animate-in fade-in duration-200">
            <div
                ref={panelRef}
                tabIndex={-1}
                role="dialog"
                aria-modal="true"
                {...ariaProps}
                className={`bg-white dark:bg-gray-800 rounded-lg shadow-xl w-full ${maxWidth} overflow-hidden animate-in zoom-in-95 duration-200`}
            >
                <div className="flex justify-between items-center p-4 border-b border-gray-100 dark:border-gray-700">
                    <h3 className="text-lg font-semibold text-gray-900 dark:text-white flex-1 pr-4 flex items-center">{title}</h3>
                    <button onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors flex-shrink-0">
                        <X size={20} />
                    </button>
                </div>
                <div className="p-0 max-h-[80vh] overflow-y-auto">
                    {children}
                </div>
            </div>
        </div>,
        document.body
    );
}
