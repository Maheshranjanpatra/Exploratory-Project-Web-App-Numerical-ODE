import { ROADMAP, TASKS } from "./data/roadmap.js";
import { calculateSchedule } from "./services/schedule.js";
import {
  getGoogleDriveAccessToken, getGoogleDriveAccount, disconnectGoogleDrive,
  ensureDedicatedFolder, findSyncFile, downloadSyncFile, uploadSyncFile
} from "./services/google-drive.js";
import {
  normalizeSyncState, recoverInterruptedSync, touchSyncState, markDeleted, markSettingsChanged,
  buildSyncEnvelope, buildDriveSummary, mergeSyncStates
} from "./services/sync.js";
import { analyzeResourceUrl, testGeminiConnection } from "./services/gemini.js";
import "./styles.css";

const DB_NAME = "my-project-research-tracker";
const DB_VERSION = 1;
const STORE = "application";
const dayKey = value => {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
const TODAY = () => dayKey(new Date());
const daysUntil = value => {
  const target = new Date(`${dayKey(value)}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86400000);
};
const MOTIVATION = [
  "Small, consistent steps build the strongest understanding.",
  "A careful question is already progress.",
  "Make the next idea precise, then build from there.",
  "Understanding grows each time you return to a difficult idea.",
  "Good mathematics rewards patience and curiosity.",
  "One clear derivation is worth a page of hurried work.",
  "Progress is the sum of questions you have learned to answer."
];
const ICONS = {
  dashboard: '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="5" rx="2"/><rect x="13" y="10" width="8" height="11" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/>',
  milestones: '<path d="M5 21V3"/><rect x="5" y="3" width="14" height="10"/><rect x="5" y="3" width="7" height="5" fill="currentColor" stroke="none"/><rect x="12" y="8" width="7" height="5" fill="currentColor" stroke="none"/>',
  reports: '<path d="M4 19V5m0 14h17"/><path d="m7 15 4-4 3 2 6-7"/>',
  resources: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M3 11h18M9 7v4"/>',
  tasks: '<circle cx="6" cy="6" r="2" fill="currentColor" stroke="none"/><path d="M11 6h9"/><circle cx="6" cy="12" r="2"/><path d="M11 12h7"/><circle cx="6" cy="18" r="2"/><path d="M11 18h9"/>',
  diary: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 3v18"/><rect x="15" y="9" width="5" height="6" rx="1"/><circle cx="17.5" cy="11.5" r="1"/><path d="M17.5 12.5V14"/>',
  settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/><circle cx="7.5" cy="13.5" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="13.5" r="1" fill="currentColor" stroke="none"/><circle cx="16.5" cy="13.5" r="1" fill="currentColor" stroke="none"/><circle cx="7.5" cy="17.5" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="17.5" r="1" fill="currentColor" stroke="none"/><circle cx="16.5" cy="17.5" r="1" fill="currentColor" stroke="none"/>',
  clock: '<circle cx="12" cy="13.5" r="7"/><path d="M10 3.5h4M12 3.5v3M17.5 9 19 7.5M12 13.5v-4"/><circle cx="12" cy="13.5" r="1" fill="currentColor" stroke="none"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M5.6 18.4l1.6-1.6M16.8 7.2l1.6-1.6"/>',
  moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z"/><path d="M18 3v3m-1.5-1.5h3M21 9v2m-1 1h2"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  collapse: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16m5-5 3-3-3-3"/>',
  expand: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16m5-10-3 3 3 3"/>',
  error: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 4h.01"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  chevronLeft: '<path d="m15 18-6-6 6-6"/>',
  chevronRight: '<path d="m9 18 6-6-6-6"/>',
  close: '<path d="m18 6-12 12M6 6l12 12"/>',
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  pin: '<path d="M16 3 21 8l-4 1-4 4 1 4-2 2-3-6-6-3 2-2 4 1 4-4z"/><path d="m9 15-5 5"/>',
  check: '<path d="m5 12 4 4L19 6"/>'
};
const navItems = [
  ["dashboard", "Dashboard"], ["milestones", "Milestones"], ["tasks", "Tasks"],
  ["resources", "Resources"], ["reports", "Reports"]
];
const bottomNavItems = [
  ["dashboard", "Dashboard"], ["resources", "Resources"], ["tasks", "Tasks"], ["diary", "Diary"]
];
const defaults = {
  version: 1,
  revision: 0,
  updatedAt: new Date().toISOString(),
  sync: {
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
    stage: "",
    attemptedAt: null,
    failedAt: null,
    syncing: false,
    queued: false,
    pendingConflict: null,
    deleted: {},
    deviceId: null
  },
  settingsChangedAt: {},
  tasks: Object.fromEntries(TASKS.map(task => [task.id, false])),
  activeMilestone: "m1",
  completions: {},
  completionHistory: [],
  taskEvents: [],
  diary: [],
  timeEntries: [],
  timer: { running: false, startedAt: null, accumulatedMs: 0 },
  resources: [],
  settings: {
    name: "", registration: "", theme: "light", accent: "#3157D5",
    startDate: "2027-01-01", deadline: "2027-03-31",
    extensionStart: "2027-04-01", extensionEnd: "2027-04-07", allocation: 14,
    qwenUrl: import.meta.env.VITE_QWEN_PROJECT_URL || "",
    chatgptUrl: import.meta.env.VITE_CHATGPT_PROJECT_URL || "",
    geminiUrl: import.meta.env.VITE_GEMINI_PROJECT_URL || "",
    geminiModel: "",
    reminderEnabled: false, reminderTime: "18:00", sidebarCollapsed: false
  }

};

let state = structuredClone(defaults);
let page = "dashboard";
let expandedMilestone = null;
const collapsedSubtasks = new Set();
let diaryView = "timeline";
let diaryMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let editingDiary = null;
let diaryDate = null;
let editingResource = null;
let resourceQuery = "";
let resourceType = "all";
let drawerOpen = false;
let persistTimer;
let pageTransitionTimer;
let pageEntranceEnabled = false;
let dashboardEntrancePlayed = false;
let accentTransitionTimer;
let completionCelebration = null;
let celebrationCanvas = null;
let celebrationContext = null;
let celebrationFrame = 0;
let celebrationEndTimer = 0;
let celebrationSkipTimer = 0;
let celebrationParticles = [];
let celebrationOverlay = null;
let celebrationCard = null;
let celebrationMode = "task";
let celebrationTaskName = "";
let syncRunning = false;
let geminiTestResult = null;
let geminiCatalogue = [
  ["gemini-helium", "Gemini Helium"],
  ["gemini-4-hydrogen", "Gemini 4 Hydrogen"],
  ["gemini-3.8-flash", "Gemini 3.8 Flash"],
  ["gemini-3.6-flash", "Gemini 3.6 Flash"],
  ["gemini-3.5-flash-lite", "Gemini 3.5 Flash-Lite"]
];
let geminiStatus = null;

function countUp(node, target, duration = 650) {
  const start = performance.now();
  const tick = now => {
    const progress = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    node.textContent = String(Math.round(target * eased));
    if (progress < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function playDashboardEntrance() {
  if (dashboardEntrancePlayed) return;
  dashboardEntrancePlayed = true;
  document.querySelectorAll("[data-count-up]").forEach(node => node.textContent = "0");
  document.querySelectorAll("[data-fill]").forEach(node => {
    if (node.classList.contains("circle-progress")) node.style.setProperty("--progress", "0");
    else node.style.width = "0";
  });
  document.querySelectorAll("[data-count-up]").forEach(node =>
    countUp(node, Number(node.dataset.countUp))
  );
  document.querySelectorAll("[data-fill]").forEach(node => {
    requestAnimationFrame(() => {
      if (node.classList.contains("circle-progress")) node.style.setProperty("--progress", node.dataset.fill);
      else node.style.width = node.dataset.fill;
    });
  });
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function loadState() {
  const db = await openDatabase();
  const stored = await new Promise((resolve, reject) => {
    const request = db.transaction(STORE).objectStore(STORE).get("state");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  db.close();
  if (stored) {
    state = {
      ...structuredClone(defaults), ...stored,
      settings: { ...defaults.settings, ...(stored.settings || {}) },
      tasks: { ...defaults.tasks, ...(stored.tasks || {}) }
    };
  }
  normalizeSyncState(state);
  if (recoverInterruptedSync(state)) persist({ touch: false });
  if (!["#3157D5","#6557C8","#239E9A","#D94B55"].includes(state.settings.accent.toUpperCase())) {
    state.settings.accent = defaults.settings.accent;
  } else {
    state.settings.accent = state.settings.accent.toUpperCase();
  }
  if (!state.sync.deviceId) {
    state.sync.deviceId = crypto.randomUUID();
  }
  if (typeof state.settings.geminiModel !== "string") state.settings.geminiModel = "";
}

async function persist({ touch = true } = {}) {
  clearTimeout(persistTimer);
  if (touch) touchSyncState(state);
  persistTimer = setTimeout(async () => {
    try {
      const db = await openDatabase();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).put(state, "state");
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    } catch (error) {
      toast(`Could not save your data: ${error.message}`, "error", { label: "Retry save", run: persist });
    }
  }, 80);
}

async function syncNow() {
  if (syncRunning) return { duplicate: true };
  syncRunning = true;
  state.sync.syncing = true;
  state.sync.status = "syncing";
  state.sync.stage = "Waiting for Google authorization";
  state.sync.attemptedAt = new Date().toISOString();
  state.sync.lastError = null;
  persist({ touch: false });
  render();
  const overallController = new AbortController();
  const overallTimer = setTimeout(() => overallController.abort(), 180_000);
  const setStage = (status, stage) => {
    state.sync.status = status;
    state.sync.stage = stage;
    render();
  };
  try {
    if (!navigator.onLine) {
      state.sync.status = "queued";
      state.sync.queued = true;
      state.sync.lastError = null;
      persist({ touch: false });
      return { queued: true };
    }
    setStage("authorizing", "Waiting for Google authorization");
    const tokenRequest = getGoogleDriveAccessToken({ signal: overallController.signal });
    const token = await tokenRequest;
    setStage("syncing", "Retrieving Google account");
    const account = await getGoogleDriveAccount(token, { signal: overallController.signal });
    if (account?.email) state.sync.accountEmail = account.email;
    if (account?.name) state.sync.accountName = account.name;
    setStage("syncing", "Checking Research Tracker folder");
    const folder = state.sync.folderId
      ? { id: state.sync.folderId, name: state.sync.folderName || "Research Tracker", webViewLink: state.sync.folderUrl }
      : await ensureDedicatedFolder(token, { signal: overallController.signal });
    state.sync.folderId = folder.id;
    state.sync.folderName = folder.name || "Research Tracker";
    state.sync.folderUrl = folder.webViewLink || `https://drive.google.com/drive/folders/${folder.id}`;
    state.sync.connected = true;

    setStage("syncing", "Looking for existing backup");
    let remoteFile = await findSyncFile(token, folder.id, { signal: overallController.signal });
    let remoteEnvelope = null;
    if (remoteFile) {
      state.sync.fileId = remoteFile.id;
      setStage("syncing", "Downloading existing backup");
      remoteEnvelope = await downloadSyncFile(token, remoteFile, { signal: overallController.signal });
    }

    if (remoteEnvelope?.format === "my-project-sync" && remoteEnvelope.state) {
      setStage("syncing", "Merging data");
      state = mergeSyncStates(state, remoteEnvelope);
      normalizeSyncState(state);
      state.sync.connected = true;
      state.sync.accountEmail = state.sync.accountEmail;
      state.sync.folderId = folder.id;
      state.sync.folderName = folder.name || "Research Tracker";
      state.sync.folderUrl = folder.webViewLink || `https://drive.google.com/drive/folders/${folder.id}`;
      state.sync.fileId = remoteFile.id;
    } else if (remoteFile) {
      throw new Error("The remote Google Drive backup is not a valid My Project synchronization file.");
    }

    setStage("syncing", "Looking for existing backup");
    const latestFile = await findSyncFile(token, folder.id, { signal: overallController.signal });
    const changed = remoteFile
      ? !latestFile || latestFile.id !== remoteFile.id || latestFile.modifiedTime !== remoteFile.modifiedTime
      : Boolean(latestFile);
    if (changed) {
      if (remoteFile && !latestFile) throw new Error("The remote Google Drive backup changed during synchronization. Please try again.");
      setStage("syncing", "Downloading existing backup");
      const latestEnvelope = await downloadSyncFile(token, latestFile, { signal: overallController.signal });
      if (latestEnvelope?.format === "my-project-sync" && latestEnvelope.state) {
        state = mergeSyncStates(state, latestEnvelope);
        normalizeSyncState(state);
        state.sync.connected = true;
        state.sync.folderId = folder.id;
        state.sync.folderName = folder.name || "Research Tracker";
        state.sync.folderUrl = folder.webViewLink || `https://drive.google.com/drive/folders/${folder.id}`;
        state.sync.fileId = latestFile.id;
      } else {
        throw new Error("The remote Google Drive backup changed and is no longer valid.");
      }
      remoteFile = latestFile;
    }
    setStage("syncing", "Uploading backup");
    const summary = buildDriveSummary(state, ROADMAP, TASKS);
    const envelope = buildSyncEnvelope(state, state.sync.deviceId, summary);
    const uploaded = await uploadSyncFile(token, folder.id, envelope, remoteFile, { signal: overallController.signal });
    state.sync.fileId = uploaded.id;
    state.sync.lastSuccessfulSync = new Date().toISOString();
    state.sync.status = "synced";
    state.sync.stage = "Synchronization complete";
    state.sync.failedAt = null;
    state.sync.lastError = null;
    state.sync.queued = false;
    state.sync.syncing = false;
    persist({ touch: false });
    toast("Google Drive synchronization complete.", "celebration");
    return { success: true };
  } catch (error) {
    if (overallController.signal.aborted) {
      error.message = `Synchronization deadline exceeded during: ${state.sync.stage || "synchronization"}`;
    }
    state.sync.status = "failed";
    state.sync.failedAt = new Date().toISOString();
    state.sync.lastError = error.message;
    state.sync.stage = `Failed during: ${state.sync.stage || "synchronization"}`;
    state.sync.queued = false;
    state.sync.syncing = false;
    persist({ touch: false });
    toast(`Google Drive sync failed: ${error.message}`, "error");
    return { success: false, error: error.message };
  } finally {
    clearTimeout(overallTimer);
    syncRunning = false;
    state.sync.syncing = false;
    if (state.sync.status === "syncing") state.sync.status = "failed";
    render();
  }
}

async function removeGoogleDriveConnection() {
  try {
    disconnectGoogleDrive();
    state.sync.connected = false;
    state.sync.accountEmail = null;
    state.sync.accountName = null;
    state.sync.folderId = null;
    state.sync.folderName = null;
    state.sync.folderUrl = null;
    state.sync.fileId = null;
    state.sync.queued = false;
    state.sync.lastError = null;
    persist({ touch: false });
    toast("Google Drive disconnected. Local research data was kept.");
  } catch (error) {
    toast(error.message, "error");
  }
}

const icon = (name, className = "") =>
  `<svg class="icon ${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;
let researchLogoSequence = 0;
let logoDrawStarted = false;
let researchLogoMarkup = "";
const researchLogo = () => {
  if (logoDrawStarted) return researchLogoMarkup.replace('class="brand-mark"', 'class="brand-mark logo-drawn"');
  logoDrawStarted = true;
  const id = `research-logo-${++researchLogoSequence}`;
  researchLogoMarkup = `<svg class="brand-mark" viewBox="0 0 400 400" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="${id}-frame" x1="52" y1="42" x2="351" y2="360" gradientUnits="userSpaceOnUse">
        <stop style="stop-color:color-mix(in oklch,var(--accent) 35%,#101827)"/>
        <stop offset=".52" style="stop-color:#192337"/><stop offset="1" style="stop-color:#121a2b"/>
      </linearGradient>
      <linearGradient id="${id}-mark" x1="96" y1="120" x2="306" y2="284" gradientUnits="userSpaceOnUse">
        <stop style="stop-color:var(--accent-ink)"/><stop offset=".35" style="stop-color:var(--accent)"/>
        <stop offset=".68" style="stop-color:var(--indigo)"/><stop offset="1" style="stop-color:var(--violet)"/>
      </linearGradient>
      <radialGradient id="${id}-aura" cx="0" cy="0" r="1" gradientTransform="matrix(0 193 -193 0 200 198)" gradientUnits="userSpaceOnUse">
        <stop style="stop-color:var(--accent)" stop-opacity=".24"/><stop offset="1" style="stop-color:var(--accent)" stop-opacity="0"/>
      </radialGradient>
      <filter id="${id}-glow" x="48" y="71" width="304" height="270" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse">
        <feGaussianBlur stdDeviation="9"/>
      </filter>
      <clipPath id="${id}-clip"><rect x="18" y="18" width="364" height="364" rx="92"/></clipPath>
    </defs>
    <g clip-path="url(#${id}-clip)">
      <rect x="18" y="18" width="364" height="364" rx="92" fill="url(#${id}-frame)"/>
      <rect x="18" y="18" width="364" height="364" fill="url(#${id}-aura)"/>
      <g stroke="#91acd8" stroke-opacity=".13"><path d="M92 310V92h216v218H92Z"/><path d="M146 92v218m108-218v218M92 146h216M92 254h216"/></g>
      <path class="logo-curve" d="M95 290V139c0-17 22-24 32-10l54 77c9 13 29 13 38 0l54-77c10-14 32-7 32 10v151" stroke="url(#${id}-mark)" stroke-linecap="round" stroke-linejoin="round" stroke-width="15"/>
      <path d="M83 253c38 0 47-23 67-23 21 0 23 19 43 19 25 0 34-48 59-48 19 0 29 15 65 15" stroke="var(--mint)" stroke-linecap="round" stroke-opacity=".88" stroke-width="4"/>
      <path d="M83 253c38 0 47-23 67-23 21 0 23 19 43 19 25 0 34-48 59-48 19 0 29 15 65 15" stroke="url(#${id}-mark)" stroke-linecap="round" stroke-width="7" filter="url(#${id}-glow)" opacity=".8"/>
      <circle class="logo-dot" cx="150" cy="230" r="5" fill="var(--mint)"/><circle class="logo-dot" cx="252" cy="201" r="5" fill="var(--accent)"/><circle class="logo-dot" cx="317" cy="216" r="5" fill="var(--violet)"/>
      <circle cx="200" cy="200" r="144" stroke="#91acd8" stroke-opacity=".1"/>
    </g>
    <rect x="18.75" y="18.75" width="362.5" height="362.5" rx="91.25" stroke="#8ba7df" stroke-opacity=".42" stroke-width="1.5"/>
  </svg>`;
  return researchLogoMarkup;
};
const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[char]));
const dateLabel = value => value ? new Date(`${value}T12:00:00`).toLocaleDateString(undefined, {
  month: "short", day: "numeric", year: "numeric"
}) : "Not set";
const timestampLabel = value => new Date(value).toLocaleString(undefined, {
  dateStyle: "medium", timeStyle: "short"
});
const allDone = milestone => milestone.subtasks.every(subtask =>
  subtask.tasks.every(task => state.tasks[task.id])
);
const milestoneTasks = milestone => milestone.subtasks.flatMap(subtask => subtask.tasks);
const doneCount = tasks => tasks.filter(task => state.tasks[task.id]).length;
const pct = (done, total) => total ? Math.round((done / total) * 100) : 0;
const active = () => ROADMAP.find(item => item.id === state.activeMilestone) || ROADMAP[0];
const totalDone = () => TASKS.filter(task => state.tasks[task.id]).length;
const fmtHours = ms => `${Math.floor(ms / 3600000)}h ${Math.floor((ms % 3600000) / 60000)}m`;

function elapsedTimer() {
  return state.timer.accumulatedMs + (state.timer.running && state.timer.startedAt
    ? Date.now() - state.timer.startedAt : 0);
}

function schedulePlan() {
  return calculateSchedule(ROADMAP, state.settings, state.completions);
}

function saveMilestoneCompletion(milestone) {
  const original = state.completionHistory.find(item => item.milestoneId === milestone.id && item.completedAt);
  if (original) {
    const { milestoneId, reopenedAt, ...record } = original;
    const schedule = schedulePlan().find(item => item.milestone.id === milestone.id);
    state.completions[milestone.id] = {
      ...record,
      allocatedDays: record.allocatedDays || schedule.allocation,
      actualDays: record.actualDays || Math.max(1, daysUntil(record.completedAt) * -1 + daysUntil(schedule.start) + 1),
      startDate: record.startDate || dayKey(schedule.start),
      plannedDue: record.plannedDue || dayKey(schedule.due)
    };
  } else {
    const completedAt = new Date().toISOString();
    const schedule = schedulePlan().find(item => item.milestone.id === milestone.id);
    state.completions[milestone.id] = {
      completedAt,
      allocatedDays: schedule.allocation,
      actualDays: Math.max(1, 1 - daysUntil(schedule.start)),
      startDate: dayKey(schedule.start),
      plannedDue: dayKey(schedule.due)
    };
    state.completionHistory.push({ milestoneId: milestone.id, ...state.completions[milestone.id] });
  }
  completionCelebration = milestone.id;
  persist();
}

function ensureCelebrationElements() {
  if (!celebrationCanvas) {
    celebrationCanvas = document.createElement("canvas");
    celebrationCanvas.id = "celebration-canvas";
    celebrationCanvas.setAttribute("aria-hidden", "true");
    celebrationCanvas.setAttribute("popover", "manual");
    document.body.append(celebrationCanvas);
    celebrationContext = celebrationCanvas.getContext("2d");
    celebrationOverlay = document.createElement("div");
    celebrationOverlay.className = "celebration-overlay";
    celebrationOverlay.setAttribute("popover", "manual");
    celebrationOverlay.innerHTML = `<div class="celebration-card" role="status" aria-live="polite"><span class="celebration-tick"><svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><circle cx="32" cy="32" r="27"/><path d="m20 32 8 8 17-18"/></svg></span><p>Congratulations</p><b></b></div>`;
    document.body.append(celebrationOverlay);
    celebrationCard = celebrationOverlay.querySelector(".celebration-card");
  }
}

function resizeCelebrationCanvas() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  celebrationCanvas.width = Math.round(window.innerWidth * dpr);
  celebrationCanvas.height = Math.round(window.innerHeight * dpr);
  celebrationCanvas.style.width = `${window.innerWidth}px`;
  celebrationCanvas.style.height = `${window.innerHeight}px`;
  celebrationContext.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function celebrationColor() {
  return getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#3157D5";
}

function addBurst(x, y, count, mode) {
  const colors = [celebrationColor(), "#FFFFFF", "#FFD166", "#06D6A0", "#EF476F", "#4CC9F0", "#8B5CF6"];
  const total = matchMedia("(max-width: 760px)").matches ? Math.round(count * .55) : count;
  for (let i = 0; i < total; i += 1) {
    const angle = Math.PI * 2 * i / total + Math.random() * .25;
    const speed = (mode === "milestone" ? 7 : mode === "subtask" ? 5.5 : 4.2) * (0.55 + Math.random() * .7);
    celebrationParticles.push({
      kind: "burst", x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      gravity: .08, life: 1, decay: .012 + Math.random() * .012,
      size: 2 + Math.random() * 4, color: colors[Math.floor(Math.random() * colors.length)],
      rotation: Math.random() * Math.PI, spin: (Math.random() - .5) * .18,
      sparkle: Math.random() > .45
    });
  }
}

function addConfetti(count) {
  const colors = [celebrationColor(), "#FFFFFF", "#FFD166", "#06D6A0", "#EF476F", "#4CC9F0", "#8B5CF6"];
  const total = matchMedia("(max-width: 760px)").matches ? Math.round(count * .55) : count;
  for (let i = 0; i < total; i += 1) {
    celebrationParticles.push({
      kind: "confetti", x: Math.random() * window.innerWidth, y: -20 - Math.random() * window.innerHeight * .25,
      vx: (Math.random() - .5) * 1.6, vy: 2 + Math.random() * 2.8,
      gravity: .025, life: 1, decay: .004,
      size: 4 + Math.random() * 6, color: colors[Math.floor(Math.random() * colors.length)],
      rotation: Math.random() * Math.PI, spin: (Math.random() - .5) * .12
    });
  }
}

function drawCelebration() {
  celebrationContext.clearRect(0, 0, window.innerWidth, window.innerHeight);
  for (const particle of celebrationParticles) {
    particle.x += particle.vx;
    particle.y += particle.vy;
    particle.vy += particle.gravity;
    particle.rotation += particle.spin;
    particle.life -= particle.decay;
    celebrationContext.save();
    celebrationContext.globalAlpha = Math.max(0, particle.life);
    celebrationContext.translate(particle.x, particle.y);
    celebrationContext.rotate(particle.rotation);
    celebrationContext.fillStyle = particle.color;
    if (particle.kind === "confetti") celebrationContext.fillRect(-particle.size / 2, -particle.size / 3, particle.size, particle.size * .55);
    else if (particle.sparkle) {
      celebrationContext.beginPath();
      for (let point = 0; point < 8; point += 1) {
        const radius = point % 2 ? particle.size * .35 : particle.size * 1.35;
        const angle = point * Math.PI / 4;
        const x = Math.cos(angle) * radius;
        const y = Math.sin(angle) * radius;
        if (point === 0) celebrationContext.moveTo(x, y);
        else celebrationContext.lineTo(x, y);
      }
      celebrationContext.closePath();
      celebrationContext.fill();
    }
    else {
      celebrationContext.beginPath();
      celebrationContext.arc(0, 0, particle.size, 0, Math.PI * 2);
      celebrationContext.fill();
    }
    celebrationContext.restore();
  }
  celebrationParticles = celebrationParticles.filter(particle => particle.life > 0 && particle.y < window.innerHeight + 40);
  if (celebrationParticles.length) celebrationFrame = requestAnimationFrame(drawCelebration);
  else celebrationFrame = 0;
}

function skipCelebration() {
  clearTimeout(celebrationEndTimer);
  clearTimeout(celebrationSkipTimer);
  cancelAnimationFrame(celebrationFrame);
  celebrationFrame = 0;
  celebrationParticles = [];
  celebrationContext?.clearRect(0, 0, window.innerWidth, window.innerHeight);
  celebrationOverlay?.classList.remove("show");
  celebrationCanvas?.classList.remove("show");
  if (celebrationOverlay?.matches(":popover-open")) celebrationOverlay.hidePopover();
  if (celebrationCanvas?.matches(":popover-open")) celebrationCanvas.hidePopover();
}

function startCelebration(name, mode = "task") {
  ensureCelebrationElements();
  clearTimeout(celebrationEndTimer);
  clearTimeout(celebrationSkipTimer);
  cancelAnimationFrame(celebrationFrame);
  celebrationParticles = [];
  celebrationMode = mode;
  celebrationTaskName = name;
  resizeCelebrationCanvas();
  celebrationCard.querySelector("b").textContent = name;
  celebrationOverlay.classList.remove("show");
  celebrationCanvas.classList.remove("show");
  void celebrationOverlay.offsetWidth;
  if (celebrationCanvas.matches(":popover-open")) celebrationCanvas.hidePopover();
  if (celebrationOverlay.matches(":popover-open")) celebrationOverlay.hidePopover();
  celebrationOverlay.classList.add("show");
  celebrationCanvas.classList.add("show");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!reduced) celebrationCanvas.showPopover();
  celebrationOverlay.showPopover();
  if (!reduced) {
    const burstCount = mode === "milestone" ? 95 : mode === "subtask" ? 72 : 48;
    const points = mode === "milestone" ? [[.18,.28],[.82,.28],[.5,.18],[.3,.72],[.72,.72]] :
      mode === "subtask" ? [[.25,.28],[.75,.28],[.5,.22],[.35,.72],[.68,.72]] :
      [[.22,.35],[.78,.35],[.5,.22]];
    points.forEach(([x, y]) => addBurst(x * window.innerWidth, y * window.innerHeight, burstCount / points.length, mode));
    celebrationSkipTimer = setTimeout(() =>
      addConfetti(mode === "milestone" ? 130 : mode === "subtask" ? 95 : 65), 650);
    celebrationFrame = requestAnimationFrame(drawCelebration);
  }
  celebrationEndTimer = setTimeout(skipCelebration, 2500);
}

function weekNumber() {
  const start = new Date(`${state.settings.startDate}T00:00:00`);
  const today = new Date();
  start.setHours(0, 0, 0, 0);
  today.setHours(0, 0, 0, 0);
  return Math.max(1, Math.floor((today - start) / 604800000) + 1);
}

function scheduleStatus(milestone = active()) {
  const record = schedulePlan().find(item => item.milestone.id === milestone.id);
  if (record?.completion) return record.used <= record.allocation ? "Completed on time" : "Completed late";
  if (!record) return "Not started";
  if (daysUntil(record.start) > 0) return "Not started";
  if (daysUntil(record.due) < 0) return "Behind schedule";
  const tasks = milestoneTasks(milestone);
  const expected = Math.min(1, -daysUntil(record.start) / Math.max(1, record.allocation));
  const actual = tasks.length ? doneCount(tasks) / tasks.length : 0;
  if (actual > expected + 0.12) return "Ahead of schedule";
  if (actual + 0.12 < expected) return "Behind schedule";
  return "On schedule";
}

function dayMessage() {
  const [year, month, day] = TODAY().split("-").map(Number);
  const dayNumber = Math.floor(Date.UTC(year, month - 1, day) / 86400000);
  return MOTIVATION[dayNumber % MOTIVATION.length];
}

const toastQueue = [];
let visibleToastCount = 0;
let toastSequence = 0;
const toastInstances = new Set();
let toastVisibilityBound = false;

function bindToastVisibility() {
  if (toastVisibilityBound) return;
  toastVisibilityBound = true;
  document.addEventListener("visibilitychange", () => {
    for (const instance of toastInstances) {
      if (document.hidden) instance.pause();
      else instance.resume();
    }
  });
}

function toast(message, type = "success", recovery = null) {
  const allowedTypes = new Set(["success", "error", "info", "warning", "celebration", "loading"]);
  const entry = {
    id: ++toastSequence,
    message,
    type: allowedTypes.has(type) ? type : "success",
    recovery,
    handle: null,
    handleReady: null,
    pendingUpdate: null
  };
  entry.handle = {
    success: message => {
      if (entry.handleReady) entry.handleReady.success(message);
      else entry.pendingUpdate = { type: "success", message };
    },
    error: message => {
      if (entry.handleReady) entry.handleReady.error(message);
      else entry.pendingUpdate = { type: "error", message };
    },
    dismiss: () => {
      if (entry.handleReady) entry.handleReady.dismiss();
      else entry.pendingUpdate = { type: "dismiss" };
    }
  };
  const show = currentEntry => {
    let stack = document.querySelector("#toasts");
    if (!stack) {
      stack = Object.assign(document.createElement("div"), { id: "toasts", className: "toast-stack" });
      stack.setAttribute("aria-live", "polite");
      document.body.append(stack);
    }
    const titleMap = {
      success: "SUCCESS", error: "ERROR", info: "INFORMATION",
      warning: "WARNING", celebration: "CELEBRATION", loading: "WORKING"
    };
    const toastIconSvg = {
      success: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m8 12 2.7 2.7L16.5 9"/></svg>',
      error: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 4h.01"/></svg>',
      info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/></svg>',
      warning: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 2.8 20h18.4L12 3Z"/><path d="M12 9v5m0 3h.01"/></svg>',
      celebration: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 2.1 5.1L20 10l-4.5 3.8L16.8 20 12 16.8 7.2 20l1.3-6.2L4 10l5.9-1.9L12 3Z"/></svg>',
      loading: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 3a9 9 0 1 1-8.2 5.2"/><path d="M3 3v5h5"/></svg>'
    };
    const node = document.createElement("div");
    node.className = `toast toast-${currentEntry.type}`;
    node.dataset.toastId = String(currentEntry.id);
    node.setAttribute("role", currentEntry.type === "error" ? "alert" : "status");
    node.tabIndex = -1;
    node.innerHTML = `<span class="toast-icon">${toastIconSvg[currentEntry.type]}</span><div class="toast-copy"><b class="toast-title">${titleMap[currentEntry.type]}</b><span class="toast-message">${esc(currentEntry.message)}</span>${currentEntry.recovery ? `<button class="toast-action" type="button">${esc(currentEntry.recovery.label)}</button>` : ""}</div><button class="toast-dismiss" type="button" aria-label="Dismiss notification">${icon("close")}</button><span class="toast-countdown" aria-hidden="true"></span>`;
    stack.append(node);
    visibleToastCount += 1;
    const durationMap = { success: 4000, info: 4000, warning: 6000, error: 8000, celebration: 4000 };
    let duration = durationMap[currentEntry.type] || 0;
    let remaining = duration;
    let startedAt = 0;
    let timer = null;
    let paused = false;
    let dismissed = false;
    let touchStartY = null;
    let instance;
    const countdown = node.querySelector(".toast-countdown");
    const updateCountdown = () => {
      if (countdown) countdown.style.transform = `scaleX(${duration ? Math.max(0, remaining / duration) : 0})`;
    };
    const clearTimer = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      clearTimer();
      node.classList.add("toast-out");
      setTimeout(() => {
        toastInstances.delete(instance);
        node.remove();
        visibleToastCount -= 1;
        const queued = toastQueue.shift();
        if (queued) showEntry(queued);
      }, 180);
    };
    const startTimer = () => {
      clearTimer();
      if (!duration || currentEntry.type === "loading" || paused || document.hidden) return;
      startedAt = Date.now();
      timer = setInterval(() => {
        const now = Date.now();
        remaining = Math.max(0, remaining - (now - startedAt));
        startedAt = now;
        updateCountdown();
        if (remaining <= 0) dismiss();
      }, 50);
    };
    const pause = () => {
      if (paused || !timer) return;
      paused = true;
      remaining = Math.max(0, remaining - (Date.now() - startedAt));
      clearTimer();
      updateCountdown();
    };
    const resume = () => {
      if (!paused) return;
      paused = false;
      startTimer();
    };
    const update = (nextType, nextMessage) => {
      currentEntry.type = nextType;
      currentEntry.message = nextMessage;
      node.className = `toast toast-${nextType}`;
      node.querySelector(".toast-title").textContent = titleMap[nextType];
      node.querySelector(".toast-message").textContent = nextMessage;
      node.querySelector(".toast-icon").innerHTML = toastIconSvg[nextType];
      duration = durationMap[nextType] || 0;
      remaining = duration;
      paused = false;
      updateCountdown();
      startTimer();
    };
    node.addEventListener("mouseenter", pause);
    node.addEventListener("mouseleave", resume);
    node.addEventListener("focusin", pause);
    node.addEventListener("focusout", resume);
    node.addEventListener("pointerdown", event => {
      touchStartY = event.clientY;
      pause();
    });
    node.addEventListener("pointerup", event => {
      if (touchStartY !== null && touchStartY - event.clientY > 35) dismiss();
      touchStartY = null;
      resume();
    });
    node.addEventListener("pointercancel", () => {
      touchStartY = null;
      resume();
    });
    node.querySelector(".toast-dismiss")?.addEventListener("click", dismiss);
    node.querySelector(".toast-action")?.addEventListener("click", () => {
      dismiss();
      currentEntry.recovery?.run();
    });
    updateCountdown();
    startTimer();
    const handle = {
      success: nextMessage => update("success", nextMessage),
      error: nextMessage => update("error", nextMessage),
      dismiss
    };
    currentEntry.handleReady = handle;
    if (currentEntry.pendingUpdate?.type === "success") handle.success(currentEntry.pendingUpdate.message);
    if (currentEntry.pendingUpdate?.type === "error") handle.error(currentEntry.pendingUpdate.message);
    if (currentEntry.pendingUpdate?.type === "dismiss") handle.dismiss();
    currentEntry.pendingUpdate = null;
    instance = { pause, resume };
    toastInstances.add(instance);
    bindToastVisibility();
    return handle;
  };
  const showEntry = queued => {
    if (visibleToastCount < 3) return show(queued);
    toastQueue.push(queued);
    return null;
  };
  if (visibleToastCount < 3) return show(entry);
  toastQueue.push(entry);
  return entry.handle;
}

const focusField = (formId, name) => () =>
  document.querySelector(`#${formId} [name="${name}"]`)?.focus({ preventScroll: false });

function applyTheme() {
  document.documentElement.dataset.theme = state.settings.theme;
  document.documentElement.style.setProperty("--accent", state.settings.accent);
  document.documentElement.classList.add("accent-transition");
  clearTimeout(accentTransitionTimer);
  accentTransitionTimer = setTimeout(() => document.documentElement.classList.remove("accent-transition"), 320);
  const accentInk = state.settings.theme === "dark"
    ? `color-mix(in oklch, ${state.settings.accent} 66%, white)`
    : ({
        "#3157D5": "#2343B5",
        "#6557C8": "#4F43A6",
        "#239E9A": "#147D79",
        "#D94B55": "#B72E3A"
      }[state.settings.accent] || state.settings.accent);
  document.documentElement.style.setProperty("--accent-ink", accentInk);
  document.documentElement.style.setProperty("--accent-icon", accentInk);
  const themeColor = state.settings.theme === "dark"
    ? `color-mix(in oklch, ${state.settings.accent} 18%, #0F1523)`
    : `color-mix(in oklch, ${state.settings.accent} 8%, #F7F8FC)`;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", themeColor);
  const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="${state.settings.accent}"/><path d="M13 46V20c0-4 5-5 7-2l8 11c2 3 6 3 8 0l8-11c2-3 7-2 7 2v26" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/><circle cx="23" cy="37" r="2" fill="#b8f2d0"/><circle cx="41" cy="31" r="2" fill="#b8f2d0"/></svg>`;
  let favicon = document.querySelector("link[data-dynamic-favicon]");
  if (!favicon) {
    favicon = document.createElement("link");
    favicon.rel = "icon";
    favicon.dataset.dynamicFavicon = "true";
    document.head.append(favicon);
  }
  favicon.href = `data:image/svg+xml,${encodeURIComponent(faviconSvg)}`;
}

function shell() {
  const activePage = page === "diary" ? "Diary" : navItems.find(item => item[0] === page)?.[1] || "Settings";
  return `<div class="app-shell ${drawerOpen ? "drawer-open" : ""} ${state.settings.sidebarCollapsed ? "sidebar-collapsed" : ""}">
    <button class="drawer-scrim" data-action="close-drawer" aria-label="Close navigation"></button>
    <aside class="sidebar" aria-label="Main navigation">
      <a class="brand" href="#" data-page="dashboard">${researchLogo()}<span class="brand-copy">My Project<small>Research tracker</small></span></a>
      <nav class="nav-list ${navItems.some(item => item[0] === page) ? "has-active" : ""}" aria-label="Primary sections" style="--active-index:${navItems.findIndex(item => item[0] === page)}">${navItems.map(([id, label]) => `<button class="nav-item ${page === id ? "active" : ""}" data-page="${id}" aria-label="${label}" ${page === id ? 'aria-current="page"' : ""}>${icon(id)}<span class="nav-label">${label}</span>${id === "tasks" ? `<span class="nav-count">${totalDone()}/${TASKS.length}</span>` : ""}</button>`).join("")}</nav>
      <div class="nav-personal"><span class="eyebrow">PERSONAL</span><button class="nav-item ${page === "diary" ? "active" : ""}" data-page="diary" aria-label="Diary" ${page === "diary" ? 'aria-current="page"' : ""}>${icon("diary")}<span class="nav-label">Diary</span></button></div>
      <div class="sidebar-note"><span class="eyebrow">TODAY'S NOTE</span><p>${esc(dayMessage())}</p></div>
      <div class="sidebar-bottom">
        <div class="profile-mini"><span class="avatar">${esc((state.settings.name || "R").trim().charAt(0).toUpperCase())}</span><span class="profile-copy"><b>${esc(state.settings.name || "Researcher")}</b><small>${esc(state.settings.registration || "Personal workspace")}</small></span></div>
        <button class="nav-item settings-link ${page === "settings" ? "active" : ""}" data-page="settings" aria-label="Settings" ${page === "settings" ? 'aria-current="page"' : ""}>${icon("settings")}<span class="nav-label">Settings</span></button>
      </div>
    </aside>
    <main class="main">
      <header class="topbar"><button class="icon-button mobile-menu" data-action="open-drawer" aria-label="Open menu">${icon("menu")}</button><button class="icon-button sidebar-toggle" data-action="toggle-sidebar" aria-label="${state.settings.sidebarCollapsed ? "Expand" : "Collapse"} sidebar" title="${state.settings.sidebarCollapsed ? "Expand" : "Collapse"} sidebar">${icon(state.settings.sidebarCollapsed ? "expand" : "collapse")}</button><div class="breadcrumbs">My Project <span>/</span> <b>${activePage}</b></div><div class="top-actions"><span class="connection"><i class="status-dot ${navigator.onLine ? "" : "offline"}"></i>${navigator.onLine ? "Offline-ready" : "Offline"}</span><button class="icon-button theme-toggle" data-action="theme" aria-label="Switch to ${state.settings.theme === "dark" ? "light" : "dark"} mode">${icon(state.settings.theme === "dark" ? "sun" : "moon")}</button></div></header>
      <section class="page-content" data-section="${page}">${renderDeadlineBanner()}${renderPage()}</section>
    </main>
    ${renderBottomNav()}
    ${renderCompletionDialog()}
  </div>`;
}

function renderBottomNav() {
  const activeIndex = bottomNavItems.findIndex(([id]) => id === page);
  return `<nav class="bottom-nav ${activeIndex < 0 ? "no-active" : ""}" aria-label="Primary mobile navigation" style="--active-index:${activeIndex};--liquid-x:${Math.max(0, activeIndex) * 100}%">${bottomNavItems.map(([id, label]) => `<button class="bottom-nav-item ${page === id ? "active" : ""}" data-page="${id}" aria-label="${label}" ${page === id ? 'aria-current="page"' : ""}>${icon(id)}<span class="bottom-nav-label">${label}</span></button>`).join("")}<span class="bottom-nav-liquid" aria-hidden="true"><span class="bottom-nav-liquid-fill"><svg class="bottom-nav-wave" viewBox="0 0 120 18" preserveAspectRatio="none"><path d="M0 8C18 1 34 15 52 8s34-7 68 0v10H0Z"/></svg></span></span></nav>`;
}

function pageHeader(title, subtitle, action = "") {
  return `<div class="page-heading"><div><p class="eyebrow">MY PROJECT · RESEARCH TRACKER</p><h1>${title}</h1><p class="muted">${subtitle}</p></div>${action}</div>`;
}

function progressBar(value, label = "Progress", animate = false) {
  return `<div class="progress-track" role="progressbar" aria-label="${esc(label)}" aria-valuenow="${value}" aria-valuemin="0" aria-valuemax="100"><span data-fill="${value}%" style="width:${value}%"></span></div>`;
}

function renderDeadlineBanner() {
  if (totalDone() === TASKS.length) return "";
  if (daysUntil(state.settings.extensionEnd) < 0) return `<div class="deadline-banner danger" role="alert">${icon("calendar")}<span><b>Project extension has ended.</b> Review your plan and update your schedule in Settings.</span></div>`;
  if (daysUntil(state.settings.deadline) < 0) return `<div class="deadline-banner danger" role="alert">${icon("calendar")}<span><b>GAME OVER? One more week to survive!</b> Your emergency extension runs through ${dateLabel(state.settings.extensionEnd)}.</span></div>`;
  const days = daysUntil(state.settings.deadline) + 1;
  if (days <= 14) return `<div class="deadline-banner warning" role="status">${icon("calendar")}<span><b>${days} days until the main deadline.</b> Your deadline remains ${dateLabel(state.settings.deadline)}.</span></div>`;
  return "";
}

function renderCompletionDialog() {
  const milestone = ROADMAP.find(item => item.id === completionCelebration);
  if (!milestone) return "";
  const next = ROADMAP[milestone.order];
  return `<dialog class="completion-dialog rich-celebration" id="completion-dialog" aria-labelledby="completion-title" aria-describedby="completion-description">
    <button class="icon-button dialog-close" data-action="dismiss-celebration" aria-label="Close completion dialog">${icon("close")}</button>
    <div class="celebration-art" aria-hidden="true"><span class="celebration-orbit"></span><span class="celebration-check">${icon("check")}</span><i></i><i></i><i></i><i></i><i></i></div>
    <p class="eyebrow">MILESTONE ${milestone.order} COMPLETE</p>
    <h2 id="completion-title">${esc(milestone.title)}</h2>
    <p id="completion-description">You completed every task in this milestone. Your completion date and schedule allocation have been saved.</p>
    <div class="dialog-actions">${next ? `<button class="button button-primary" data-action="activate-next" data-id="${next.id}">Continue to ${esc(next.title)}</button>` : ""}<button class="button button-secondary" data-action="dismiss-celebration">Stay here</button></div>
  </dialog>`;
}

function renderDashboard() {
  const current = active();
  const items = milestoneTasks(current);
  const count = totalDone();
  const overall = pct(count, TASKS.length);
  const plan = schedulePlan().find(item => item.milestone.id === current.id);
  const daysLeft = daysUntil(plan.due) + 1;
  const syncLabel = state.sync?.status === "authorizing" ? "Authorizing Google..." :
    state.sync?.status === "syncing" ? `Syncing · ${state.sync.stage || ""}` :
    state.sync?.status === "queued" ? "Queued (offline)" :
    state.sync?.status === "failed" ? `Failed · ${state.sync.stage || "synchronization"} · ${state.sync.lastError || ""}` :
    state.sync?.status === "synced" ? `Synced ${timestampLabel(state.sync.lastSuccessfulSync)}` :
    "Never synced";
  return `${pageHeader("Your research, in focus", "Accuracy, Stability and Efficiency of Numerical ODE Solvers: A Computational and Analytical Study.", `<div class="sync-header"><button class="button ${state.sync?.syncing ? "button-secondary" : "button-primary"}" data-action="sync-now" ${state.sync?.syncing ? "disabled" : ""}>${icon("reports")} ${state.sync?.syncing ? "Syncing..." : "Sync now"}</button><small>${esc(syncLabel)}</small></div>`)}
    <div class="dashboard-grid">
      <article class="card progress-card"><div class="card-top"><div><p class="eyebrow">OVERALL RESEARCH</p><h2>Progress at a glance</h2></div><span class="circle-progress" data-fill="${overall}%" style="--progress:${overall}%"><b class="dashboard-count"><span data-count-up="${overall}">${overall}</span>%</b></span></div><div class="progress-meta"><b><span data-count-up="${count}">${count}</span> completed</b><span>${TASKS.length - count} tasks remaining</span></div>${progressBar(overall, "Overall research progress", true)}<div class="small-stat-row"><span>Across six research milestones</span><strong>${TASKS.length} tasks</strong></div></article>
      <article class="card current-card"><div class="card-top"><div><p class="eyebrow">CURRENT MILESTONE · ${current.order} OF 6</p><h2>${esc(current.title)}</h2></div><span class="status-pill">${esc(scheduleStatus(current))}</span></div><p class="muted">${esc(current.objective)}</p><div class="progress-meta"><b>${doneCount(items)} / ${items.length} tasks</b><span>${pct(doneCount(items), items.length)}%</span></div>${progressBar(pct(doneCount(items), items.length), "Current milestone progress", true)}<div class="current-facts"><span>${icon("calendar")} ${plan.allocation} allocated days</span><span>${icon("clock")} ${daysUntil(plan.start) > 0 ? `Starts ${dateLabel(dayKey(plan.start))}` : daysLeft > 0 ? `${daysLeft} days left` : "Allocation elapsed"}</span></div><button class="text-button" data-page="tasks">Continue this milestone ${icon("arrow")}</button></article>
      <article class="card journey-card"><div class="card-top"><div><p class="eyebrow">RESEARCH JOURNEY</p><h2>Six milestones, one study</h2></div><button class="text-button" data-page="milestones">View roadmap ${icon("arrow")}</button></div><div class="journey">${ROADMAP.map((item, index) => {
        const completed = Boolean(state.completions[item.id]?.completedAt && allDone(item));
        const currentStep = item.id === state.activeMilestone;
        const delayed = !completed && scheduleStatus(item) === "Behind schedule";
        return `<div class="journey-step ${completed ? "done" : ""} ${currentStep ? "current" : ""} ${delayed ? "delayed" : ""}"><span class="journey-node">${completed ? icon("check") : String(index + 1).padStart(2, "0")}</span><small>${esc(item.title)}${delayed ? "<b>Delayed</b>" : ""}</small></div>`;
      }).join("")}</div></article>
      <article class="card week-card"><p class="eyebrow">RESEARCH WEEK</p><div class="week-number">${Math.min(14, weekNumber())}<span> / 14</span></div><p class="muted">13-week main schedule + 1-week extension</p><div class="week-strip">${Array.from({ length: 14 }, (_, i) => `<span class="${i + 1 === Math.min(14, weekNumber()) ? "selected" : i + 1 < weekNumber() ? "past" : ""}" title="Week ${i + 1}"></span>`).join("")}</div><div class="small-stat-row"><span>Main deadline</span><strong>${dateLabel(state.settings.deadline)}</strong></div></article>
      <article class="card note-card"><p class="eyebrow">A THOUGHT FOR TODAY</p><span class="note-mark">${icon("diary")}</span><h2>Keep going with curiosity</h2><p>${esc(dayMessage())}</p><small>${dateLabel(TODAY())}</small></article>
      <article class="card shortcuts-card"><p class="eyebrow">PROJECT CONVERSATIONS</p><h2>Continue a conversation</h2><p class="muted">Open your existing research chat in a new tab.</p><div class="shortcut-row">${["Qwen", "ChatGPT", "Gemini"].map((name, i) => {
        const key = ["qwenUrl", "chatgptUrl", "geminiUrl"][i];
        const url = safeUrl(state.settings[key]);
        return url ? `<a class="button button-secondary" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${name} ${icon("arrow")}</a>` : `<button class="button button-secondary" data-action="shortcut-config">${name} ${icon("arrow")}</button>`;
      }).join("")}</div></article>
    </div>`;
}

function renderMilestones() {
  const plan = schedulePlan();
  const current = active();
  const currentTiming = plan.find(item => item.milestone.id === current.id);
  const daysLeft = daysUntil(currentTiming.due);
  return `${pageHeader("Research milestones", "Explore the six stages of your numerical ODE study.")}
    <div class="milestone-workspace card"><div class="milestone-workspace-copy"><p class="eyebrow">ACTIVE MILESTONE <span class="fixed-badge">${icon("pin")} FIXED</span></p><h2>${esc(current.title)}</h2><p class="muted">${esc(current.objective)}</p><div class="milestone-facts"><span>${icon("calendar")} Planned deadline ${dateLabel(dayKey(currentTiming.due))}</span><span>${daysLeft < 0 ? `${Math.abs(daysLeft)} days overdue` : daysLeft === 0 ? "Due today" : `${daysLeft} days available`}</span><span>${currentTiming.allocation} planned days</span></div></div><button class="button button-secondary" data-page="tasks">Open active tasks ${icon("arrow")}</button></div>
    <div class="milestone-list">${ROADMAP.map((milestone, index) => {
      const tasks = milestoneTasks(milestone);
      const completion = state.completions[milestone.id];
      const done = Boolean(completion?.completedAt && allDone(milestone));
      const currentMilestone = milestone.id === state.activeMilestone;
      const delayed = !done && scheduleStatus(milestone) === "Behind schedule";
      const overdue = delayed && daysUntil(plan[index].due) < 0;
      const expanded = expandedMilestone === milestone.id;
      const timing = plan[index];
      return `<article class="milestone-card ${expanded ? "expanded" : ""} ${done ? "completed" : ""} ${currentMilestone ? "is-current" : ""} ${delayed ? `is-delayed ${overdue ? "is-overdue" : ""}` : ""}">
        <button class="milestone-head" data-action="expand-milestone" data-id="${milestone.id}" aria-expanded="${expanded}">
          <span class="milestone-number">${done ? icon("check") : String(index + 1).padStart(2, "0")}</span>
          <span class="milestone-title"><small>MILESTONE ${index + 1}${currentMilestone ? '<span class="milestone-state current"><i></i>CURRENT</span>' : done ? '<span class="milestone-state completed">COMPLETED</span>' : delayed ? `<span class="milestone-state ${overdue ? "overdue" : "delayed"}">${overdue ? "OVERDUE" : "DELAYED"}</span>` : ""}</small><b>${esc(milestone.title)}</b><span>${done ? `Completed ${dateLabel(dayKey(completion.completedAt))}` : `${doneCount(tasks)} of ${tasks.length} tasks completed`}</span></span>
          <span class="milestone-progress">${pct(doneCount(tasks), tasks.length)}%</span><span class="chevron ${expanded ? "opened" : ""}">${icon("chevron")}</span>
        </button>
        <div class="milestone-disclosure ${expanded ? "open" : ""}" aria-hidden="${!expanded}" ${expanded ? "" : "inert"}><div class="milestone-body"><p>${esc(milestone.objective)}</p><div class="milestone-facts"><span>${icon("calendar")} ${dateLabel(dayKey(timing.start))} – ${dateLabel(dayKey(timing.due))}</span><span>${timing.allocation} planned days</span><span class="milestone-days">${daysUntil(timing.due) < 0 ? `${Math.abs(daysUntil(timing.due))} days overdue` : `${Math.max(0, daysUntil(timing.due))} days available`}</span><span class="status-pill ${delayed ? overdue ? "status-error" : "status-warning" : done ? "status-success" : "status-neutral"}">${esc(scheduleStatus(milestone))}</span></div>${progressBar(pct(doneCount(tasks), tasks.length), `${milestone.title} progress`)}<div class="module-list">${milestone.subtasks.map((subtask, subtaskIndex) => `<div class="module-row" style="--stagger:${subtaskIndex}"><span>${esc(subtask.title)}</span><b>${doneCount(subtask.tasks)} / ${subtask.tasks.length}</b></div>`).join("")}</div><div class="button-row">${done ? `<button class="button button-secondary" data-action="reopen-milestone" data-id="${milestone.id}">Reopen milestone</button>` : allDone(milestone) ? `<button class="button button-primary" data-action="complete-milestone" data-id="${milestone.id}">Record milestone completion</button>` : !currentMilestone ? `<button class="button button-primary" data-action="set-active" data-id="${milestone.id}">Make active milestone</button>` : ""}<button class="text-button" data-action="open-tasks" data-id="${milestone.id}">View milestone tasks ${icon("arrow")}</button></div></div></div>
      </article>`;
    }).join("")}</div>`;
}

function renderTasks() {
  const milestone = active();
  const tasks = milestoneTasks(milestone);
  return `${pageHeader("Tasks", "Small, checkable steps for the milestone you are working on.", `<span class="heading-counter">${doneCount(tasks)} / ${tasks.length} complete</span>`)}
    <div class="task-context card"><div class="task-context-copy"><p class="eyebrow">ACTIVE MILESTONE · ${milestone.order} OF 6 <span class="fixed-badge">${icon("pin")} FIXED</span></p><h2>${esc(milestone.title)}</h2><p class="muted">${esc(milestone.objective)}</p></div><button class="button button-secondary" data-page="milestones">Change milestone</button></div>
    <div class="task-groups">${milestone.subtasks.map((subtask, index) => {
      const expanded = !collapsedSubtasks.has(subtask.id);
      return `<section class="task-group"><button class="task-group-head" data-action="toggle-subtask" data-id="${subtask.id}" aria-expanded="${expanded}"><span><small>SUBTASK ${milestone.order}.${index + 1}</small><b>${esc(subtask.title)}</b></span><span class="group-progress">${doneCount(subtask.tasks)}/${subtask.tasks.length}</span><span class="chevron ${expanded ? "opened" : ""}">${icon("chevron")}</span></button><div class="task-disclosure ${expanded ? "open" : ""}" aria-hidden="${!expanded}" ${expanded ? "" : "inert"}><div class="task-items">${subtask.tasks.map((task, taskIndex) => `<label class="task-item ${state.tasks[task.id] ? "checked" : ""}" style="--stagger:${Math.min(taskIndex, 5)}"><input type="checkbox" data-action="toggle-task" data-id="${task.id}" ${state.tasks[task.id] ? "checked" : ""}><span class="custom-check">${icon("check")}</span><span>${esc(task.label)}</span></label>`).join("")}</div></div></section>`;
    }).join("")}</div>`;
}

function renderDiary() {
  const sorted = [...state.diary].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const monthStart = new Date(diaryMonth.getFullYear(), diaryMonth.getMonth(), 1);
  const monthName = diaryMonth.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const startOffset = (monthStart.getDay() + 6) % 7;
  const dayCount = new Date(diaryMonth.getFullYear(), diaryMonth.getMonth() + 1, 0).getDate();
  const entriesByDay = new Map(state.diary.map(entry => [entry.date, entry]));
  const calendar = `<div class="calendar-grid calendar-labels">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(day => `<span>${day}</span>`).join("")}</div><div class="calendar-grid">${Array.from({ length: startOffset }, () => "<span></span>").join("")}${Array.from({ length: dayCount }, (_, day) => {
    const date = `${diaryMonth.getFullYear()}-${String(diaryMonth.getMonth() + 1).padStart(2, "0")}-${String(day + 1).padStart(2, "0")}`;
    const entry = entriesByDay.get(date);
    return `<button class="calendar-day ${entry ? "has-entry" : ""} ${date === TODAY() ? "today" : ""}" ${entry ? `data-action="edit-diary" data-id="${entry.id}"` : `data-action="new-diary-date" data-date="${date}"`}><span>${day + 1}</span>${entry ? '<i></i>' : ""}</button>`;
  }).join("")}</div>`;
  return `${pageHeader("Journey to complete an exploratory project", "A private record of what you studied, understood and want to explore next.", `<button class="button button-primary" data-action="new-diary">${icon("diary")} New entry</button>`)}
    <div class="diary-toolbar"><div class="segmented"><button class="${diaryView === "timeline" ? "selected" : ""}" data-action="diary-view" data-view="timeline">Timeline</button><button class="${diaryView === "calendar" ? "selected" : ""}" data-action="diary-view" data-view="calendar">Calendar</button></div>    ${diaryView === "calendar" ? `<div class="month-nav"><button class="icon-button" data-action="month-prev" aria-label="Previous month">${icon("chevronLeft")}</button><b>${monthName}</b><button class="icon-button" data-action="month-next" aria-label="Next month">${icon("chevronRight")}</button></div>` : ""}</div>
    ${editingDiary !== null ? diaryForm() : ""}
    ${diaryView === "timeline" ? `<div class="diary-timeline">${sorted.length ? sorted.map(entry => `<article class="diary-card card"><div class="diary-date">${icon("calendar")}<span>${dateLabel(entry.date)}<small>${timestampLabel(entry.createdAt)}</small></span><button class="icon-button" data-action="edit-diary" data-id="${entry.id}" aria-label="Edit diary entry">${icon("diary")}</button></div><div class="diary-fields">${[["What I studied today", entry.studied], ["What I understood", entry.understood], ["What problems I faced", entry.problems], ["What I plan to study tomorrow", entry.tomorrow]].filter(([, value]) => value).map(([label, value]) => `<div><small>${label}</small><p>${esc(value)}</p></div>`).join("")}</div></article>`).join("") : `<div class="empty-state card">${icon("diary")}<h2>Your research diary starts here</h2><p>Capture a thought, a question or a small breakthrough. Entries stay on this device.</p><button class="button button-primary" data-action="new-diary">Write your first entry</button></div>`}</div>` : `<div class="calendar-card card">${calendar}<p class="muted calendar-help">Select a date to create an entry, or select a marked date to edit it.</p></div>`}`;
}

function diaryForm() {
  const entry = state.diary.find(item => item.id === editingDiary);
  const date = entry?.date || diaryDate || TODAY();
  return `<form class="editor-card card" id="diary-form" data-key="${esc(editingDiary)}:${date}"><div class="card-top"><div><p class="eyebrow">${entry ? "EDIT ENTRY" : "NEW DIARY ENTRY"}</p><h2>${dateLabel(date)}</h2></div><button type="button" class="icon-button" data-action="cancel-diary" aria-label="Close form">${icon("close")}</button></div><input type="hidden" name="date" value="${date}">${[
    ["studied", "What I studied today"], ["understood", "What I understood"], ["problems", "What problems I faced"], ["tomorrow", "What I plan to study tomorrow"]
  ].map(([name, label]) => `<label class="field"><span>${label}</span><textarea name="${name}" rows="3" maxlength="4000" placeholder="Write a few notes...">${esc(entry?.[name] || "")}</textarea></label>`).join("")}<div class="button-row"><button class="button button-primary" type="submit">Save entry</button>${entry ? `<button class="button button-danger-quiet" type="button" data-action="delete-diary" data-id="${entry.id}">Delete entry</button>` : ""}<span class="muted timestamp-note">${entry ? `Created ${timestampLabel(entry.createdAt)}` : "Date and time are recorded automatically"}</span></div></form>`;
}

function renderTimer() {
  const ms = elapsedTimer();
  const hours = String(Math.floor(ms / 3600000)).padStart(2, "0");
  const minutes = String(Math.floor((ms % 3600000) / 60000)).padStart(2, "0");
  const seconds = String(Math.floor((ms % 60000) / 1000)).padStart(2, "0");
  const todayMinutes = state.timeEntries.filter(item => item.date === TODAY()).reduce((sum, item) => sum + item.minutes, 0) +
    Math.floor(elapsedTimer() / 60000);
  return `<section class="card timer-card"><div class="card-top"><div><p class="eyebrow">RESEARCH TIME</p><h2>Time for focused work</h2><p class="muted">Time tracking is personal and independent of tasks and milestones.</p></div>${icon("clock", "timer-icon")}</div><div class="timer-display" id="timer-display">${hours}<span>:</span>${minutes}<span>:</span>${seconds}</div><div class="button-row centered">${!state.timer.running ? `<button class="button button-primary" data-action="timer-start">${state.timer.accumulatedMs ? "Resume" : "Start timer"}</button>` : `<button class="button button-secondary" data-action="timer-pause">Pause</button>`}${state.timer.accumulatedMs || state.timer.running ? `<button class="button button-secondary" data-action="timer-stop">Stop & save</button>` : ""}${state.timer.accumulatedMs ? `<button class="text-button" data-action="timer-reset">Reset</button>` : ""}</div><div class="time-today"><span>Logged today</span><b>${fmtHours(todayMinutes * 60000)}</b></div></section>`;
}

function renderResources() {
  const types = ["Book", "PDF", "YouTube video", "YouTube playlist", "Lecture notes", "Website", "Research paper", "Other"];
  const list = state.resources.filter(item => (resourceType === "all" || item.type === resourceType) &&
    `${item.title} ${item.author} ${item.notes} ${(item.tags || []).join(" ")}`.toLowerCase().includes(resourceQuery.toLowerCase()));
  return `${pageHeader("Research resources", "Keep useful references close to the work.", `<button class="button button-primary" data-action="new-resource">Add resource</button>`)}
    <div class="resource-tools"><label class="search-field">${icon("resources")}<input type="search" id="resource-search" value="${esc(resourceQuery)}" placeholder="Search resources"></label><select id="resource-filter" aria-label="Filter by resource type"><option value="all">All types</option>${types.map(type => `<option ${resourceType === type ? "selected" : ""}>${type}</option>`).join("")}</select></div>
    ${editingResource !== null ? resourceForm(types) : ""}
    ${list.length ? `<div class="resource-list">${list.map(item => `<article class="resource-card card"><div class="resource-card-top"><span class="resource-type" data-type="${esc(item.type)}">${esc(item.type)}</span><button class="icon-button" data-action="edit-resource" data-id="${item.id}" aria-label="Edit ${esc(item.title)}">${icon("diary")}</button></div><h2>${item.url ? `<a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">${esc(item.title)} ${icon("arrow")}</a>` : esc(item.title)}</h2>${item.author ? `<p class="muted">${esc(item.author)}</p>` : ""}${item.notes ? `<p>${esc(item.notes)}</p>` : ""}${item.tags?.length ? `<div class="tag-list">${item.tags.map(tag => `<span>${esc(tag)}</span>`).join("")}</div>` : ""}<small>Added ${dateLabel(item.dateAdded)}</small></article>`).join("")}</div>` : `<div class="empty-state card">${icon("resources")}<h2>${state.resources.length ? "No matching resources" : "Your reference shelf is empty"}</h2><p>Add books, papers, lecture notes and other links that support your research.</p><button class="button button-primary" data-action="new-resource">Add your first resource</button></div>`}`;
}

function resourceForm(types) {
  const item = state.resources.find(row => row.id === editingResource);
  return `<form class="editor-card card" id="resource-form" data-key="${esc(editingResource)}"><div class="card-top"><div><p class="eyebrow">${item ? "EDIT RESOURCE" : "ADD A RESOURCE"}</p><h2>Reference details</h2></div><button type="button" class="icon-button" data-action="cancel-resource" aria-label="Close form">${icon("close")}</button></div><label class="field"><span>URL</span><div class="resource-ai-url"><input name="url" type="url" inputmode="url" placeholder="https://" value="${esc(item?.url || "")}"><button type="button" class="button button-secondary" data-action="analyze-resource">${icon("reports")} Analyze with AI</button></div></label><div class="ai-analysis-status" id="ai-analysis-status" role="status">AI analysis is optional. Review every generated field before saving.</div><label class="field"><span>Title *</span><input name="title" required maxlength="200" value="${esc(item?.title || "")}"></label><div class="form-grid"><label class="field"><span>Resource type *</span><select name="type">${types.map(type => `<option ${item?.type === type ? "selected" : ""}>${type}</option>`).join("")}</select></label><label class="field"><span>Author or creator</span><input name="author" maxlength="160" value="${esc(item?.author || "")}"></label></div><div class="form-grid"><label class="field"><span>Publication year</span><input name="publicationYear" type="number" min="1" max="2100" value="${esc(item?.publicationYear || "")}"></label><label class="field"><span>Publication date</span><input name="publicationDate" maxlength="40" value="${esc(item?.publicationDate || "")}"></label></div><div class="form-grid"><label class="field"><span>Publisher</span><input name="publisher" maxlength="160" value="${esc(item?.publisher || "")}"></label><label class="field"><span>Journal name</span><input name="journalName" maxlength="160" value="${esc(item?.journalName || "")}"></label></div><div class="form-grid"><label class="field"><span>DOI</span><input name="doi" maxlength="160" value="${esc(item?.doi || "")}"></label><label class="field"><span>ISBN</span><input name="isbn" maxlength="40" value="${esc(item?.isbn || "")}"></label></div><div class="form-grid"><label class="field"><span>Subject or topic</span><input name="subject" maxlength="160" value="${esc(item?.subject || "")}"></label><label class="field"><span>Language</span><input name="language" maxlength="80" value="${esc(item?.language || "")}"></label></div><label class="field"><span>Source or website name</span><input name="sourceName" maxlength="160" value="${esc(item?.sourceName || "")}"></label><label class="field"><span>Description or abstract</span><textarea name="notes" rows="3" maxlength="4000">${esc(item?.notes || item?.abstract || "")}</textarea></label><label class="field"><span>Tags (comma separated)</span><input name="tags" value="${esc((item?.tags || item?.keywords || []).join(", "))}"></label><input type="hidden" name="aiConfidence" value="${esc(item?.aiConfidence || "")}"><input type="hidden" name="aiVerifiedFields" value="${esc((item?.aiVerifiedFields || []).join(", "))}"><div class="button-row"><button class="button button-primary">Save resource</button>${item ? `<button type="button" class="button button-danger-quiet" data-action="delete-resource" data-id="${item.id}">Delete</button>` : ""}</div></form>`;
}

function renderReports() {
  const done = totalDone();
  const milestones = ROADMAP.map(item => ({
    milestone: item, value: pct(doneCount(milestoneTasks(item)), milestoneTasks(item).length)
  }));
  const events = state.taskEvents;
  const initialDone = Math.max(0, done - events.reduce((total, event) => total + (event.completed ? 1 : -1), 0));
  let running = initialDone;
  const eventsByDay = new Map();
  for (const event of [...events].sort((a, b) => a.at.localeCompare(b.at))) {
    eventsByDay.set(event.date, (eventsByDay.get(event.date) || 0) + (event.completed ? 1 : -1));
  }
  const orderedEventDays = [...eventsByDay.entries()].sort(([a], [b]) => a.localeCompare(b));
  const baseline = new Date(`${state.settings.startDate}T12:00:00`);
  if (orderedEventDays.length) {
    const beforeFirstEvent = new Date(`${orderedEventDays[0][0]}T12:00:00`);
    beforeFirstEvent.setDate(beforeFirstEvent.getDate() - 1);
    if (beforeFirstEvent < baseline) baseline.setTime(beforeFirstEvent.getTime());
  }
  const points = [{ date: dayKey(baseline), value: running }];
  for (const [date, change] of orderedEventDays) {
    running = Math.max(0, Math.min(TASKS.length, running + change));
    points.push({ date, value: running });
  }
  const daily = new Map();
  for (const row of state.timeEntries) daily.set(row.date, (daily.get(row.date) || 0) + row.minutes);
  const pendingTimerMinutes = Math.round(elapsedTimer() / 60000);
  if (pendingTimerMinutes) daily.set(TODAY(), (daily.get(TODAY()) || 0) + pendingTimerMinutes);
  const totalMinutes = [...daily.values()].reduce((sum, value) => sum + value, 0);
  const maxDailyMinutes = [...daily.values()].reduce((max, value) => Math.max(max, value), 1);
  const timeline = schedulePlan();
  const lastDay = Math.max(1, Math.ceil((new Date(`${state.settings.deadline}T12:00:00`) - new Date(`${state.settings.startDate}T12:00:00`)) / 86400000) + 1);
  const activeDay = Math.max(1, Math.ceil((Date.now() - new Date(`${state.settings.startDate}T00:00:00`)) / 86400000));
  const weekBuckets = new Map();
  for (const [date, minutes] of daily) {
    const week = Math.max(1, Math.floor((new Date(`${date}T12:00:00`) - new Date(`${state.settings.startDate}T12:00:00`)) / 604800000) + 1);
    weekBuckets.set(week, (weekBuckets.get(week) || 0) + minutes);
  }
  const maxWeekMinutes = [...weekBuckets.values()].reduce((max, value) => Math.max(max, value), 1);
  const graphPoints = points.slice(-16);
  const graphCoordinates = graphPoints.map((point, index) => {
    const x = graphPoints.length === 1 ? 320 : 18 + index * 604 / (graphPoints.length - 1);
    const y = 146 - point.value / TASKS.length * 126;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const activityDays = Array.from({ length: 35 }, (_, index) => {
    const date = new Date();
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() - (34 - index));
    const key = dayKey(date);
    const minutes = daily.get(key) || 0;
    const level = minutes ? Math.max(1, Math.ceil(minutes / maxDailyMinutes * 4)) : 0;
    return `<span class="activity-cell level-${level}" title="${dateLabel(key)} · ${(minutes / 60).toFixed(1)} hours" aria-label="${dateLabel(key)}: ${(minutes / 60).toFixed(1)} research hours"></span>`;
  }).join("");
  return `${pageHeader("Reports", "A clear view of your actual research progress and effort.")}
    <div class="report-summary"><article class="card"><p class="eyebrow">OVERALL COMPLETION</p><strong class="report-number">${pct(done, TASKS.length)}%</strong><p>${done} of ${TASKS.length} tasks completed</p>${progressBar(pct(done, TASKS.length), "Overall completion")}</article><article class="card"><p class="eyebrow">TOTAL RESEARCH TIME</p><strong class="report-number">${(totalMinutes / 60).toFixed(1)}<small> hrs</small></strong><p>${daily.size ? `${(totalMinutes / 60 / daily.size).toFixed(1)} hours per active day` : "No time entries yet"}</p></article><article class="card"><p class="eyebrow">SCHEDULE POSITION</p><strong class="report-word">${activeDay <= lastDay ? `${Math.max(0, lastDay - activeDay)} days` : `${activeDay - lastDay} days past`}</strong><p>Relative to the fixed main deadline</p></article></div>
    <div class="reports-grid"><article class="card report-card"><div class="card-top"><div><p class="eyebrow">MILESTONE PROGRESS</p><h2>Completion by stage</h2></div></div><div class="bar-chart">${milestones.map(({ milestone, value }) => `<div class="bar-row"><span title="${esc(milestone.title)}">${esc(milestone.title)}</span><div class="bar-track"><i style="width:${value}%"></i></div><b>${value}%</b></div>`).join("")}</div></article>
    <article class="card report-card"><p class="eyebrow">TASK HISTORY</p><h2>Completions over time</h2>${events.length ? `<svg class="progress-line-chart" viewBox="0 0 640 170" role="img" aria-label="Task completion history, currently ${done} of ${TASKS.length} tasks complete"><defs><linearGradient id="progress-line-gradient" x1="18" y1="0" x2="622" y2="0" gradientUnits="userSpaceOnUse"><stop offset="0" style="stop-color:var(--indigo)"/><stop offset="1" style="stop-color:var(--accent)"/></linearGradient></defs><path class="line-area" d="M ${graphCoordinates[0]} L ${graphCoordinates.join(" L ")} L 622 158 L 18 158 Z"></path><polyline class="line-series" points="${graphCoordinates.join(" ")}"></polyline>${graphCoordinates.map(point => { const [x, y] = point.split(","); return `<circle cx="${x}" cy="${y}" r="3"></circle>`; }).join("")}</svg><div class="chart-legend"><span>Completed tasks</span><b>${done} / ${TASKS.length}</b></div>` : `<div class="chart-empty">Task completion history will appear here as you check off work.</div>`}</article>
    <article class="card report-card"><p class="eyebrow">RESEARCH HOURS</p><h2>Daily research time</h2>${daily.size ? `<div class="bar-chart">${[...daily.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-7).map(([date, minutes]) => `<div class="bar-row"><span>${dateLabel(date)}</span><div class="bar-track"><i style="width:${Math.max(3, minutes / maxDailyMinutes * 100)}%"></i></div><b>${(minutes / 60).toFixed(1)}h</b></div>`).join("")}</div>` : `<div class="chart-empty">Add research time to see daily activity.</div>`}</article>
    <article class="card report-card"><p class="eyebrow">WEEKLY DISTRIBUTION</p><h2>Time by research week</h2>${weekBuckets.size ? `<div class="bar-chart">${[...weekBuckets.entries()].sort((a, b) => a[0] - b[0]).slice(-8).map(([week, minutes]) => `<div class="bar-row"><span>Week ${week}</span><div class="bar-track"><i style="width:${Math.max(3, minutes / maxWeekMinutes * 100)}%"></i></div><b>${(minutes / 60).toFixed(1)}h</b></div>`).join("")}</div>` : `<div class="chart-empty">Add research time to see your weekly activity.</div>`}</article>
    <article class="card report-card"><p class="eyebrow">DAILY ACTIVITY</p><h2>Research rhythm · 35 days</h2><div class="activity-grid" role="group" aria-label="Daily research time over the past 35 days">${activityDays}</div><div class="activity-legend"><span>Less</span><i class="level-0"></i><i class="level-1"></i><i class="level-2"></i><i class="level-3"></i><i class="level-4"></i><span>More</span></div></article>
    <article class="card report-card"><p class="eyebrow">PLANNED VS ACTUAL</p><h2>Milestone schedule</h2><div class="schedule-report">${timeline.map(item => `<div><span>${esc(item.milestone.title)}</span><small>Planned ${dateLabel(dayKey(item.due))}${item.completion ? ` · Actual ${dateLabel(dayKey(item.completion))}` : " · In progress"}</small>${item.completion ? `<b class="${item.used <= item.allocation ? "positive" : "negative"}">${item.used <= item.allocation ? `${item.allocation - item.used} days carried` : `${item.used - item.allocation} days over`}</b>` : ""}</div>`).join("")}</div></article></div>
    ${renderTimer()}${renderManualTime()}`;
}

function renderManualTime() {
  return `<form id="time-form" class="card manual-time"><div><p class="eyebrow">MANUAL TIME ENTRY</p><h2>Log research time</h2><p class="muted">No task or milestone selection required.</p></div><label class="field"><span>Date</span><input name="date" type="date" required value="${TODAY()}"></label><div class="form-grid time-input-grid"><label class="field"><span>Hours</span><input name="hours" type="number" min="0" max="24" step="1" value="0" required></label><label class="field"><span>Minutes</span><input name="minutes" type="number" min="0" max="59" step="1" value="30" required></label></div><label class="field"><span>Short description (optional)</span><input name="description" maxlength="180"></label><button class="button button-primary">Add time</button><div class="time-entry-list">${[...state.timeEntries].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8).map(entry => `<div><span>${dateLabel(entry.date)}${entry.description ? ` · ${esc(entry.description)}` : ""}</span><b>${Math.floor(entry.minutes / 60)}h ${entry.minutes % 60}m</b></div>`).join("")}</div></form>`;
}

function renderSettings() {
  const s = state.settings;
  const sync = normalizeSyncState(state).sync;
  const driveConfigured = Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID);
  const driveStatus = !driveConfigured ? "Client ID not configured" : sync.connected ? "Ready to sync" : "Not connected";
  const syncStatus = sync.status === "authorizing" ? `Authorizing Google · ${sync.stage || "Waiting for authorization"}` :
    sync.status === "syncing" ? `Synchronizing · ${sync.stage || ""}` :
    sync.status === "queued" ? "Queued (offline)" :
    sync.status === "failed" ? `Failed · ${timestampLabel(sync.failedAt || sync.attemptedAt)}` :
    sync.status === "synced" ? `Synced successfully · ${timestampLabel(sync.lastSuccessfulSync)}` :
    "Never synced";
  const folderMarkup = sync.folderId
    ? `<a class="integration-folder" href="${esc(sync.folderUrl)}" target="_blank" rel="noopener noreferrer">${esc(sync.folderName || "Research Tracker")} ${icon("arrow")}</a>`
    : `<span class="muted">Folder not created yet</span>`;
  const savedModelSupported = geminiCatalogue.some(([id]) => id === s.geminiModel);
  const modelOptions = geminiCatalogue.map(([id, name]) =>
    `<option value="${esc(id)}" ${s.geminiModel === id ? "selected" : ""}>${esc(name)} — ${esc(id)}</option>`
  ).join("");
  return `${pageHeader("Settings", "Your profile, research schedule and local data controls.")}
    <div class="settings-grid"><form id="profile-form" class="card settings-card"><p class="eyebrow">PROFILE</p><h2>Researcher</h2><label class="field"><span>User name</span><input name="name" maxlength="80" value="${esc(s.name)}" placeholder="Your name"></label><label class="field"><span>Registration number</span><input name="registration" maxlength="80" value="${esc(s.registration)}" placeholder="Optional"></label><button class="button button-primary">Save profile</button></form>
    <form id="appearance-form" class="card settings-card"><p class="eyebrow">APPEARANCE</p><h2>Make it yours</h2><label class="field"><span>Theme</span><select name="theme"><option value="light" ${s.theme === "light" ? "selected" : ""}>Light</option><option value="dark" ${s.theme === "dark" ? "selected" : ""}>Dark</option></select></label><fieldset class="accent-options"><legend>Accent colour</legend>${[["#3157D5","Cobalt"],["#6557C8","Indigo"],["#239E9A","Teal"],["#D94B55","Coral"]].map(([value,label]) => `<label class="accent-option" style="--swatch:${value}"><input type="radio" name="accent" value="${value}" ${s.accent.toUpperCase() === value ? "checked" : ""}><span class="accent-swatch"></span><span>${label}</span></label>`).join("")}</fieldset><button class="button button-primary">Save appearance</button></form>
    <form id="schedule-form" class="card settings-card wide"><p class="eyebrow">RESEARCH SCHEDULE</p><h2>Project dates and allocation</h2><p class="muted">Changing these values affects planned dates only. Completion history is preserved.</p><div class="form-grid"><label class="field"><span>Start date</span><input type="date" name="startDate" value="${esc(s.startDate)}" required></label><label class="field"><span>Main deadline</span><input type="date" name="deadline" value="${esc(s.deadline)}" required></label><label class="field"><span>Extension starts</span><input type="date" name="extensionStart" value="${esc(s.extensionStart)}" required></label><label class="field"><span>Extension ends</span><input type="date" name="extensionEnd" value="${esc(s.extensionEnd)}" required></label></div><label class="field"><span>Base allocation per milestone (calendar days)</span><input type="number" name="allocation" min="1" max="365" value="${Number(s.allocation)}" required></label><button class="button button-primary">Save schedule</button></form>
    <form id="shortcuts-form" class="card settings-card wide"><p class="eyebrow">AI SHORTCUTS</p><h2>Existing project conversations</h2><p class="muted">These are links only; no conversation URLs are invented or API integrations implied.</p>${[["qwenUrl", "Qwen project URL"], ["chatgptUrl", "ChatGPT project URL"], ["geminiUrl", "Gemini project URL"]].map(([key, label]) => `<label class="field"><span>${label}</span><input name="${key}" type="url" value="${esc(s[key])}" placeholder="https://"></label>`).join("")}<button class="button button-primary">Save links</button></form>
    <section class="card settings-card wide" id="google-drive-settings"><p class="eyebrow">INTEGRATIONS</p><h2>Google Drive synchronization</h2><div class="integration-status"><span>Connection</span><span class="status-pill ${sync.connected && driveConfigured ? "status-success" : driveConfigured ? "status-neutral" : "status-warning"}">${driveStatus}</span></div>${sync.accountEmail ? `<p class="muted">Google account: <strong>${esc(sync.accountName || "")} ${esc(sync.accountEmail)}</strong></p>` : `<p class="muted">${driveConfigured ? "Choose Sync now to authorize Google Drive and save a backup in your account." : "Set VITE_GOOGLE_CLIENT_ID to enable Google Drive synchronization."}</p>`}<div class="drive-folder"><span>Dedicated folder</span>${folderMarkup}</div><div class="integration-status"><span>Synchronization</span><span class="status-pill ${sync.status === "failed" ? "status-warning" : sync.status === "synced" ? "status-success" : "status-neutral"}">${esc(syncStatus)}</span></div>${sync.lastError ? `<p class="integration-error" role="alert">${esc(sync.lastError)}</p>` : ""}${sync.lastSuccessfulSync ? `<p class="muted">Last successful sync: ${timestampLabel(sync.lastSuccessfulSync)}</p>` : ""}${sync.pendingConflict ? `<p class="integration-warning">A record-level conflict was detected and merged safely. Review the local data before disconnecting.</p>` : ""}<div class="button-row"><button class="button ${sync.connected ? "button-secondary" : "button-primary"}" type="button" data-action="${sync.connected ? "sync-now" : "connect-drive"}" ${sync.syncing || !driveConfigured ? "disabled" : ""}>${sync.syncing ? "Syncing..." : sync.connected ? "Sync now" : "Connect Google Drive"}</button>${sync.connected ? `<button class="button button-danger-quiet" type="button" data-action="disconnect-drive">Disconnect</button>` : ""}</div><p class="muted">Access tokens remain in memory; synchronization starts only when you choose it.</p></section>
    <section class="card settings-card wide" id="gemini-settings"><p class="eyebrow">AI RESOURCE EXTRACTION</p><h2>Gemini analysis</h2><label class="field"><span>Curated free-tier Gemini model</span><select id="gemini-model" aria-describedby="gemini-model-help"><option value="">Select a supported model</option>${modelOptions}</select></label><p class="muted" id="gemini-model-help">${s.geminiModel && !savedModelSupported ? "Your saved model is no longer supported. Select a valid curated model." : "The selected model is saved locally and used for analysis requests."}</p>${geminiStatus?.discovery?.error ? `<p class="integration-warning">${esc(geminiStatus.discovery.error)} Curated models remain available.</p>` : ""}<div class="button-row"><button class="button button-secondary" type="button" data-action="test-gemini" ${!savedModelSupported || geminiTestResult?.testing ? "disabled" : ""}>${geminiTestResult?.testing ? "Testing..." : "Test connection"}</button></div><p id="gemini-test-result" class="${geminiTestResult ? `gemini-test-result ${geminiTestResult.success ? "status-success" : "status-warning"}` : "muted"}" role="status">${geminiTestResult ? esc(geminiTestResult.message) : "The API key remains on the server and is never returned to this page."}</p></section>
    <section class="card settings-card wide"><p class="eyebrow">REMINDERS</p><h2>Daily reminder</h2><label class="check-setting"><input id="reminder-enabled" type="checkbox" ${s.reminderEnabled ? "checked" : ""}> Enable an in-app daily reminder</label><label class="field"><span>Reminder time</span><input id="reminder-time" type="time" value="${esc(s.reminderTime)}"></label><button class="button button-secondary" data-action="save-reminder">Save reminder</button><p class="muted">Reminder display is local to this open app; browser notifications are not configured in this build.</p></section>
    <section class="card settings-card wide"><p class="eyebrow">DATA MANAGEMENT</p><h2>Your data stays yours</h2><p class="muted">Export a versioned JSON backup or replace this device's data from a validated backup. No credentials are included.</p><div class="button-row"><button class="button button-secondary" data-action="export">Export all data</button><label class="button button-secondary file-button">Import backup<input type="file" id="import-file" accept="application/json,.json" hidden></label><button class="button button-danger-quiet" data-action="clear-data">Clear local data</button></div><p class="privacy-note">Research data is stored locally using IndexedDB. Optional Google Drive sync sends the synchronization file to your Google account. Optional Gemini analysis sends the submitted URL and fetched resource text/PDF to the server and Google Gemini. External conversation shortcuts open third-party sites only when you choose them. No advertising or analytics is built into this app.</p></section>
    <section class="card settings-card wide about-card"><p class="eyebrow">ABOUT</p><h2>My Project</h2><p>Personal research tracker · Version 1.0.0</p><p class="muted">Research title: Accuracy, Stability and Efficiency of Numerical ODE Solvers: A Computational and Analytical Study.</p><p>Browser origin storage (estimate): <strong id="storage-usage">Measuring…</strong></p><p class="muted">Local-first data remains in this browser profile. Google Drive sync is optional and account-bound. Gemini resource analysis is optional and uses the server-side API key; the submitted URL and fetched content are processed by Google Gemini. External conversation shortcuts open third-party sites only when you choose them.</p></section></div>`;
}

function renderPage() {
  switch (page) {
    case "dashboard": return renderDashboard();
    case "milestones": return renderMilestones();
    case "tasks": return renderTasks();
    case "diary": return renderDiary();
    case "resources": return renderResources();
    case "reports": return renderReports();
    case "settings": return renderSettings();
    default: return renderDashboard();
  }
}

function formKey(form) {
  return `${form.id}:${form.dataset.key || ""}`;
}

function renderGeminiStatus() {
  const result = document.querySelector("#gemini-test-result");
  if (result && geminiTestResult && !geminiTestResult.testing) {
    result.textContent = geminiTestResult.message;
    result.className = `gemini-test-result ${geminiTestResult.success ? "status-success" : "status-warning"}`;
  }
  const testButton = document.querySelector('[data-action="test-gemini"]');
  if (testButton) {
    testButton.disabled = !state.settings.geminiModel || Boolean(geminiTestResult?.testing);
    testButton.textContent = geminiTestResult?.testing ? "Testing..." : "Test connection";
  }
}

async function runGeminiConnectionTest(button) {
  const model = state.settings.geminiModel;
  geminiTestResult = { testing: true, success: false, message: "Sending a small live request to Gemini..." };
  button.disabled = true;
  button.textContent = "Testing...";
  renderGeminiStatus();
  try {
    await testGeminiConnection(model);
    geminiTestResult = { success: true, message: `Gemini connected: ${model}` };
    toast(`Gemini connected: ${model}`, "success");
  } catch (error) {
    geminiTestResult = { success: false, message: error.message };
  }
  renderGeminiStatus();
  const testButton = document.querySelector('[data-action="test-gemini"]');
  if (testButton) testButton.disabled = !state.settings.geminiModel;
}

function render({ animatePage = false } = {}) {
  applyTheme();
  const root = document.querySelector("#app");
  const activePage = page === "diary" ? "Diary" : navItems.find(item => item[0] === page)?.[1] || "Settings";
  document.title = `My Project — ${activePage}`;
  const drafts = new Map([...root.querySelectorAll("form[id]")].map(form => [
    formKey(form),
    [...form.elements].filter(element => element.name && element.type !== "file").map(element => ({
      name: element.name,
      type: element.type,
      value: element.value,
      checked: "checked" in element ? element.checked : undefined
    }))
  ]));
  const focused = document.activeElement;
  const focusAction = focused?.dataset?.action;
  const focusId = focused?.dataset?.id;
  const focusPage = focused?.dataset?.page;
  const focusName = focused?.name;
  const previousNavIndex = [...root.querySelectorAll(".nav-list .nav-item")].findIndex(item => item.classList.contains("active"));
  const previousBottomIndex = [...root.querySelectorAll(".bottom-nav-item")].findIndex(item => item.classList.contains("active"));
  const hadBottomNav = Boolean(root.querySelector(".bottom-nav"));
  root.innerHTML = shell();
  if (animatePage) {
    root.querySelectorAll(".page-content .card, .page-heading").forEach((node, index) => {
      node.classList.add("page-enter");
      node.style.setProperty("--enter-delay", `${Math.min(index * 55, 330)}ms`);
    });
  }
  const navList = root.querySelector(".nav-list");
  const nextNavIndex = [...(navList?.querySelectorAll(".nav-item") || [])].findIndex(item => item.classList.contains("active"));
  const nextBottomIndex = [...root.querySelectorAll(".bottom-nav-item")].findIndex(item => item.classList.contains("active"));
  const bottomNav = root.querySelector(".bottom-nav");
  const bottomLiquid = root.querySelector(".bottom-nav-liquid");
  if (hadBottomNav && bottomNav && bottomLiquid && previousBottomIndex !== nextBottomIndex &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    bottomLiquid.style.transition = "none";
    bottomNav.style.setProperty("--liquid-x", `${Math.max(0, previousBottomIndex) * 100}%`);
    bottomNav.offsetWidth;
    bottomLiquid.style.transition = "";
    bottomNav.style.setProperty("--liquid-x", `${Math.max(0, nextBottomIndex) * 100}%`);
    bottomLiquid.classList.add("reset-fill");
    bottomLiquid.classList.remove("fill-liquid");
    bottomLiquid.offsetWidth;
    bottomLiquid.classList.remove("reset-fill");
    bottomLiquid.classList.add("fill-liquid");
  }
  if (animatePage && previousNavIndex >= 0 && nextNavIndex >= 0 && previousNavIndex !== nextNavIndex &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    navList.style.setProperty("--indicator-offset", `${(previousNavIndex - nextNavIndex) * 50}px`);
    navList.classList.add("nav-moving");
    navList.addEventListener("animationend", () => {
      navList.classList.remove("nav-moving");
      navList.style.removeProperty("--indicator-offset");
    }, { once: true });
  }
  for (const form of root.querySelectorAll("form[id]")) {
    const formDraft = drafts.get(formKey(form));
    if (!formDraft) continue;
    for (const draft of formDraft) {
      const element = form.elements.namedItem(draft.name);
      if (!element || element.disabled) continue;
      if (draft.type === "checkbox" || draft.type === "radio") element.checked = draft.checked;
      else if (draft.type !== "hidden") element.value = draft.value;
    }
  }
  let focusTarget;
  if (focusAction) {
    focusTarget = [...root.querySelectorAll("[data-action]")].find(element =>
      element.dataset.action === focusAction && (!focusId || element.dataset.id === focusId));
  } else if (focusPage) {
    focusTarget = [...root.querySelectorAll("[data-page]")].find(element => element.dataset.page === focusPage);
  } else if (focusName) {
    focusTarget = [...root.querySelectorAll("[name]")].find(element => element.name === focusName);
  }
  focusTarget?.focus({ preventScroll: true });
  if (animatePage) {
    root.querySelector(".page-content")?.classList.add("page-enter");
  }
  if (page === "settings") {
    updateStorageUsage();
  }
  if (animatePage && page === "dashboard") playDashboardEntrance();
  const dialog = root.querySelector("#completion-dialog");
  if (dialog && !dialog.open) {
    dialog.showModal();
    dialog.querySelector(".dialog-close")?.focus();
    dialog.addEventListener("cancel", event => {
      event.preventDefault();
      completionCelebration = null;
      render();
    }, { once: true });
  }
}

async function updateStorageUsage() {
  const node = document.querySelector("#storage-usage");
  if (!node) return;
  if (!navigator.storage?.estimate) {
    node.textContent = "Not available in this browser";
    return;
  }
  try {
    const { usage, quota } = await navigator.storage.estimate();
    const format = bytes => {
      if (!Number.isFinite(bytes)) return "Unknown";
      if (bytes < 1024) return `${Math.round(bytes)} B`;
      if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
      return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
    };
    if (node.isConnected) node.textContent = `${format(usage)} of ${format(quota)}`;
  } catch {
    if (node.isConnected) node.textContent = "Unavailable";
  }
}

function setPage(next) {
  const navigate = () => {
    const previousPage = page;
    if (previousPage === "dashboard" && next !== "dashboard") dashboardEntrancePlayed = false;
    page = next;
    pageEntranceEnabled = previousPage !== next;
    render({ animatePage: pageEntranceEnabled });
    pageEntranceEnabled = false;
    if (next === "settings") loadGeminiStatus();
    window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  };
  clearTimeout(pageTransitionTimer);
  if (drawerOpen) {
    setDrawer(false);
    pageTransitionTimer = setTimeout(navigate, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 320);
  } else {
    navigate();
  }

  async function loadGeminiStatus() {
    try {
      const response = await fetch("/api/gemini/status", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok || !Array.isArray(payload.catalogue)) return;
      geminiStatus = payload;
      geminiCatalogue = payload.catalogue.map(model => [model.id, model.name]);
      if (page === "settings") render();
    } catch {
      geminiStatus = { discovery: { error: "Live model discovery failed." } };
    }
  }
}

function setDrawer(open) {
  drawerOpen = open;
  document.querySelector(".app-shell")?.classList.toggle("drawer-open", open);
  if (open) requestAnimationFrame(() => setTimeout(() => document.querySelector(".nav-list .nav-item")?.focus(), 0));
  else document.querySelector(".mobile-menu")?.focus({ preventScroll: true });
}

function safeUrl(value) {
  if (!value) return "";
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

function downloadJson(value, filename) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function exportableState() {
  const settings = Object.fromEntries(Object.keys(defaults.settings)
    .filter(key => Object.hasOwn(state.settings, key))
    .map(key => [key, state.settings[key]]));
  const completions = Object.fromEntries(Object.entries(state.completions).map(([id, record]) => [id, {
    completedAt: record.completedAt,
    allocatedDays: record.allocatedDays,
    actualDays: record.actualDays,
    startDate: record.startDate,
    plannedDue: record.plannedDue
  }]));
  return {
    version: 1,
    tasks: { ...defaults.tasks, ...state.tasks },
    activeMilestone: state.activeMilestone,
    completions,
    completionHistory: state.completionHistory.map(record => ({
      milestoneId: record.milestoneId,
      completedAt: record.completedAt,
      allocatedDays: record.allocatedDays,
      actualDays: record.actualDays,
      startDate: record.startDate,
      plannedDue: record.plannedDue,
      ...(record.reopenedAt ? { reopenedAt: record.reopenedAt } : {})
    })),
    taskEvents: state.taskEvents.map(event => ({
      taskId: event.taskId, completed: event.completed, date: event.date, at: event.at
    })),
    diary: state.diary.map(entry => ({
      id: entry.id, date: entry.date, studied: entry.studied, understood: entry.understood,
      problems: entry.problems, tomorrow: entry.tomorrow, createdAt: entry.createdAt, updatedAt: entry.updatedAt
    })),
    timeEntries: state.timeEntries.map(entry => ({
      id: entry.id, date: entry.date, minutes: entry.minutes, description: entry.description,
      updatedAt: entry.updatedAt || entry.date
    })),
    timer: {
      running: state.timer.running, startedAt: state.timer.startedAt, accumulatedMs: state.timer.accumulatedMs
    },
    resources: state.resources.map(resource => ({
      id: resource.id, title: resource.title, type: resource.type, url: resource.url,
      author: resource.author, notes: resource.notes, tags: [...resource.tags],
      dateAdded: resource.dateAdded, updatedAt: resource.updatedAt,
      publicationYear: resource.publicationYear ?? null,
      publicationDate: resource.publicationDate ?? null,
      publisher: resource.publisher ?? null,
      journalName: resource.journalName ?? null,
      doi: resource.doi ?? null,
      isbn: resource.isbn ?? null,
      subject: resource.subject ?? null,
      language: resource.language ?? null,
      sourceName: resource.sourceName ?? null,
      aiConfidence: resource.aiConfidence ?? null,
      aiVerifiedFields: [...(resource.aiVerifiedFields || [])]
    })),
    settings
  };
}

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(year, month - 1, day, 12);
  return parsed.getFullYear() === year && parsed.getMonth() === month - 1 && parsed.getDate() === day;
}

function validateBackup(data) {
  if (!data || data.format !== "my-project-backup" || data.version !== 1 || !data.state || typeof data.state !== "object") {
    throw new Error("This file is not a supported My Project backup.");
  }
  if (data.state.version !== 1 || !data.state.tasks || !data.state.settings || !Array.isArray(data.state.diary) ||
      !Array.isArray(data.state.timeEntries) || !Array.isArray(data.state.resources) ||
      !Array.isArray(data.state.taskEvents) || !Array.isArray(data.state.completionHistory) ||
      !data.state.completions || typeof data.state.completions !== "object" ||
      !data.state.timer || typeof data.state.timer !== "object" ||
      !ROADMAP.some(item => item.id === data.state.activeMilestone)) {
    throw new Error("The backup is missing required application data.");
  }
  if (Object.keys(data.state.tasks).length !== TASKS.length ||
      Object.keys(data.state.tasks).some(id => !Object.hasOwn(defaults.tasks, id))) {
    throw new Error("The backup contains task IDs that do not match this roadmap version.");
  }
  if (Object.values(data.state.tasks).some(value => typeof value !== "boolean")) {
    throw new Error("The backup contains an invalid task completion value.");
  }
  if (data.state.diary.some(entry => !entry || !entry.id || !validDate(entry.date) || !Number.isFinite(Date.parse(entry.createdAt)) ||
      !Number.isFinite(Date.parse(entry.updatedAt)) ||
      ["studied", "understood", "problems", "tomorrow"].some(key => typeof entry[key] !== "string" || entry[key].length > 4000))) {
    throw new Error("The backup contains an invalid diary entry.");
  }
  if (data.state.timeEntries.some(row => !row || !row.id || !validDate(row.date) ||
      !Number.isInteger(row.minutes) || row.minutes < 0 ||
      typeof row.description !== "string")) {
    throw new Error("The backup contains an invalid time record.");
  }
  const resourceTypes = ["Book", "PDF", "YouTube video", "YouTube playlist", "Lecture notes", "Website", "Research paper", "Other"];
  if (data.state.resources.some(item => !item || !item.id || !item.title || typeof item.title !== "string" ||
      !resourceTypes.includes(item.type) || !validDate(item.dateAdded) || !Array.isArray(item.tags) ||
      item.tags.some(tag => typeof tag !== "string") || (item.url && !safeUrl(item.url)) ||
      typeof item.author !== "string" || typeof item.notes !== "string")) {
    throw new Error("The backup contains an invalid resource.");
  }
  const importedSettings = data.state.settings;
  if (!["light", "dark"].includes(importedSettings.theme) ||
      !["startDate", "deadline", "extensionStart", "extensionEnd"].every(key => validDate(importedSettings[key])) ||
      !Number.isInteger(Number(importedSettings.allocation)) || Number(importedSettings.allocation) < 1 ||
      Number(importedSettings.allocation) > 365 ||
      !["#3157D5","#6557C8","#239E9A","#D94B55"].includes(importedSettings.accent.toUpperCase()) ||
      !["name", "registration", "qwenUrl", "chatgptUrl", "geminiUrl", "reminderTime"].every(key => typeof importedSettings[key] === "string") ||
      typeof importedSettings.reminderEnabled !== "boolean" ||
      (Object.hasOwn(importedSettings, "geminiModel") && typeof importedSettings.geminiModel !== "string") ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(importedSettings.reminderTime) ||
      importedSettings.startDate > importedSettings.deadline ||
      importedSettings.extensionStart > importedSettings.extensionEnd ||
      ["qwenUrl", "chatgptUrl", "geminiUrl"].some(key => importedSettings[key] && !safeUrl(importedSettings[key]))) {
    throw new Error("The backup contains invalid settings.");
  }
  if (Object.entries(data.state.completions).some(([id, record]) =>
    !ROADMAP.some(item => item.id === id) || !record || !Number.isFinite(Date.parse(record.completedAt)) ||
    !Number.isInteger(record.allocatedDays) || record.allocatedDays < 1 ||
    !Number.isInteger(record.actualDays) || record.actualDays < 1 ||
    !validDate(record.startDate) || !validDate(record.plannedDue))) {
    throw new Error("The backup contains invalid milestone completion history.");
  }
  if (data.state.taskEvents.some(event => !event || !Object.hasOwn(defaults.tasks, event.taskId) ||
      typeof event.completed !== "boolean" || !validDate(event.date) || !Number.isFinite(Date.parse(event.at)))) {
    throw new Error("The backup contains invalid task history.");
  }
  if (data.state.completionHistory.some(record => !record ||
      !ROADMAP.some(item => item.id === record.milestoneId) ||
      !Number.isFinite(Date.parse(record.completedAt)) ||
      ((record.allocatedDays !== undefined || record.actualDays !== undefined ||
        record.startDate !== undefined || record.plannedDue !== undefined) &&
       (!Number.isInteger(record.allocatedDays) || record.allocatedDays < 1 ||
        !Number.isInteger(record.actualDays) || record.actualDays < 1 ||
        !validDate(record.startDate) || !validDate(record.plannedDue))) ||
      (record.reopenedAt && !Number.isFinite(Date.parse(record.reopenedAt))))) {
    throw new Error("The backup contains invalid completion history.");
  }
  if (typeof data.state.timer.running !== "boolean" ||
      (data.state.timer.startedAt !== null && !Number.isFinite(data.state.timer.startedAt)) ||
      !Number.isFinite(data.state.timer.accumulatedMs) || data.state.timer.accumulatedMs < 0 ||
      (data.state.timer.running && data.state.timer.startedAt === null)) {
    throw new Error("The backup contains an invalid timer state.");
  }
  if ([...data.state.diary, ...data.state.resources, ...data.state.timeEntries].some(item => !/^[\w-]+$/.test(item.id))) {
    throw new Error("The backup contains an invalid record ID.");
  }
  for (const records of [data.state.diary, data.state.resources, data.state.timeEntries]) {
    if (new Set(records.map(item => item.id)).size !== records.length) {
      throw new Error("The backup contains duplicate record IDs.");
    }
  }
}

document.addEventListener("click", async event => {
  const pageButton = event.target.closest("[data-page]");
  if (pageButton) {
    event.preventDefault();
    setPage(pageButton.dataset.page);
    return;
  }
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const { action, id } = button.dataset;
  switch (action) {
    case "sync-now":
      await syncNow();
      break;
    case "test-gemini":
      await runGeminiConnectionTest(button);
      break;
    case "connect-drive":
      await syncNow();
      break;
    case "disconnect-drive":
      if (confirm("Disconnect Google Drive? Local data and the Drive backup will be kept.")) await removeGoogleDriveConnection();
      break;
    case "analyze-resource": {
      const form = button.closest("#resource-form");
      const urlInput = form?.elements.namedItem("url");
      const url = safeUrl(urlInput?.value || "");
      if (!url) {
        toast("Enter a valid http or https resource URL before analysis.", "error", { label: "Review URL", run: focusField("resource-form", "url") });
        break;
      }
      button.disabled = true;
      button.innerHTML = "Analyzing...";
      form.querySelectorAll(".field").forEach(field => field.classList.add("ai-shimmer"));
      const status = form.querySelector("#ai-analysis-status");
      if (status) status.textContent = "Fetching and analyzing the resource. This may take a moment.";
      try {
        const result = await analyzeResourceUrl(url, state.settings.geminiModel);
        const metadata = result.metadata;
        const setField = (name, value) => {
          const field = form.elements.namedItem(name);
          if (field) field.value = value ?? "";
        };
        setField("title", metadata.title);
        setField("author", metadata.author || metadata.authors?.join(", "));
        setField("type", metadata.type);
        setField("notes", metadata.description || metadata.abstract);
        setField("publicationYear", metadata.publicationYear);
        setField("publicationDate", metadata.publicationDate);
        setField("publisher", metadata.publisher);
        setField("journalName", metadata.journalName);
        setField("doi", metadata.doi);
        setField("isbn", metadata.isbn);
        setField("subject", metadata.subject);
        setField("language", metadata.language);
        setField("sourceName", metadata.sourceName);
        setField("tags", (metadata.keywords || []).join(", "));
        setField("url", url);
        setField("aiConfidence", result.verification.confidence);
        setField("aiVerifiedFields", (result.verification.verifiedFields || []).join(", "));
        if (status) {
          status.textContent = `AI analysis complete (${result.verification.confidence} confidence). Review and edit all fields before saving.`;
          status.dataset.verification = result.verification.confidence;
        }
        const isPdf = /\.pdf(?:$|[?#])/i.test(url);
        const title = metadata.title || "Untitled PDF";
        const confidence = result.verification.confidence;
        toast(
          isPdf ? `PDF analysed: ${title} (${confidence} confidence)` : "Resource metadata analyzed. Review the fields before saving.",
          isPdf ? "success" : "info"
        );
      } catch (error) {
        if (status) status.textContent = error.message;
        toast(error.message, "error");
      } finally {
        form.querySelectorAll(".field").forEach(field => field.classList.remove("ai-shimmer"));
        button.disabled = false;
        button.innerHTML = `${icon("reports")} Analyze with AI`;
      }
      break;
    }
    case "open-drawer": setDrawer(true); break;
    case "close-drawer": setDrawer(false); break;
    case "toggle-sidebar":
      state.settings.sidebarCollapsed = !state.settings.sidebarCollapsed;
      markSettingsChanged(state, "sidebarCollapsed");
      persist(); render(); break;
    case "theme":
      state.settings.theme = state.settings.theme === "dark" ? "light" : "dark";
      markSettingsChanged(state, "theme");
      persist(); render(); break;
    case "expand-milestone":
      expandedMilestone = expandedMilestone === id ? null : id;
      render(); break;
    case "set-active":
      state.activeMilestone = id;
      persist(); toast("Active milestone updated."); render(); break;
    case "open-tasks":
      if (id !== state.activeMilestone && !confirm("Make this the active milestone and open its tasks?")) break;
      state.activeMilestone = id;
      persist();
      setPage("tasks");
      break;
    case "toggle-subtask":
      if (!collapsedSubtasks.delete(id)) collapsedSubtasks.add(id);
      button.setAttribute("aria-expanded", String(!collapsedSubtasks.has(id)));
      button.querySelector(".chevron")?.classList.toggle("opened", !collapsedSubtasks.has(id));
      button.nextElementSibling?.classList.toggle("open", !collapsedSubtasks.has(id));
      button.nextElementSibling?.setAttribute("aria-hidden", String(collapsedSubtasks.has(id)));
      if (collapsedSubtasks.has(id)) button.nextElementSibling?.setAttribute("inert", "");
      else button.nextElementSibling?.removeAttribute("inert");
      break;
    case "expand-milestone": {
      expandedMilestone = expandedMilestone === id ? null : id;
      for (const card of document.querySelectorAll(".milestone-card")) {
        const head = card.querySelector(".milestone-head");
        const disclosure = card.querySelector(".milestone-disclosure");
        const isOpen = head.dataset.id === expandedMilestone;
        card.classList.toggle("expanded", isOpen);
        head.setAttribute("aria-expanded", String(isOpen));
        head.querySelector(".chevron")?.classList.toggle("opened", isOpen);
        disclosure.classList.toggle("open", isOpen);
        disclosure.setAttribute("aria-hidden", String(!isOpen));
        if (isOpen) disclosure.removeAttribute("inert");
        else disclosure.setAttribute("inert", "");
      }
      break;
    }
    case "reopen-milestone":
      if (confirm("Reopen this milestone? Its completion history will be preserved, and task progress will remain unchanged.")) {
        state.completionHistory.push({ milestoneId: id, ...state.completions[id], reopenedAt: new Date().toISOString() });
        delete state.completions[id];
        state.activeMilestone = id;
        persist(); toast("Milestone reopened. Previous completion history is preserved."); render();
      }
      break;
    case "complete-milestone": {
      const milestone = ROADMAP.find(item => item.id === id);
      if (milestone && allDone(milestone) && !state.completions[id]?.completedAt &&
          confirm(`Record “${milestone.title}” as complete? The completion date and schedule allocation will be saved.`)) {
        saveMilestoneCompletion(milestone);
        render();
        startCelebration(milestone.title, "milestone");
      }
      break;
    }
    case "shortcut-config": setPage("settings"); toast("Add your existing project URL in Settings.", "info"); break;
    case "activate-next":
      if (ROADMAP.some(item => item.id === id) && completionCelebration) {
        state.activeMilestone = id;
        completionCelebration = null;
        persist();
        setPage("tasks");
      }
      break;
    case "dismiss-celebration":
      completionCelebration = null;
      render();
      break;
    case "diary-view": diaryView = button.dataset.view; editingDiary = null; diaryDate = null; render(); break;
    case "new-diary": {
      diaryDate = TODAY();
      const existing = state.diary.find(item => item.date === diaryDate);
      editingDiary = existing?.id || "__new__";
      render();
      break;
    }
    case "new-diary-date":
      diaryDate = button.dataset.date;
      editingDiary = state.diary.find(item => item.date === diaryDate)?.id || "__new__";
      diaryView = "calendar";
      render();
      break;
    case "cancel-diary": editingDiary = null; diaryDate = null; render(); break;
    case "edit-diary": editingDiary = id; render(); document.querySelector("#diary-form")?.scrollIntoView({ behavior: "smooth", block: "start" }); break;
    case "delete-diary":
      if (confirm("Delete this diary entry? This cannot be undone.")) {
        markDeleted(state, "diary", id);
        state.diary = state.diary.filter(item => item.id !== id);
        editingDiary = null; persist(); toast("Diary entry deleted."); render();
      }
      break;
    case "month-prev": diaryMonth.setMonth(diaryMonth.getMonth() - 1); render(); break;
    case "month-next": diaryMonth.setMonth(diaryMonth.getMonth() + 1); render(); break;
    case "timer-start":
      state.timer.running = true; state.timer.startedAt = Date.now(); persist(); render(); break;
    case "timer-pause":
      state.timer.accumulatedMs = elapsedTimer(); state.timer.running = false; state.timer.startedAt = null; persist(); render(); break;
    case "timer-stop": {
      const minutes = Math.round(elapsedTimer() / 60000);
      if (minutes > 0) state.timeEntries.push({ id: crypto.randomUUID(), date: TODAY(), minutes, description: "Timer session" });
      state.timer = { running: false, startedAt: null, accumulatedMs: 0 };
      persist(); toast(minutes ? "Timer session saved." : "Timer reset; sessions under 30 seconds are not logged."); render(); break;
    }
    case "timer-reset":
      if (confirm("Reset the current timer without saving it?")) {
        state.timer = { running: false, startedAt: null, accumulatedMs: 0 }; persist(); render();
      }
      break;
    case "new-resource": editingResource = "__new__"; render(); break;
    case "cancel-resource": editingResource = null; render(); break;
    case "edit-resource": editingResource = id; render(); break;
    case "delete-resource":
      if (confirm("Delete this resource?")) {
        markDeleted(state, "resources", id);
        state.resources = state.resources.filter(item => item.id !== id); editingResource = null;
        persist(); toast("Resource deleted."); render();
      }
      break;
    case "export": {
      downloadJson({
        format: "my-project-backup", version: 1, exportedAt: new Date().toISOString(),
        state: exportableState()
      }, `my-project-backup-${TODAY()}.json`);
      toast("Backup downloaded.");
      break;
    }
    case "clear-data": {
      const typed = prompt("This permanently removes local tasks, diary entries, time records, resources and settings. Cloud data is not affected. Type DELETE to continue.");
      if (typed === "DELETE") {
        clearTimeout(persistTimer);
        clearTimeout(pageTransitionTimer);
        const clearedState = structuredClone(defaults);
        try {
          await replaceState(clearedState);
          state = clearedState; page = "dashboard"; render(); toast("Local application data cleared.");
        } catch (error) {
          toast(`Could not clear local data: ${error.message}`, "error", {
            label: "Try again",
            run: () => document.querySelector('[data-action="clear-data"]')?.click()
          });
        }
      } else if (typed !== null) toast("Data was not cleared. Type DELETE exactly to confirm.", "info");
      break;
    }
    case "save-reminder":
      state.settings.reminderEnabled = document.querySelector("#reminder-enabled")?.checked || false;
      state.settings.reminderTime = document.querySelector("#reminder-time")?.value || "18:00";
      markSettingsChanged(state, "reminderEnabled"); markSettingsChanged(state, "reminderTime");
      persist(); toast("Reminder settings saved."); break;
  }
});

document.addEventListener("pointerdown", event => {
  const target = event.target.closest(".nav-item, .button, .icon-button, .milestone-head, .task-group-head, .task-item, .calendar-day, .segmented button");
  if (!target || event.button !== 0) return;
  const bounds = target.getBoundingClientRect();
  target.style.setProperty("--touch-x", `${event.clientX - bounds.left}px`);
  target.style.setProperty("--touch-y", `${event.clientY - bounds.top}px`);
  target.classList.remove("touch-feedback");
  requestAnimationFrame(() => target.classList.add("touch-feedback"));
  setTimeout(() => target.classList.remove("touch-feedback"), 520);
}, { passive: true });

document.addEventListener("keydown", event => {
  if (event.key === "Escape" && drawerOpen) setDrawer(false);
  if (event.key === "Escape" && celebrationOverlay?.classList.contains("show")) skipCelebration();
});

document.addEventListener("pointerdown", () => {
  if (celebrationOverlay?.classList.contains("show")) skipCelebration();
}, { passive: true });

async function replaceState(nextState) {
  const db = await openDatabase();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(nextState, "state");
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

document.addEventListener("change", async event => {
  const target = event.target;
  if (target.matches("#gemini-model")) {
    state.settings.geminiModel = target.value.trim();
    markSettingsChanged(state, "geminiModel");
    geminiTestResult = null;
    persist();
    renderGeminiStatus();
    return;
  }
  if (target.matches('[data-action="toggle-task"]')) {
    const id = target.dataset.id;
    const milestone = ROADMAP.find(item => item.subtasks.some(subtask => subtask.tasks.some(task => task.id === id)));
    if (!milestone) return;
    const subtask = milestone.subtasks.find(item => item.tasks.some(task => task.id === id));
    const recorded = Boolean(state.completions[milestone.id]?.completedAt);
    if (!target.checked && recorded &&
        !confirm("Unchecking this task reopens the completed milestone. Its history is kept. Continue?")) {
      target.checked = true;
      return;
    }
    state.tasks[id] = target.checked;
    state.taskEvents.push({ taskId: id, completed: target.checked, date: TODAY(), at: new Date().toISOString() });
    if (!target.checked && recorded) {
      state.completionHistory.push({ milestoneId: milestone.id, ...state.completions[milestone.id], reopenedAt: new Date().toISOString() });
      delete state.completions[milestone.id];
      toast("Milestone reopened. Completion history was retained.", "info");
    } else if (target.checked && !recorded) {
      if (allDone(milestone)) {
        if (confirm(`All tasks in “${milestone.title}” are checked. Record this milestone as complete?`)) {
          saveMilestoneCompletion(milestone);
        } else {
          toast("Tasks are checked; milestone completion was not recorded.", "info");
        }
      } else {
        const subtaskDone = subtask.tasks.every(task => state.tasks[task.id]);
        toast(subtaskDone ? "Subtask complete. Nice progress." : "Task checked off. Keep building your understanding.", "celebration");
      }
    }
    persist(); render();
    if (target.checked) {
      const task = TASKS.find(item => item.id === id);
      const subtaskComplete = subtask.tasks.every(taskId => state.tasks[taskId.id]);
      const milestoneComplete = allDone(milestone);
      startCelebration(task?.label || "Task complete", milestoneComplete ? "milestone" : subtaskComplete ? "subtask" : "task");
    }
    const checkedItem = document.querySelector(`.task-item input[data-id="${CSS.escape(id)}"]`)?.closest(".task-item");
    checkedItem?.classList.add("task-check-animated");
    setTimeout(() => checkedItem?.classList.remove("task-check-animated"), 320);
  }
  if (target.matches("#resource-filter")) {
    resourceType = target.value; render();
  }
  if (target.matches("#import-file")) {
    const file = target.files?.[0];
    if (!file) return;
    try {
      const backup = JSON.parse(await file.text());
      validateBackup(backup);
      if (!confirm("Importing replaces all current local application data. This cannot be undone. Continue?")) return;
      clearTimeout(persistTimer);
      const importedState = {
        version: 1,
        revision: 0,
        updatedAt: new Date().toISOString(),
        sync: structuredClone(defaults.sync),
        tasks: { ...defaults.tasks, ...backup.state.tasks },
        activeMilestone: backup.state.activeMilestone,
        completions: backup.state.completions,
        completionHistory: backup.state.completionHistory,
        taskEvents: backup.state.taskEvents,
        diary: backup.state.diary,
        timeEntries: backup.state.timeEntries,
        timer: backup.state.timer,
        resources: backup.state.resources,
        settings: {
          ...defaults.settings,
          ...Object.fromEntries(Object.keys(defaults.settings)
            .filter(key => Object.hasOwn(backup.state.settings, key))
            .map(key => [key, backup.state.settings[key]]))
        }
      };
      await replaceState(importedState);
      state = importedState; render(); toast("Backup imported and local data replaced.");
    } catch (error) {
      toast(`Import failed: ${error.message}`, "error", {
        label: "Choose another backup",
        run: () => document.querySelector("#import-file")?.click()
      });
    } finally {
      target.value = "";
    }
  }
});

document.addEventListener("input", event => {
  if (event.target.matches("#resource-search")) {
    const position = event.target.selectionStart;
    resourceQuery = event.target.value;
    render();
    const search = document.querySelector("#resource-search");
    search?.focus();
    search?.setSelectionRange(position, position);
  }
});

document.addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.target;
  const data = Object.fromEntries(new FormData(form));
  if (form.id === "diary-form") {
    const now = new Date().toISOString();
    const existing = state.diary.find(item => item.id === editingDiary);
    const entry = {
      id: existing?.id || crypto.randomUUID(), date: data.date, studied: data.studied.trim(),
      understood: data.understood.trim(), problems: data.problems.trim(), tomorrow: data.tomorrow.trim(),
      createdAt: existing?.createdAt || now, updatedAt: now
    };
    if (![entry.studied, entry.understood, entry.problems, entry.tomorrow].some(value => value.trim())) {
      toast("Add a note before saving this entry.", "error", { label: "Review diary entry", run: focusField("diary-form", "studied") }); return;
    }
    if (existing) state.diary = state.diary.map(item => item.id === existing.id ? entry : item);
    else state.diary.push(entry);
    editingDiary = null; persist(); toast(existing ? "Diary entry updated." : "Diary entry saved."); render();
  }
  if (form.id === "resource-form") {
    const url = safeUrl(data.url);
    if (data.url && !url) { toast("Enter a valid http or https URL.", "error", { label: "Review URL", run: focusField("resource-form", "url") }); return; }
    const existing = state.resources.find(item => item.id === editingResource);
    const publicationYear = data.publicationYear ? Number(data.publicationYear) : null;
    if (publicationYear !== null && (!Number.isInteger(publicationYear) || publicationYear < 1 || publicationYear > 2100)) {
      toast("Enter a valid publication year.", "error", { label: "Review year", run: focusField("resource-form", "publicationYear") }); return;
    }
    const item = {
      id: existing?.id || crypto.randomUUID(), title: data.title.trim(), type: data.type,
      url, author: data.author.trim(), notes: data.notes.trim(),
      tags: data.tags.split(",").map(tag => tag.trim()).filter(Boolean), dateAdded: existing?.dateAdded || TODAY(),
      updatedAt: new Date().toISOString(),
      publicationYear,
      publicationDate: data.publicationDate.trim() || null,
      publisher: data.publisher.trim() || null,
      journalName: data.journalName.trim() || null,
      doi: data.doi.trim() || null,
      isbn: data.isbn.trim() || null,
      subject: data.subject.trim() || null,
      language: data.language.trim() || null,
      sourceName: data.sourceName.trim() || null,
      aiConfidence: data.aiConfidence || null,
      aiVerifiedFields: data.aiVerifiedFields ? data.aiVerifiedFields.split(",").map(value => value.trim()).filter(Boolean) : []
    };
    if (!item.title) { toast("A resource title is required.", "error", { label: "Add a title", run: focusField("resource-form", "title") }); return; }
    if (existing) state.resources = state.resources.map(row => row.id === existing.id ? item : row);
    else state.resources.push(item);
    editingResource = null; persist(); toast(existing ? "Resource updated." : "Resource added."); render();
  }
  if (form.id === "time-form") {
    const hours = Number(data.hours);
    const minutes = Number(data.minutes);
    if (!validDate(data.date) || !Number.isInteger(hours) || !Number.isInteger(minutes) ||
        hours < 0 || hours > 24 || minutes < 0 || minutes > 59 ||
        hours * 60 + minutes <= 0 || hours * 60 + minutes > 1440) {
      toast("Enter a positive duration with 0–24 hours and 0–59 minutes.", "error", { label: "Review duration", run: focusField("time-form", "hours") }); return;
    }
    state.timeEntries.push({
      id: crypto.randomUUID(), date: data.date, minutes: hours * 60 + minutes,
      description: data.description.trim(), updatedAt: new Date().toISOString()
    });
    persist(); form.reset(); toast("Research time added."); render();
  }
  if (form.id === "profile-form") {
    state.settings.name = data.name.trim(); state.settings.registration = data.registration.trim();
    markSettingsChanged(state, "name"); markSettingsChanged(state, "registration");
    persist(); toast("Profile saved."); render();
  }
  if (form.id === "appearance-form") {
    state.settings.theme = data.theme;
    state.settings.accent = ["#3157D5","#6557C8","#239E9A","#D94B55"].includes(data.accent.toUpperCase())
      ? data.accent.toUpperCase() : defaults.settings.accent;
    markSettingsChanged(state, "theme"); markSettingsChanged(state, "accent");
    persist(); render(); toast("Appearance updated.");
  }
  if (form.id === "schedule-form") {
    if (data.startDate > data.deadline || data.extensionStart > data.extensionEnd) {
      toast("Check that each start date comes before its end date.", "error", {
        label: "Review schedule dates",
        run: focusField("schedule-form", data.startDate > data.deadline ? "startDate" : "extensionStart")
      }); return;
    }
    const changed = ["startDate", "deadline", "extensionStart", "extensionEnd", "allocation"]
      .some(key => String(state.settings[key]) !== String(data[key]));
    if (changed && !confirm("Schedule changes recalculate planned dates only. Actual completion history and the fixed deadline record are preserved. Save these changes?")) return;
    Object.assign(state.settings, {
      startDate: data.startDate, deadline: data.deadline, extensionStart: data.extensionStart,
      extensionEnd: data.extensionEnd, allocation: Math.max(1, Math.min(365, Number(data.allocation)))
    });
    for (const key of ["startDate", "deadline", "extensionStart", "extensionEnd", "allocation"]) {
      markSettingsChanged(state, key);
    }
    persist(); toast("Research schedule updated."); render();
  }
  if (form.id === "shortcuts-form") {
    for (const key of ["qwenUrl", "chatgptUrl", "geminiUrl"]) {
      const valid = safeUrl(data[key]);
      if (data[key] && !valid) {
        toast(`Enter a valid https or http URL for ${key.replace("Url", "")}.`, "error", {
          label: "Review URL", run: focusField("shortcuts-form", key)
        });
        return;
      }
      state.settings[key] = valid;
    }
    for (const key of ["qwenUrl", "chatgptUrl", "geminiUrl"]) markSettingsChanged(state, key);
    persist(); toast("Project conversation links saved."); render();
  }
});

function updateTimerDisplay() {
  if (!state.timer.running || page !== "reports") return;
  const node = document.querySelector("#timer-display");
  if (!node) return;
  const ms = elapsedTimer();
  node.innerHTML = `${String(Math.floor(ms / 3600000)).padStart(2, "0")}<span>:</span>${String(Math.floor((ms % 3600000) / 60000)).padStart(2, "0")}<span>:</span>${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;
}

function checkReminder() {
  const settings = state.settings;
  if (!settings.reminderEnabled || settings.lastReminderDate === TODAY()) return;
  const [hour, minute] = settings.reminderTime.split(":").map(Number);
  const now = new Date();
  if (now.getHours() > hour || (now.getHours() === hour && now.getMinutes() >= minute)) {
    settings.lastReminderDate = TODAY();
    persist();
    toast("A gentle reminder to make space for your research today.", "info");
  }
}

window.addEventListener("online", () => {
  const status = document.querySelector(".connection");
  if (status) status.innerHTML = '<i class="status-dot"></i>Offline-ready';
});
window.addEventListener("offline", () => {
  const status = document.querySelector(".connection");
  if (status) status.innerHTML = '<i class="status-dot offline"></i>Offline';
});
setInterval(updateTimerDisplay, 1000);
setInterval(checkReminder, 15000);

async function start() {
  try {
    await loadState();
  } catch (error) {
    console.error("IndexedDB could not be opened.", error);
    document.querySelector("#app").innerHTML = `<main class="fatal-error"><h1>Local storage is unavailable</h1><p>My Project needs IndexedDB to keep your research data on this device. Enable browser storage and reload.</p></main>`;
    return;
  }
  render();
  checkReminder();
  if ("serviceWorker" in navigator && import.meta.env.PROD) {
    navigator.serviceWorker.register("/service-worker.js").catch(error => console.error("Service worker registration failed.", error));
  }
}

start();
