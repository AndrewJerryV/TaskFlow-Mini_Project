'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Project, Task } from '@/types';
import { CreateProjectDialog } from '@/components/forms/CreateProjectDialog';
import { useAuth } from '@/contexts/AuthContext';
import { getUserName, getActionDisplay } from '@/lib/utils';
import { Sparkles, ArrowRight, Trash2, MessageSquare, Edit, ChevronDown, ChevronUp, Brain, FolderOpen, CheckCircle2, Circle, X } from 'lucide-react';
import { WellnessAlerts } from '@/components/WellnessAlerts';
import { TaskOfTheDay } from '@/components/TaskOfTheDay';
import { SkeletonCard } from '@/components/ui/Skeleton';
import { db } from '@/lib/db';
import { useToast } from '@/components/ui/Toast';
import { hasClientSupabaseConfig } from '@/lib/browser-supabase-config';

// Icon component to render Lucide icons by name
const ActionIcon = ({ iconName, size = 14 }: { iconName: string; size?: number }) => {
  switch (iconName) {
    case 'Sparkles': return <Sparkles size={size} />;
    case 'ArrowRight': return <ArrowRight size={size} />;
    case 'Trash2': return <Trash2 size={size} />;
    case 'MessageSquare': return <MessageSquare size={size} />;
    case 'Edit': return <Edit size={size} />;
    default: return <Edit size={size} />;
  }
};

type ProjectWithStats = Project & {
  stats: {
    totalTasks: number;
    doneTasks: number;
    progress: number;
  }
};

export default function Home() {
  const { currentUser, users } = useAuth();
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectWithStats[]>([]);
  const [allTasks, setAllTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const { showToast } = useToast();
  // Pending delayed project deletes, keyed by projectId so rapid repeat deletes stay independent
  const deleteTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  // Onboarding checklist state
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);
  const [workspaceConnected, setWorkspaceConnected] = useState(false);
  const [inviteCopied, setInviteCopied] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem('taskflow_onboarding_dismissed') === 'true') {
        setOnboardingDismissed(true);
      }
      setWorkspaceConnected(hasClientSupabaseConfig());
      setInviteCopied(localStorage.getItem('taskflow_onboarding_invite_copied') === 'true');
    } catch (err) {
      console.debug('Unable to read onboarding state', err);
    }
  }, []);


  const fetchData = useCallback(async () => {
    if (!currentUser?.id) return;
    try {
      setLoading(true);
      const projects = await db.getProjects(currentUser.id);
      const tasks = await db.getTasks();

      const filteredTasks = currentUser.role === 'Member'
        ? tasks.filter(t => !t.isPrivate || t.assigneeId === currentUser.id)
        : tasks;

      const projectsWithStats = projects.map(project => {
        const projectTasks = filteredTasks.filter(t => t.projectId === project.id);
        const doneCount = projectTasks.filter(t => t.status === 'Done').length;
        const totalCount = projectTasks.length;
        const progress = totalCount === 0 ? 0 : Math.round((doneCount / totalCount) * 100);

        return {
          ...project,
          stats: {
            totalTasks: totalCount,
            doneTasks: doneCount,
            progress,
          }
        };
      });

      setProjects(projectsWithStats);
      setAllTasks(filteredTasks);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [currentUser?.id, currentUser?.role]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const getOwnerName = (ownerId: string) => getUserName(users, ownerId);

  // Filter users for wellness insights based on role
  const getFilteredUsersForWellness = () => {
    if (currentUser?.role === 'Admin') return users;
    
    if (currentUser?.role === 'Manager') {
      const managedProjectIds = new Set(projects.map(p => p.id));
      const membersInManagedProjects = new Set(
        allTasks
          .filter(t => managedProjectIds.has(t.projectId) && t.assigneeId)
          .map(t => t.assigneeId)
      );
      return users.filter(u => membersInManagedProjects.has(u.id) || u.id === currentUser.id);
    }
    
    return [];
  };

  const wellnessUsers = getFilteredUsersForWellness();

  const onboardingSteps = [
    { id: 'connect', label: 'Connect your workspace', done: workspaceConnected },
    { id: 'project', label: 'Create your first project', done: projects.length > 0 },
    { id: 'task', label: 'Create a task', done: allTasks.length > 0 },
    { id: 'invite', label: 'Invite your team', done: inviteCopied },
  ];
  const completedSteps = onboardingSteps.filter(s => s.done).length;
  const allOnboardingDone = completedSteps === onboardingSteps.length;

  useEffect(() => {
    if (allOnboardingDone && !onboardingDismissed) {
      setOnboardingDismissed(true);
      try {
        localStorage.setItem('taskflow_onboarding_dismissed', 'true');
      } catch (err) {
        console.debug('Unable to persist onboarding dismissal', err);
      }
    }
  }, [allOnboardingDone, onboardingDismissed]);

  const dismissOnboarding = () => {
    setOnboardingDismissed(true);
    try {
      localStorage.setItem('taskflow_onboarding_dismissed', 'true');
    } catch (err) {
      console.debug('Unable to persist onboarding dismissal', err);
    }
  };

  const handleProjectDelete = (target: ProjectWithStats) => {
    const projectIndex = projects.findIndex(p => p.id === target.id);
    if (projectIndex === -1) return;
    const snapshot = target;

    // Remove the card instantly
    setProjects(prev => prev.filter(p => p.id !== snapshot.id));

    showToast({
      type: 'info',
      message: `"${snapshot.name}" deleted`,
      duration: 6000,
      action: {
        label: 'Undo',
        onClick: () => {
          const timer = deleteTimersRef.current.get(snapshot.id);
          if (timer) {
            clearTimeout(timer);
            deleteTimersRef.current.delete(snapshot.id);
          }
          setProjects(prev => {
            if (prev.some(p => p.id === snapshot.id)) return prev;
            const next = [...prev];
            next.splice(Math.min(projectIndex, next.length), 0, snapshot);
            return next;
          });
        },
      },
    });

    // The real delete fires after the undo window closes
    const timer = setTimeout(() => {
      deleteTimersRef.current.delete(snapshot.id);
      db.deleteProject(snapshot.id)
        .then(success => {
          if (!success) throw new Error('Failed to delete project');
        })
        .catch(err => {
          console.error(err);
          showToast({ type: 'error', message: 'Failed to delete project' });
          setProjects(prev => (prev.some(p => p.id === snapshot.id) ? prev : [...prev, snapshot]));
        });
    }, 6500);
    deleteTimersRef.current.set(snapshot.id, timer);
  };

  return (
    <div className="p-8 mx-auto">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-semibold text-gray-800 dark:text-gray-100">Your Work</h1>
        {currentUser && (
          <div className="text-sm text-gray-500 dark:text-gray-400">
            Welcome back, <span className="font-medium text-gray-700 dark:text-gray-300">{currentUser.name}</span>
          </div>
        )}
      </div>

      {/* Create Project Dialog */}
      <CreateProjectDialog isOpen={isCreateOpen} onClose={() => setIsCreateOpen(false)} />

      {/* Task of the Day - show for Members always, Admin/Manager only if they have assigned tasks */}
      {currentUser && (
        (currentUser.role === 'Member' || allTasks.some(t => t.assigneeId === currentUser.id && t.status !== 'Done'))
          ? (
            <section className="mb-8">
              <TaskOfTheDay
                userId={currentUser.id}
                onTaskClick={(task) => router.push(`/projects/${task.projectId}?task=${task.id}`)}
              />
            </section>
          )
          : null
      )}

      {/* Onboarding Checklist - Admin only, auto-hides when complete or dismissed */}
      {currentUser?.role === 'Admin' && !onboardingDismissed && !allOnboardingDone && (
        <div className="mb-8 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4 shadow-sm relative">
          <button
            onClick={dismissOnboarding}
            aria-label="Dismiss onboarding checklist"
            className="absolute top-3 right-3 p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
          >
            <X size={16} />
          </button>
          <div className="flex items-center justify-between mb-3 pr-8">
            <h2 className="text-sm font-semibold text-gray-900 dark:text-white">Get started with TaskFlow</h2>
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
              {completedSteps} of {onboardingSteps.length} completed
            </span>
          </div>
          <div className="w-full bg-gray-100 dark:bg-gray-700 rounded-full h-1.5 mb-4">
            <div
              className="bg-green-500 h-1.5 rounded-full transition-all duration-500"
              style={{ width: `${(completedSteps / onboardingSteps.length) * 100}%` }}
            />
          </div>
          <ul className="space-y-2.5">
            {onboardingSteps.map(step => (
              <li key={step.id} className="flex items-center gap-2.5">
                {step.done ? (
                  <CheckCircle2 size={18} className="text-green-500 flex-shrink-0" />
                ) : (
                  <Circle size={18} className="text-gray-300 dark:text-gray-600 flex-shrink-0" />
                )}
                <span className={`text-sm ${step.done
                  ? 'text-gray-400 dark:text-gray-500 line-through'
                  : 'text-gray-700 dark:text-gray-300'}`}
                >
                  {step.label}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Recent Projects Section */}
      <section className="mb-10">
        <h2 className="text-sm font-semibold text-gray-500 dark:text-gray-400 uppercase mb-4">Active Projects</h2>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {Array.from({ length: 6 }).map((_, i) => (
              <SkeletonCard key={i} className="h-36" />
            ))}
          </div>
        ) : projects.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <div className="w-14 h-14 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center mb-4">
              <FolderOpen size={26} className="text-gray-400 dark:text-gray-500" />
            </div>
            <h3 className="text-base font-semibold text-gray-700 dark:text-gray-200">No projects yet</h3>
            <p className="mt-1 text-sm text-gray-400 dark:text-gray-500">
              {currentUser?.role === 'Admin'
                ? 'Create your first project to get your team started.'
                : 'Ask your Admin to add you to a project.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* ... project cards ... */}
            {projects.map(project => (
              <Link key={project.id} href={`/projects/${project.id}`} className="block group">
                <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4 hover:shadow-md transition-all cursor-pointer h-36 flex flex-col justify-between relative overflow-hidden">
                  <div className="flex items-start space-x-3 z-10">
                    <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-green-600 rounded flex items-center justify-center text-white text-sm font-bold shadow-sm">
                      {project.key}
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="font-semibold text-gray-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors truncate">{project.name}</h3>
                      <p className="text-xs text-gray-500 dark:text-gray-400 line-clamp-1">{project.description}</p>
                    </div>
                    {currentUser?.role === 'Admin' && (
                      <button
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          handleProjectDelete(project);
                        }}
                        className="p-1 text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded"
                        title="Delete Project"
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18" /><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" /><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" /></svg>
                      </button>
                    )}
                  </div>

                  <div className="z-10">
                    <div className="flex justify-between text-xs text-gray-500 dark:text-gray-400 mb-1">
                      <span>Owner: {getOwnerName(project.ownerId)}</span>
                      <span>{project.stats.progress}%</span>
                    </div>
                    <div className="w-full bg-gray-100 dark:bg-gray-700 rounded-full h-1.5">
                      <div className="bg-green-500 h-1.5 rounded-full transition-all duration-500" style={{ width: `${project.stats.progress}%` }}></div>
                    </div>
                  </div>
                </div>
              </Link>
            ))}

            {/* Create New Project Card */}
            {currentUser?.role === 'Admin' && (
              <button
                onClick={() => setIsCreateOpen(true)}
                className="border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-lg p-4 h-36 flex flex-col items-center justify-center text-gray-400 dark:text-gray-500 hover:border-blue-400 hover:text-blue-500 transition-all hover:bg-blue-50/10 dark:hover:bg-blue-900/10"
              >
                <span className="text-2xl mb-1">+</span>
                <span className="text-sm font-medium">Create Project</span>
              </button>
            )}
          </div>
        )}
      </section>

      {/* Wellness Alerts - Move under projects */}
      {(currentUser?.role === 'Admin' || currentUser?.role === 'Manager') && allTasks.length > 0 && (
        <div className="mb-10">
          <WellnessAlerts tasks={allTasks} users={wellnessUsers} onWorkloadChanged={fetchData} />
        </div>
      )}

      {/* Recent Activity Section */}
      <section>
        <h2 className="text-sm font-semibold text-gray-500 dark:text-gray-400 uppercase mb-4">Activity Feed</h2>
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-sm">
          <div className="divide-y divide-gray-100 dark:divide-gray-700">
            <ActivityFeedList users={users} />
          </div>
        </div>
      </section>
    </div>
  );
}

function ActivityFeedList({ users }: { users: any[] }) {
  const [logs, setLogs] = useState<any[]>([]);
  const { currentUser } = useAuth();

  useEffect(() => {
    if (!currentUser?.id) return;
    let isActive = true;
    const loadLogs = async () => {
      try {
        const data = await db.getActivityLogsForUser(currentUser.id);
        if (isActive) {
          setLogs(Array.isArray(data) ? data : []);
        }
      } catch (err) {
        console.error('Failed to load activity logs:', err);
        if (isActive) {
          setLogs([]);
        }
      }
    };
    loadLogs();
    return () => {
      isActive = false;
    };
  }, [currentUser?.id]);

  const getLocalUserName = (userId: string) => getUserName(users, userId);

  if (logs.length === 0) {
    return <div className="p-8 text-center text-gray-400 dark:text-gray-500 italic">No recent activity</div>;
  }

  return (
    <>
      {logs.slice(0, 5).map((log: any) => {
        const actionInfo = getActionDisplay(log.action);
        return (
          <div key={log.id} className="p-4 flex items-center hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors cursor-default">
            <div className={`w-8 h-8 mr-4 flex items-center justify-center rounded-sm ${actionInfo.bgColor}`}>
              <ActionIcon iconName={actionInfo.iconName} size={16} />
            </div>
            <div className="flex-1">
              <p className="text-sm font-medium text-gray-900 dark:text-white">{log.details}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {getLocalUserName(log.userId)} • {new Date(log.timestamp).toLocaleString()}
              </p>
            </div>
          </div>
        );
      })}
    </>
  );
}
