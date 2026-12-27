export interface NotificationPrefs {
  taskAssignments: boolean;
  projectUpdates: boolean;
}

const DEFAULT_PREFS: NotificationPrefs = {
  taskAssignments: true,
  projectUpdates: true,
};

function getStorageKey(userId: string) {
  return `taskflow_notif_prefs_${userId}`;
}

export function getNotificationPrefs(userId: string): NotificationPrefs {
  if (typeof window === "undefined") return { ...DEFAULT_PREFS };
  try {
    const raw = localStorage.getItem(getStorageKey(userId));
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<NotificationPrefs>;
    return {
      taskAssignments: parsed.taskAssignments ?? DEFAULT_PREFS.taskAssignments,
      projectUpdates: parsed.projectUpdates ?? DEFAULT_PREFS.projectUpdates,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function setNotificationPrefs(
  userId: string,
  prefs: NotificationPrefs,
): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(getStorageKey(userId), JSON.stringify(prefs));
  } catch {
    // Ignore storage failures (quota/private mode)
  }
}
