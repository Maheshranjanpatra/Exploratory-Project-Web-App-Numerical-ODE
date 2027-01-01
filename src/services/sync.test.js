import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeSyncState,
  recoverInterruptedSync,
  touchSyncState,
  markDeleted,
  buildSyncEnvelope,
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
});
