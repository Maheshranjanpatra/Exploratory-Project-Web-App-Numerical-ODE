const nowIso = () => new Date().toISOString();

export function normalizeSyncState(state) {
  if (!state.sync) state.sync = {};
  state.sync = {
    connected: false,
    accountEmail: null,
    accountName: null,
    folderId: null,
    folderName: null,
    folderUrl: null,
    fileId: null,
    lastSuccessfulSync: null,
    lastError: null,
    status: "never",
    attemptedAt: null,
    failedAt: null,
    syncing: false,
    queued: false,
    pendingConflict: null,
    deleted: {},
    ...state.sync
  };
  if (!state.settingsChangedAt || typeof state.settingsChangedAt !== "object") state.settingsChangedAt = {};
  if (!state.updatedAt) state.updatedAt = nowIso();
  if (!["never", "authorizing", "syncing", "synced", "failed", "queued"].includes(state.sync.status)) {
    state.sync.status = state.sync.lastSuccessfulSync ? "synced" : "never";
  }

  if (!Number.isInteger(state.revision)) state.revision = 0;
  for (const collectionName of ["diary", "resources", "timeEntries"]) {
    if (!Array.isArray(state[collectionName])) continue;
    for (const record of state[collectionName]) {
      if (!record.updatedAt) {
        record.updatedAt = record.createdAt || record.dateAdded || record.date || state.updatedAt;
      }
    }
  }
  return state;
}

export function recoverInterruptedSync(state, recoveredAt = nowIso()) {
  normalizeSyncState(state);
  const interrupted = state.sync.status === "syncing" ||
    state.sync.status === "authorizing" ||
    state.sync.syncing === true;
  if (!interrupted) return false;
  state.sync.syncing = false;
  state.sync.status = "failed";
  state.sync.failedAt = recoveredAt;
  state.sync.attemptedAt = state.sync.attemptedAt || recoveredAt;
  state.sync.lastError = "Previous synchronization was interrupted before completion.";
  state.sync.queued = false;
  state.sync.stage = "Recovery";
  return true;
}

export function touchSyncState(state) {
  normalizeSyncState(state);
  state.updatedAt = nowIso();
  state.revision = Number(state.revision || 0) + 1;
  return state;
}

export function markSettingsChanged(state, key, changedAt = nowIso()) {
  normalizeSyncState(state);
  state.settingsChangedAt = state.settingsChangedAt || {};
  state.settingsChangedAt[key] = changedAt;
  return state;
}

export function buildSyncEnvelope(state, deviceId, summary = null) {
  normalizeSyncState(state);
  const serializable = structuredClone(state);
  if (serializable.sync) {
    serializable.sync = {
      ...serializable.sync,
      syncing: false,
      lastError: serializable.sync.lastError
    };
  }
  return {
    format: "my-project-sync",
    version: 1,
    revision: Number(state.revision || 0),
    updatedAt: state.updatedAt,
    deviceId,
    state: serializable,
    ...(summary ? { summary } : {})
  };
}

const ACCENT_NAMES = {
  "#3157D5": "Cobalt", "#6557C8": "Indigo",
  "#239E9A": "Teal", "#D94B55": "Coral"
};

export function buildDriveSummary(state, roadmap = [], tasks = []) {
  const settings = state.settings || {};
  const milestoneMap = new Map(roadmap.map(milestone => [milestone.id, milestone]));
  const taskCompletedAt = new Map();
  for (const event of state.taskEvents || []) {
    if (!event?.completed || !event.at) continue;
    const current = taskCompletedAt.get(event.taskId);
    if (!current || Date.parse(event.at) > Date.parse(current)) taskCompletedAt.set(event.taskId, event.at);
  }
  const taskRows = tasks.map(task => {
    const milestone = milestoneMap.get(task.milestoneId);
    const subtask = milestone?.subtasks?.find(item => item.id === task.subtaskId);
    return {
      id: task.id,
      title: task.label,
      milestone: milestone?.title || task.milestoneId,
      subtask: subtask?.title || task.subtaskId,
      completed: Boolean(state.tasks?.[task.id]),
      completedAt: taskCompletedAt.get(task.id) || null
    };
  });
  const milestoneRows = roadmap.map(milestone => {
    const milestoneTasks = milestone.subtasks.flatMap(subtask => subtask.tasks);
    const done = milestoneTasks.filter(task => state.tasks?.[task.id]).length;
    return {
      id: milestone.id,
      title: milestone.title,
      progress: milestoneTasks.length ? Math.round(done / milestoneTasks.length * 100) : 0,
      completed: Boolean(state.completions?.[milestone.id]?.completedAt),
      completedAt: state.completions?.[milestone.id]?.completedAt || null,
      completionHistory: (state.completionHistory || [])
        .filter(record => record.milestoneId === milestone.id)
        .map(record => structuredClone(record))
    };
  });
  return {
    profile: { name: settings.name || "", registrationNumber: settings.registration || "" },
    appearance: {
      theme: settings.theme || "light",
      accentName: ACCENT_NAMES[String(settings.accent || "").toUpperCase()] || "Custom",
      accentHex: settings.accent || ""
    },
    settings: {
      startDate: settings.startDate || "",
      deadline: settings.deadline || "",
      extensionStart: settings.extensionStart || "",
      extensionEnd: settings.extensionEnd || "",
      allocation: settings.allocation ?? null,
      reminderEnabled: Boolean(settings.reminderEnabled),
      reminderTime: settings.reminderTime || "",
      sidebarCollapsed: Boolean(settings.sidebarCollapsed),
      geminiModel: settings.geminiModel || "",
      qwenUrl: settings.qwenUrl || "",
      chatgptUrl: settings.chatgptUrl || "",
      geminiUrl: settings.geminiUrl || ""
    },
    tasks: taskRows,
    milestones: milestoneRows,
    diary: structuredClone(state.diary || []),
    resources: structuredClone(state.resources || []),
    timeEntries: structuredClone(state.timeEntries || []),
    timer: structuredClone(state.timer || { running: false, startedAt: null, accumulatedMs: 0 })
  };
}

function timestamp(record, fallback = "") {
  const value = record?.updatedAt || record?.createdAt || record?.completedAt || record?.dateAdded || record?.at || record?.date || fallback;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function mergeById(localRecords = [], remoteRecords = [], deleted = {}, fallback = "", collectionName = "") {
  const map = new Map();
  for (const record of [...localRecords, ...remoteRecords]) {
    if (!record?.id) continue;
    const existing = map.get(record.id);
    if (!existing || timestamp(record, fallback) >= timestamp(existing, fallback)) map.set(record.id, record);
  }
  for (const [key, deletedAt] of Object.entries(deleted)) {
    let id = key;
    if (key.includes(":")) {
      const prefix = `${collectionName}:`;
      if (!key.startsWith(prefix)) continue;
      id = key.slice(prefix.length);
    }
    const record = map.get(id);
    if (record) {
      const deletedTime = Date.parse(deletedAt);
      if (timestamp(record, fallback) <= deletedTime) map.delete(id);
    }
  }
  return [...map.values()];
}

function uniqueByKey(records, key) {
  const map = new Map();
  for (const record of records || []) {
    if (!record) continue;
    const value = key(record);
    if (!map.has(value)) map.set(value, record);
  }
  return [...map.values()];
}

export function mergeSyncStates(localState, remoteEnvelope) {
  normalizeSyncState(localState);
  const remoteState = normalizeSyncState(structuredClone(remoteEnvelope.state));
  const localDeleted = localState.sync.deleted || {};
  const remoteDeleted = remoteState.sync.deleted || {};
  const deleted = { ...localDeleted };
  for (const [id, value] of Object.entries(remoteDeleted)) {
    if (!deleted[id] || Date.parse(value) > Date.parse(deleted[id])) deleted[id] = value;
  }

  const localTime = Date.parse(localState.updatedAt) || 0;
  const remoteTime = Date.parse(remoteState.updatedAt) || 0;
  const remoteIsNewer = remoteTime > localTime;
  const neverSynced = !localState.sync.lastSuccessfulSync && !localState.sync.fileId;
  const merged = structuredClone(localState);

  merged.diary = mergeById(localState.diary, remoteState.diary, deleted, localState.updatedAt, "diary");
  merged.resources = mergeById(localState.resources, remoteState.resources, deleted, localState.updatedAt, "resources");
  merged.timeEntries = mergeById(localState.timeEntries, remoteState.timeEntries, deleted, localState.updatedAt, "timeEntries");
  merged.taskEvents = uniqueByKey(
    [...(localState.taskEvents || []), ...(remoteState.taskEvents || [])],
    event => `${event.taskId}|${event.at}|${event.completed}`
  ).sort((a, b) => String(a.at).localeCompare(String(b.at)));
  merged.completionHistory = uniqueByKey(
    [...(localState.completionHistory || []), ...(remoteState.completionHistory || [])],
    record => `${record.milestoneId}|${record.completedAt}|${record.reopenedAt || ""}`
  );

  const taskState = { ...(localState.tasks || {}) };
  for (const [taskId, completed] of Object.entries(remoteState.tasks || {})) {
    taskState[taskId] = Boolean(completed);
  }
  for (const event of [...merged.taskEvents].sort((a, b) => String(a.at).localeCompare(String(b.at)))) {
    taskState[event.taskId] = Boolean(event.completed);
  }
  merged.tasks = taskState;

  const completions = { ...(localState.completions || {}) };
  for (const [id, record] of Object.entries(remoteState.completions || {})) {
    const localRecord = completions[id];
    if (!localRecord || timestamp(record) >= timestamp(localRecord)) completions[id] = record;
  }
  merged.completions = completions;

  const settings = { ...(localState.settings || {}) };
  const localSettingTimes = localState.settingsChangedAt || {};
  const remoteSettingTimes = remoteState.settingsChangedAt || {};
  for (const key of new Set([...Object.keys(localState.settings || {}), ...Object.keys(remoteState.settings || {})])) {
    const localValue = localState.settings?.[key];
    const remoteValue = remoteState.settings?.[key];
    const localChanged = Date.parse(localSettingTimes[key]) || localTime;
    const remoteChanged = Date.parse(remoteSettingTimes[key]) || remoteTime;
    const localNonEmpty = ["name", "registration"].includes(key) &&
      typeof localValue === "string" && Boolean(localValue.trim());
    const remoteNonEmpty = ["name", "registration"].includes(key) &&
      typeof remoteValue === "string" && Boolean(remoteValue.trim());
    if (neverSynced) settings[key] = remoteValue;
    else if (["name", "registration"].includes(key) && localNonEmpty !== remoteNonEmpty) {
      settings[key] = remoteNonEmpty ? remoteValue : localValue;
    } else settings[key] = remoteChanged > localChanged ? remoteValue : localValue;
  }
  merged.settings = settings;
  merged.settingsChangedAt = { ...(localState.settingsChangedAt || {}) };
  for (const [key, value] of Object.entries(remoteState.settingsChangedAt || {})) {
    if (!merged.settingsChangedAt[key] || Date.parse(value) > Date.parse(merged.settingsChangedAt[key])) {
      merged.settingsChangedAt[key] = value;
    }
  }
  merged.activeMilestone = neverSynced || remoteIsNewer ? remoteState.activeMilestone : localState.activeMilestone;
  merged.timer = neverSynced || remoteIsNewer ? remoteState.timer : localState.timer;

  merged.updatedAt = nowIso();
  merged.revision = Math.max(Number(localState.revision || 0), Number(remoteState.revision || 0), Number(remoteEnvelope.revision || 0)) + 1;
  merged.sync = {
    ...localState.sync,
    deleted,
    connected: localState.sync.connected,
    syncing: false,
    queued: false
  };

  const conflict = localTime !== remoteTime &&
    remoteEnvelope.updatedAt &&
    localState.updatedAt !== remoteState.updatedAt &&
    remoteEnvelope.deviceId &&
    remoteEnvelope.deviceId !== localState.sync.deviceId;
  merged.sync.pendingConflict = conflict ? {
    detectedAt: nowIso(),
    remoteUpdatedAt: remoteState.updatedAt,
    localUpdatedAt: localState.updatedAt,
    resolution: "record-level merge"
  } : null;

  return merged;
}

export function markDeleted(state, collectionName, id) {
  normalizeSyncState(state);
  state.sync.deleted = state.sync.deleted || {};
  state.sync.deleted[`${collectionName}:${id}`] = nowIso();
  return state;
}
