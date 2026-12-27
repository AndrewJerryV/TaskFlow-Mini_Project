'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Folder, CheckSquare, Users, LayoutDashboard, Settings, UserPlus } from 'lucide-react';
import { useGlobalSearch, SearchResult } from '@/lib/use-global-search';

interface PaletteItem {
    key: string;
    group: 'Quick Actions' | 'Projects' | 'Tasks' | 'Members';
    label: string;
    subtitle?: string;
    icon: 'project' | 'task' | 'user' | 'dashboard' | 'settings' | 'team';
    target: string;
}

const QUICK_ACTIONS: PaletteItem[] = [
    {
        key: 'qa-dashboard',
        group: 'Quick Actions',
        label: 'Go to Dashboard',
        icon: 'dashboard',
        target: '/dashboard',
    },
    {
        key: 'qa-settings',
        group: 'Quick Actions',
        label: 'Go to Settings',
        icon: 'settings',
        target: '/settings',
    },
    {
        key: 'qa-team',
        group: 'Quick Actions',
        label: 'Go to Team',
        icon: 'team',
        target: '/team',
    },
];

function searchResultToItem(result: SearchResult): PaletteItem {
    if (result.type === 'project') {
        return {
            key: `project-${result.id}`,
            group: 'Projects',
            label: result.title,
            subtitle: result.subtitle,
            icon: 'project',
            target: `/projects/${result.id}`,
        };
    }
    if (result.type === 'task') {
        return {
            key: `task-${result.id}`,
            group: 'Tasks',
            label: result.title,
            subtitle: result.subtitle,
            icon: 'task',
            target: result.projectId ? `/projects/${result.projectId}?task=${result.id}` : '/dashboard',
        };
    }
    return {
        key: `user-${result.id}`,
        group: 'Members',
        label: result.title,
        subtitle: result.subtitle,
        icon: 'user',
        target: `/team?user=${result.id}`,
    };
}

function ItemIcon({ icon }: { icon: PaletteItem['icon'] }) {
    const cls = 'w-8 h-8 rounded flex items-center justify-center flex-shrink-0';
    switch (icon) {
        case 'project':
            return <span className={`${cls} bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400`}><Folder size={16} /></span>;
        case 'task':
            return <span className={`${cls} bg-green-100 dark:bg-green-900/40 text-green-600 dark:text-green-400`}><CheckSquare size={16} /></span>;
        case 'user':
            return <span className={`${cls} bg-purple-100 dark:bg-purple-900/40 text-purple-600 dark:text-purple-400`}><Users size={16} /></span>;
        case 'dashboard':
            return <span className={`${cls} bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400`}><LayoutDashboard size={16} /></span>;
        case 'settings':
            return <span className={`${cls} bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300`}><Settings size={16} /></span>;
        default:
            return <span className={`${cls} bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400`}><UserPlus size={16} /></span>;
    }
}

export function CommandPalette() {
    const router = useRouter();
    const [isOpen, setIsOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [selectedIndex, setSelectedIndex] = useState(0);

    const inputRef = useRef<HTMLInputElement>(null);
    const listRef = useRef<HTMLDivElement>(null);
    const { results, isSearching } = useGlobalSearch(query);

    // Global Ctrl+K / Cmd+K listener
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                e.stopPropagation();
                setIsOpen(prev => !prev);
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    useEffect(() => {
        if (isOpen) {
            setSelectedIndex(0);
            // Defer so the input exists before focusing
            requestAnimationFrame(() => inputRef.current?.focus());
        }
    }, [isOpen]);

    const trimmed = query.trim().toLowerCase();

    const filteredQuickActions = useMemo(
        () =>
            trimmed.length < 2
                ? QUICK_ACTIONS
                : QUICK_ACTIONS.filter(a => a.label.toLowerCase().includes(trimmed)),
        [trimmed]
    );

    const items = useMemo<PaletteItem[]>(
        () => [
            ...filteredQuickActions,
            ...results.map(searchResultToItem),
        ],
        [filteredQuickActions, results]
    );

    const grouped = useMemo(() => {
        const order: PaletteItem['group'][] = ['Quick Actions', 'Projects', 'Tasks', 'Members'];
        return order
            .map(group => ({ group, items: items.filter(i => i.group === group) }))
            .filter(g => g.items.length > 0);
    }, [items]);

    const close = useCallback(() => {
        setIsOpen(false);
        setQuery('');
        setSelectedIndex(0);
    }, []);

    const navigate = useCallback(
        (item: PaletteItem) => {
            close();
            router.push(item.target);
        },
        [close, router]
    );

    const onInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            close();
            return;
        }
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            setSelectedIndex(prev => (items.length ? (prev + 1) % items.length : 0));
            return;
        }
        if (e.key === 'ArrowUp') {
            e.preventDefault();
            setSelectedIndex(prev => (items.length ? (prev - 1 + items.length) % items.length : 0));
            return;
        }
        if (e.key === 'Enter') {
            e.preventDefault();
            const item = items[selectedIndex];
            if (item) navigate(item);
        }
    };

    useEffect(() => {
        const selectedEl = listRef.current?.querySelector('[data-selected="true"]');
        selectedEl?.scrollIntoView({ block: 'nearest' });
    }, [selectedIndex, items]);

    if (!isOpen) return null;

    let flatIndex = -1;

    return (
        <div
            className="fixed inset-0 z-[90] flex items-start justify-center bg-black/40 backdrop-blur-sm px-4 pt-[12vh]"
            onMouseDown={(e) => {
                if (e.target === e.currentTarget) close();
            }}
        >
            <div
                className="w-full max-w-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl shadow-xl overflow-hidden"
                onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                        e.preventDefault();
                        close();
                    }
                }}
            >
                <div className="flex items-center gap-3 border-b border-gray-200 dark:border-gray-700 px-4 py-3">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-gray-400 flex-shrink-0"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg>
                    <input
                        ref={inputRef}
                        type="text"
                        value={query}
                        onChange={(e) => {
                            setQuery(e.target.value);
                            setSelectedIndex(0);
                        }}
                        onKeyDown={onInputKeyDown}
                        placeholder="Search projects, tasks, members..."
                        className="flex-1 bg-transparent text-sm text-gray-900 dark:text-white placeholder-gray-400 outline-none"
                        aria-label="Command palette search"
                    />
                    <kbd className="hidden sm:inline-flex items-center rounded border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-700 px-1.5 py-0.5 text-[10px] font-medium text-gray-400 dark:text-gray-500">
                        Esc
                    </kbd>
                </div>

                <div ref={listRef} className="max-h-80 overflow-y-auto py-1">
                    {isSearching && results.length === 0 && (
                        <div className="p-4 text-sm text-gray-500 dark:text-gray-400 text-center">Searching...</div>
                    )}
                    {!isSearching && items.length === 0 && (
                        <div className="p-4 text-sm text-gray-500 dark:text-gray-400 text-center">No results found</div>
                    )}
                    {grouped.map(({ group, items: groupItems }) => (
                        <div key={group}>
                            <div className="px-4 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500">
                                {group}
                            </div>
                            {groupItems.map((item) => {
                                flatIndex += 1;
                                const isSelected = flatIndex === selectedIndex;
                                return (
                                    <button
                                        key={item.key}
                                        data-selected={isSelected}
                                        onClick={() => navigate(item)}
                                        onMouseEnter={() => setSelectedIndex(items.indexOf(item))}
                                        className={`w-full flex items-center gap-3 px-4 py-2 text-left transition-colors ${
                                            isSelected
                                                ? 'ring-1 ring-inset ring-blue-500 bg-gray-50 dark:bg-gray-700/50'
                                                : ''
                                        }`}
                                    >
                                        <ItemIcon icon={item.icon} />
                                        <span className="flex-1 min-w-0">
                                            <span className="block text-sm font-medium text-gray-900 dark:text-white truncate">
                                                {item.label}
                                            </span>
                                            {item.subtitle && (
                                                <span className="block text-xs text-gray-500 dark:text-gray-400 truncate">
                                                    {item.subtitle}
                                                </span>
                                            )}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
