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
    syncing: false,
    queued: false,
    pendingConflict: null,
    deleted: {},
    ...state.sync
  };
  if (!state.updatedAt) state.updatedAt = nowIso();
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

export function touchSyncState(state) {
  normalizeSyncState(state);
  state.updatedAt = nowIso();
  state.revision = Number(state.revision || 0) + 1;
  return state;
}

export function calculateSyncDelay(lastSuccess, now = Date.now()) {
  if (!lastSuccess) return 30 * 60 * 1000;
  const last = Date.parse(lastSuccess || "");
  const elapsed = Number.isFinite(last) ? Math.max(0, now - last) : 30 * 60 * 1000;
  return Math.max(0, 30 * 60 * 1000 - elapsed);
}

export function buildSyncEnvelope(state, deviceId) {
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
    state: serializable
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

  merged.settings = remoteIsNewer ? { ...localState.settings, ...remoteState.settings } : { ...remoteState.settings, ...localState.settings };
  merged.activeMilestone = remoteIsNewer ? remoteState.activeMilestone : localState.activeMilestone;
  merged.timer = remoteIsNewer ? remoteState.timer : localState.timer;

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
