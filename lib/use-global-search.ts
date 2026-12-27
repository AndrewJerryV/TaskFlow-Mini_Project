'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/db';

export interface SearchResult {
    type: 'project' | 'task' | 'user';
    id: string;
    title: string;
    subtitle?: string;
    projectId?: string;
}

export function useGlobalSearch(query: string): { results: SearchResult[]; isSearching: boolean } {
    const { currentUser, users } = useAuth();
    const [results, setResults] = useState<SearchResult[]>([]);
    const [isSearching, setIsSearching] = useState(false);

    // Search when query changes
    useEffect(() => {
        const searchData = async () => {
            if (query.trim().length < 2) {
                setResults([]);
                return;
            }

            setIsSearching(true);
            try {
                const lowerQuery = query.toLowerCase();
                const nextResults: SearchResult[] = [];

                const [projectData, taskData, userData] = await Promise.all([
                    db.getProjects(currentUser?.id),
                    db.getTasks(),
                    users.length ? Promise.resolve(users) : db.getUsers(),
                ]);

                const projects = Array.isArray(projectData) ? projectData : [];
                projects
                    .filter(p => p.name.toLowerCase().includes(lowerQuery) || p.description?.toLowerCase().includes(lowerQuery))
                    .slice(0, 5)
                    .forEach(p => {
                        nextResults.push({
                            type: 'project',
                            id: p.id,
                            title: p.name,
                            subtitle: p.description
                        });
                    });

                const resolvedUsers = Array.isArray(userData) ? userData : [];
                resolvedUsers
                    .filter(u =>
                        u.name.toLowerCase().includes(lowerQuery) ||
                        u.email.toLowerCase().includes(lowerQuery) ||
                        u.role.toLowerCase().includes(lowerQuery) ||
                        (u.skills && u.skills.some((s: string) => s.toLowerCase().includes(lowerQuery)))
                    )
                    .slice(0, 5)
                    .forEach(u => {
                        nextResults.push({
                            type: 'user',
                            id: u.id,
                            title: u.name,
                            subtitle: `${u.role} • ${u.skills?.slice(0, 2).join(', ')}${u.skills?.length > 2 ? '...' : ''}`
                        });
                    });

                const allTasks = Array.isArray(taskData) ? taskData : [];
                const filteredTasks = currentUser?.role === 'Member'
                    ? allTasks.filter(t => !t.isPrivate || t.assigneeId === currentUser.id)
                    : allTasks;

                filteredTasks
                    .filter(t =>
                        t.title.toLowerCase().includes(lowerQuery) ||
                        t.description?.toLowerCase().includes(lowerQuery) ||
                        (t.tags && t.tags.some(tag => tag.toLowerCase().includes(lowerQuery)))
                    )
                    .slice(0, 5)
                    .forEach(t => {
                        nextResults.push({
                            type: 'task',
                            id: t.id,
                            title: t.title,
                            subtitle: `${t.status} • ${t.priority}${t.tags?.length ? ` • ${t.tags.join(', ')}` : ''}`,
                            projectId: t.projectId
                        });
                    });

                setResults(nextResults);
            } catch (error) {
                console.error('Search error:', error);
            } finally {
                setIsSearching(false);
            }
        };

        const debounce = setTimeout(searchData, 300);
        return () => clearTimeout(debounce);
    }, [currentUser?.id, currentUser?.role, query, users]);

    return { results, isSearching };
}
