import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeSyncState,
  recoverInterruptedSync,
  touchSyncState,
  markDeleted,
  buildSyncEnvelope,
  buildDriveSummary,
  mergeSyncStates
} from "./sync.js";

test("normalizes sync state without discarding existing application data", () => {
  const state = {
    tasks: { m1t1: true },
    diary: [{ id: "entry-1", createdAt: "2027-01-01T00:00:00.000Z" }],
    resources: [{ id: "resource-1", dateAdded: "2027-01-02" }],
    timeEntries: [{ id: "time-1", date: "2027-01-03" }]
  };
  normalizeSyncState(state);
  assert.equal(state.tasks["m1t1"], true);
  assert.equal(state.diary[0].updatedAt, "2027-01-01T00:00:00.000Z");
  assert.equal(state.sync.connected, false);
});

test("touches revision and timestamp for meaningful local changes", () => {
  const state = { revision: 2, sync: {}, tasks: {}, diary: [], resources: [], timeEntries: [] };
  touchSyncState(state);
  assert.equal(state.revision, 3);
  assert.ok(Date.parse(state.updatedAt));
});

test("merges duplicate records by stable id and preserves newer values", () => {
  const local = {
    revision: 2,
    updatedAt: "2027-01-02T00:00:00.000Z",
    sync: { connected: true, deleted: {}, deviceId: "local" },
    tasks: { task1: false },
    taskEvents: [],
    completionHistory: [],
    completions: {},
    diary: [],
    resources: [{ id: "resource-1", title: "Local title", updatedAt: "2027-01-02T00:00:00.000Z" }],
    timeEntries: [],
    settings: { theme: "light" },
    activeMilestone: "m1",
    timer: { running: false, accumulatedMs: 0, startedAt: null }
  };
  const remote = {
    format: "my-project-sync",
    version: 1,
    revision: 3,
    updatedAt: "2027-01-03T00:00:00.000Z",
    deviceId: "remote",
    state: {
      revision: 3,
      updatedAt: "2027-01-03T00:00:00.000Z",
      sync: { connected: true, deleted: {}, deviceId: "remote" },
      tasks: { task1: true },
      taskEvents: [{ taskId: "task1", completed: true, at: "2027-01-03T00:00:00.000Z" }],
      completionHistory: [],
      completions: {},
      diary: [],
      resources: [{ id: "resource-1", title: "Remote title", updatedAt: "2027-01-03T00:00:00.000Z" }],
      timeEntries: [],
      settings: { theme: "dark" },
      activeMilestone: "m2",
      timer: { running: false, accumulatedMs: 0, startedAt: null }
    }
  };
  const merged = mergeSyncStates(local, remote);
  assert.equal(merged.resources.length, 1);
  assert.equal(merged.resources[0].title, "Remote title");
  assert.equal(merged.tasks.task1, true);
  assert.equal(merged.settings.theme, "dark");
});

test("tombstones prevent deleted records from reappearing", () => {
  const state = {
    revision: 1,
    updatedAt: "2027-01-02T00:00:00.000Z",
    sync: { connected: true, deleted: {}, deviceId: "local" },
    tasks: {}, taskEvents: [], completionHistory: [], completions: {},
    diary: [], resources: [], timeEntries: [],
    settings: {}, activeMilestone: "m1", timer: { running: false, accumulatedMs: 0, startedAt: null }
  };
  markDeleted(state, "diary", "entry-1");
  const remote = {
    format: "my-project-sync",
    version: 1,
    revision: 2,
    updatedAt: "2026-12-30T00:00:00.000Z",
    deviceId: "remote",
    state: {
      ...structuredClone(state),
      sync: { connected: true, deleted: {}, deviceId: "remote" },
      diary: [{ id: "entry-1", updatedAt: "2026-12-30T00:00:00.000Z" }]
    }
  };
  const merged = mergeSyncStates(state, remote);
  assert.equal(merged.diary.length, 0);
});

test("builds a versioned synchronization envelope", () => {
  const state = normalizeSyncState({ revision: 4, updatedAt: "2027-01-01T00:00:00.000Z", sync: { connected: true } });
  const envelope = buildSyncEnvelope(state, "device-1");
  assert.equal(envelope.format, "my-project-sync");
  assert.equal(envelope.version, 1);
  assert.equal(envelope.deviceId, "device-1");
  assert.equal(envelope.revision, 4);
});

test("recovers stale syncing state without losing local data or last success", () => {
  const state = {
    revision: 7,
    updatedAt: "2027-01-01T00:00:00.000Z",
    sync: {
      status: "syncing",
      syncing: true,
      queued: true,
      lastSuccessfulSync: "2027-01-01T01:00:00.000Z",
      lastError: null,
      attemptedAt: "2027-01-01T02:00:00.000Z"
    },
    tasks: { task1: true },
    diary: [{ id: "entry-1", studied: "kept" }],
    resources: [{ id: "resource-1", title: "kept" }],
    timeEntries: [],
    settings: { name: "Researcher" }
  };
  const recovered = recoverInterruptedSync(state, "2027-01-01T03:00:00.000Z");
  assert.equal(recovered, true);
  assert.equal(state.sync.status, "failed");
  assert.equal(state.sync.syncing, false);
  assert.equal(state.sync.queued, false);
  assert.equal(state.sync.failedAt, "2027-01-01T03:00:00.000Z");
  assert.equal(state.sync.lastSuccessfulSync, "2027-01-01T01:00:00.000Z");
  assert.equal(state.tasks.task1, true);
  assert.equal(state.diary[0].studied, "kept");
  assert.equal(state.resources[0].title, "kept");
  assert.equal(state.settings.name, "Researcher");
});

test("builds a full-state envelope preserving every application collection", () => {
  const state = normalizeSyncState({
    revision: 9,
    updatedAt: "2027-01-01T00:00:00.000Z",
    sync: { connected: true },
    tasks: { task1: true },
    activeMilestone: "m1",
    completions: { m1: { completedAt: "2027-01-01" } },
    completionHistory: [{ milestoneId: "m1" }],
    taskEvents: [{ taskId: "task1", completed: true }],
    diary: [{ id: "diary", studied: "all data" }],
    timeEntries: [{ id: "time", minutes: 30 }],
    timer: { running: false, startedAt: null, accumulatedMs: 0 },
    resources: [{ id: "resource", title: "all data" }],
    settings: { name: "Researcher", geminiModel: "gemini-helium" }
  });
  const envelope = buildSyncEnvelope(state, "device-1");
  assert.deepEqual(envelope.state.tasks, state.tasks);
  assert.deepEqual(envelope.state.diary, state.diary);
  assert.deepEqual(envelope.state.resources, state.resources);
  assert.deepEqual(envelope.state.timeEntries, state.timeEntries);
  assert.deepEqual(envelope.state.settings, state.settings);
  assert.deepEqual(envelope.state.completions, state.completions);
  assert.deepEqual(envelope.state.completionHistory, state.completionHistory);
  assert.deepEqual(envelope.state.taskEvents, state.taskEvents);
  assert.deepEqual(Object.keys(envelope.state).sort(), Object.keys(state).sort());
});

test("new device remote settings, tasks, active milestone and timer win", () => {
  const local = {
    revision: 1,
    updatedAt: "2027-01-05T00:00:00.000Z",
    sync: { lastSuccessfulSync: null, fileId: null, connected: false, deleted: {}, deviceId: "local" },
    settingsChangedAt: {},
    settings: { name: "", registration: "", theme: "light" },
    tasks: { task1: false },
    taskEvents: [],
    completionHistory: [],
    completions: {},
    diary: [{ id: "local-diary", updatedAt: "2027-01-05T00:00:00.000Z" }],
    resources: [],
    timeEntries: [],
    activeMilestone: "m1",
    timer: { running: false, startedAt: null, accumulatedMs: 0 }
  };
  const remote = {
    format: "my-project-sync",
    revision: 5,
    updatedAt: "2027-01-01T00:00:00.000Z",
    state: {
      ...structuredClone(local),
      updatedAt: "2027-01-01T00:00:00.000Z",
      sync: { lastSuccessfulSync: "2027-01-01T00:00:00.000Z", fileId: "remote-file", connected: true, deleted: {}, deviceId: "remote" },
      settings: { name: "Saved Name", registration: "Saved Registration", theme: "dark" },
      tasks: { task1: true },
      taskEvents: [{ taskId: "task1", completed: true, at: "2027-01-01T00:00:00.000Z" }],
      activeMilestone: "m2",
      timer: { running: true, startedAt: 123, accumulatedMs: 45 },
      diary: [{ id: "remote-diary", updatedAt: "2027-01-01T00:00:00.000Z" }]
    }
  };
  const merged = mergeSyncStates(local, remote);
  assert.equal(merged.settings.name, "Saved Name");
  assert.equal(merged.settings.registration, "Saved Registration");
  assert.equal(merged.settings.theme, "dark");
  assert.equal(merged.tasks.task1, true);
  assert.equal(merged.activeMilestone, "m2");
  assert.equal(merged.timer.running, true);
  assert.deepEqual(merged.diary.map(entry => entry.id).sort(), ["local-diary", "remote-diary"]);
});

test("fileId already set does not make a new device appear synced", () => {
  const local = {
    revision: 1,
    updatedAt: "2027-01-05T00:00:00.000Z",
    sync: { lastSuccessfulSync: null, fileId: "local-file", connected: true, deleted: {}, deviceId: "local" },
    settingsChangedAt: {},
    settings: { name: "", registration: "", theme: "light" },
    tasks: { task1: false },
    taskEvents: [],
    completionHistory: [],
    completions: {},
    diary: [],
    resources: [],
    timeEntries: [],
    activeMilestone: "m1",
    timer: { running: false, startedAt: null, accumulatedMs: 0 }
  };
  const remote = {
    format: "my-project-sync",
    revision: 2,
    updatedAt: "2027-01-01T00:00:00.000Z",
    state: {
      ...structuredClone(local),
      updatedAt: "2027-01-01T00:00:00.000Z",
      sync: { lastSuccessfulSync: "2027-01-01T00:00:00.000Z", fileId: "remote-file", connected: true, deleted: {}, deviceId: "remote" },
      settings: { name: "Remote Name", registration: "Remote Registration", theme: "dark" },
      tasks: { task1: true },
      activeMilestone: "m2",
      timer: { running: true, startedAt: 123, accumulatedMs: 45 }
    }
  };
  const merged = mergeSyncStates(local, remote);
  assert.equal(merged.settings.name, "Remote Name");
  assert.equal(merged.settings.registration, "Remote Registration");
  assert.equal(merged.settings.theme, "dark");
  assert.equal(merged.tasks.task1, true);
  assert.equal(merged.activeMilestone, "m2");
  assert.equal(merged.timer.running, true);
});

test("cleared device remote settings win without replacing local research data", () => {
  const local = {
    revision: 0,
    updatedAt: "2027-01-05T00:00:00.000Z",
    sync: { lastSuccessfulSync: null, fileId: null, connected: false, deleted: {}, deviceId: "local" },
    settingsChangedAt: {},
    settings: { name: "", registration: "", theme: "light" },
    tasks: {}, taskEvents: [], completionHistory: [], completions: {},
    diary: [], resources: [], timeEntries: [], activeMilestone: "m1",
    timer: { running: false, startedAt: null, accumulatedMs: 0 }
  };
  const remote = {
    format: "my-project-sync",
    revision: 2,
    updatedAt: "2027-01-01T00:00:00.000Z",
    state: {
      ...structuredClone(local),
      updatedAt: "2027-01-01T00:00:00.000Z",
      sync: { lastSuccessfulSync: "2027-01-01T00:00:00.000Z", fileId: "remote-file", connected: true, deleted: {}, deviceId: "remote" },
      settings: { name: "Remote Name", registration: "Remote Registration", theme: "dark" },
      diary: [{ id: "remote-diary", updatedAt: "2027-01-01T00:00:00.000Z" }]
    }
  };
  const merged = mergeSyncStates(local, remote);
  assert.equal(merged.settings.name, "Remote Name");
  assert.equal(merged.settings.registration, "Remote Registration");
  assert.equal(merged.diary[0].id, "remote-diary");
});

test("synced devices merge different settings edits by field timestamp", () => {
  const local = {
    revision: 2,
    updatedAt: "2027-01-04T00:00:00.000Z",
    sync: { lastSuccessfulSync: "2027-01-01T00:00:00.000Z", fileId: "local-file", connected: true, deleted: {}, deviceId: "local" },
    settingsChangedAt: {
      name: "2027-01-04T00:00:00.000Z",
      theme: "2027-01-04T00:00:00.000Z",
      accent: "2027-01-02T00:00:00.000Z"
    },
    settings: { name: "Local Name", registration: "", theme: "light", accent: "#3157D5" },
    tasks: {}, taskEvents: [], completionHistory: [], completions: {},
    diary: [], resources: [], timeEntries: [], activeMilestone: "m1",
    timer: { running: false, startedAt: null, accumulatedMs: 0 }
  };
  const remote = {
    format: "my-project-sync",
    revision: 3,
    updatedAt: "2027-01-03T00:00:00.000Z",
    state: {
      ...structuredClone(local),
      updatedAt: "2027-01-03T00:00:00.000Z",
      sync: { lastSuccessfulSync: "2027-01-01T00:00:00.000Z", fileId: "remote-file", connected: true, deleted: {}, deviceId: "remote" },
      settingsChangedAt: {
        registration: "2027-01-03T00:00:00.000Z",
        accent: "2027-01-03T00:00:00.000Z"
      },
      settings: { name: "Remote Name", registration: "Remote Registration", theme: "dark", accent: "#D94B55" }
    }
  };
  const merged = mergeSyncStates(local, remote);
  assert.equal(merged.settings.name, "Local Name");
  assert.equal(merged.settings.registration, "Remote Registration");
  assert.equal(merged.settings.theme, "light");
  assert.equal(merged.settings.accent, "#D94B55");
});

test("drive summary contains readable complete application data", () => {
  const roadmap = [{
    id: "m1", title: "Milestone", subtasks: [{ id: "s1", title: "Subtask", tasks: [{ id: "m1-s1-t1", label: "Task" }] }]
  }];
  const tasks = [{ id: "m1-s1-t1", label: "Task", milestoneId: "m1", subtaskId: "s1" }];
  const state = {
    settings: { name: "Name", registration: "Reg", theme: "dark", accent: "#3157D5", startDate: "2027-01-01", deadline: "2027-03-31", extensionStart: "2027-04-01", extensionEnd: "2027-04-07", allocation: 14, reminderEnabled: true, reminderTime: "18:00", sidebarCollapsed: true, geminiModel: "gemini-helium", qwenUrl: "https://qwen", chatgptUrl: "https://chat", geminiUrl: "https://gemini" },
    tasks: { "m1-s1-t1": true },
    taskEvents: [{ taskId: "m1-s1-t1", completed: true, at: "2027-01-02T00:00:00.000Z" }],
    completions: {},
    completionHistory: [],
    diary: [{ id: "diary", studied: "all" }],
    resources: [{ id: "resource", title: "all", notes: "all" }],
    timeEntries: [{ id: "time", minutes: 30 }],
    timer: { running: false, startedAt: null, accumulatedMs: 0 }
  };
  const summary = buildDriveSummary(state, roadmap, tasks);
  assert.equal(summary.profile.name, "Name");
  assert.equal(summary.appearance.accentName, "Cobalt");
  assert.equal(summary.settings.geminiModel, "gemini-helium");
  assert.equal(summary.tasks[0].completed, true);
  assert.equal(summary.tasks[0].completedAt, "2027-01-02T00:00:00.000Z");
  assert.deepEqual(summary.diary, state.diary);
  assert.deepEqual(summary.resources, state.resources);
  assert.deepEqual(summary.timeEntries, state.timeEntries);
  assert.deepEqual(summary.timer, state.timer);
});
