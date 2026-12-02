"use strict";

const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");

const productScript = readFileSync(path.join(__dirname, "..", "public", "product.js"), "utf8");
const productHtml = readFileSync(path.join(__dirname, "..", "public", "product.html"), "utf8");
const productCss = readFileSync(path.join(__dirname, "..", "public", "product.css"), "utf8");
const loadWorkspaceSource = productScript.match(/async function loadWorkspace\(\) \{[\s\S]*?\n\}/)?.[0];
assert.ok(loadWorkspaceSource, "product.js should define loadWorkspace");
const showProcessWorkspaceSource = productScript.match(/async function showProcessWorkspace\(\) \{[\s\S]*?\n\}/)?.[0];
assert.ok(showProcessWorkspaceSource, "product.js should define showProcessWorkspace");
const removeDeletedProcessSource = productScript.match(/function removeDeletedProcess\(processId\) \{[\s\S]*?\n\}/)?.[0];
assert.ok(removeDeletedProcessSource, "product.js should define removeDeletedProcess");
const renderWorkspaceCircuitBoardSource = productScript.match(/function renderWorkspaceCircuitBoard\(implementations, activeCount, needsAttention\) \{[\s\S]*?\n\}/)?.[0];
assert.ok(renderWorkspaceCircuitBoardSource, "product.js should define renderWorkspaceCircuitBoard");

function renderWorkspaceCircuitBoard({ implementations = [], activeCount = 0, needsAttention = 0 } = {}) {
  const elements = {
    "workspace-signal-path": { innerHTML: "" },
    "workspace-circuit-status": { textContent: "", dataset: {} },
    "workspace-circuit-footnote": { textContent: "" }
  };
  const context = {
    document: { getElementById: (id) => elements[id] },
    escapeHtml: (value) => String(value)
  };
  runInNewContext(
    `${renderWorkspaceCircuitBoardSource}; renderWorkspaceCircuitBoard(implementations, activeCount, needsAttention);`,
    { ...context, implementations, activeCount, needsAttention }
  );
  return elements;
}

test("the login form waits while an existing session is checked", () => {
  const bootstrap = productHtml.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(bootstrap, "product.html should define its initial loading state");
  const classes = new Set();
  const context = {
    URLSearchParams,
    window: { location: { search: "", protocol: "https:" } },
    document: { documentElement: { classList: { add: (value) => classes.add(value) } } }
  };
  runInNewContext(bootstrap, context);

  assert.ok(classes.has("auth-session-checking"));
  assert.match(productHtml, /id="session-loading-screen"[^>]*role="status"/);
  assert.match(productCss, /html\.auth-session-checking #auth-screen\s*\{\s*display:\s*none;\s*\}/);
  assert.match(productCss, /html\.auth-session-checking #session-loading-screen\s*\{\s*display:\s*grid;\s*\}/);
  assert.equal((productScript.match(/classList\.remove\("auth-session-checking"\)/g) || []).length, 2);
});

function createWorkspaceLoader() {
  const requests = [];
  const rendered = [];
  const state = { data: { version: "initial", processes: [] }, selectedProcessId: null };
  const dirtyScopes = new Set();
  const deletedProcessIds = new Set();
  const document = { getElementById: () => ({ textContent: "" }) };
  const context = {
    URLSearchParams,
    document,
    deletedProcessIds,
    dirtyScopes,
    confirmDiscardChanges: () => dirtyScopes.size === 0,
    clearSelectedProcess: () => {},
    api: () => new Promise((resolve) => requests.push(resolve)),
    loadOperationsReport: async () => {},
    renderWorkspace: () => rendered.push(state.data),
    setView: () => {},
    state,
    window: { location: { search: "" }, history: { replaceState: () => {} } }
  };
  runInNewContext(`let workspaceLoadRequestId = 0;\n${loadWorkspaceSource}; globalThis.loadWorkspace = loadWorkspace;`, context);
  return { deletedProcessIds, dirtyScopes, loadWorkspace: context.loadWorkspace, rendered, requests, state };
}

test("an empty workspace does not show clear checks before work exists", () => {
  const elements = renderWorkspaceCircuitBoard();
  const path = elements["workspace-signal-path"].innerHTML;

  assert.equal((path.match(/workspace-signal-step connected/g) || []).length, 0);
  assert.equal((path.match(/workspace-signal-step idle/g) || []).length, 4);
  assert.doesNotMatch(path, /workspace-progress-light|0%/);
  assert.match(path, /<span class="workspace-signal-light" aria-hidden="true">2<\/span>/);
  assert.match(path, /no tasks to assign/);
  assert.match(path, /no customer plans to review/);
  assert.equal(elements["workspace-circuit-status"].textContent, "No customer plans yet · signal awaiting activity");
  assert.equal(elements["workspace-circuit-status"].dataset.level, "idle");
});

test("recorded customer work shows clear indicators when it has no attention flags", () => {
  const elements = renderWorkspaceCircuitBoard({
    implementations: [{ total_steps: 2, completed_steps: 1, unowned_steps: 0 }],
    activeCount: 1
  });
  const path = elements["workspace-signal-path"].innerHTML;

  assert.equal((path.match(/workspace-signal-step connected/g) || []).length, 3);
  assert.match(path, /workspace-progress-light/);
  assert.match(path, />50%<\/span>/);
  assert.match(path, /workspace-signal-step current/);
  assert.equal(elements["workspace-circuit-status"].textContent, "No tracked flags · signal steady");
  assert.equal(elements["workspace-circuit-status"].dataset.level, "clear");
});

test("a late workspace refresh cannot overwrite newer data", async () => {
  const loader = createWorkspaceLoader();
  const olderRefresh = loader.loadWorkspace();
  const newerRefresh = loader.loadWorkspace();
  const newestData = { version: "newest", processes: [] };

  loader.requests[1](newestData);
  await newerRefresh;
  loader.requests[0]({ version: "stale", processes: [] });
  await olderRefresh;

  assert.equal(loader.state.data, newestData);
  assert.deepEqual(loader.rendered, [newestData]);
});

test("a workspace refresh does not overwrite edits made while it was loading", async () => {
  const loader = createWorkspaceLoader();
  const originalData = loader.state.data;
  const pendingRefresh = loader.loadWorkspace();
  loader.dirtyScopes.add("process-step");

  loader.requests[0]({ version: "remote", processes: [] });
  assert.equal(await pendingRefresh, false);

  assert.equal(loader.state.data, originalData);
  assert.deepEqual(loader.rendered, []);
});

test("the process workspace opens immediately and refreshes its map list", async () => {
  const events = [];
  const state = {
    data: { processes: [{ id: 7 }] },
    selectedProcessId: 7,
    process: null
  };
  const context = {
    state,
    loadWorkspace: async () => {
      events.push("refresh");
      state.data.processes = [];
      state.selectedProcessId = null;
      return true;
    },
    setView: (name) => {
      events.push(`view:${name}`);
      return true;
    },
    focusProcessCreation: () => events.push("focus-create"),
    loadProcess: async (id) => events.push(`load:${id}`)
  };
  runInNewContext(
    `let processWorkspaceLoadPromise = null;\n${showProcessWorkspaceSource}; globalThis.showProcessWorkspace = showProcessWorkspace;`,
    context
  );

  assert.equal(await context.showProcessWorkspace(), true);
  assert.deepEqual(events, ["view:processes", "refresh", "focus-create"]);
});

test("reopening the process workspace reloads the selected map details", async () => {
  const events = [];
  const process = { id: 7 };
  const context = {
    state: {
      data: { processes: [process] },
      selectedProcessId: 7,
      process
    },
    loadWorkspace: async () => {
      events.push("refresh");
      return true;
    },
    setView: (name) => {
      events.push(`view:${name}`);
      return true;
    },
    focusProcessCreation: () => events.push("focus-create"),
    loadProcess: async (id) => events.push(`load:${id}`)
  };
  runInNewContext(
    `let processWorkspaceLoadPromise = null;\n${showProcessWorkspaceSource}; globalThis.showProcessWorkspace = showProcessWorkspace;`,
    context
  );

  assert.equal(await context.showProcessWorkspace(), true);
  assert.deepEqual(events, ["view:processes", "refresh", "load:7"]);
});

test("repeated process-map clicks share the in-flight workspace refresh", async () => {
  const events = [];
  let resolveRefresh;
  const process = { id: 7 };
  const context = {
    state: {
      data: { processes: [process] },
      selectedProcessId: 7,
      process
    },
    loadWorkspace: () => {
      events.push("refresh");
      return new Promise((resolve) => { resolveRefresh = resolve; });
    },
    setView: (name) => {
      events.push(`view:${name}`);
      return true;
    },
    focusProcessCreation: () => events.push("focus-create"),
    loadProcess: async (id) => events.push(`load:${id}`)
  };
  runInNewContext(
    `let processWorkspaceLoadPromise = null;\n${showProcessWorkspaceSource}; globalThis.showProcessWorkspace = showProcessWorkspace;`,
    context
  );

  const firstOpen = context.showProcessWorkspace();
  const secondOpen = context.showProcessWorkspace();
  assert.deepEqual(events, ["view:processes", "refresh", "view:processes"]);
  resolveRefresh(true);

  assert.deepEqual(await Promise.all([firstOpen, secondOpen]), [true, true]);
  assert.deepEqual(events, ["view:processes", "refresh", "view:processes", "load:7"]);
});

test("a successful process deletion removes it even if later workspace data is stale", () => {
  const state = {
    data: { processes: [{ id: 7 }, { id: 8 }] },
    selectedProcessId: 7,
    process: { id: 7 },
    editingStepId: 3
  };
  const deletedProcessIds = new Set();
  const rendered = [];
  const context = {
    state,
    deletedProcessIds,
    clearSelectedProcess: () => {
      state.selectedProcessId = null;
      state.process = null;
      state.editingStepId = null;
    },
    renderProcesses: () => rendered.push(state.data.processes.map((process) => process.id))
  };
  runInNewContext(
    `${removeDeletedProcessSource}; globalThis.removeDeletedProcess = removeDeletedProcess;`,
    context
  );

  context.removeDeletedProcess(7);

  assert.deepEqual(state.data.processes.map((process) => process.id), [8]);
  assert.equal(state.selectedProcessId, null);
  assert.equal(state.process, null);
  assert.equal(deletedProcessIds.has(7), true);
  assert.deepEqual(rendered, [[8]]);
});

test("a stale workspace response cannot restore a process deleted in this session", async () => {
  const loader = createWorkspaceLoader();
  loader.deletedProcessIds.add(7);
  const refresh = loader.loadWorkspace();
  loader.requests[0]({ version: "stale", processes: [{ id: 7 }, { id: 8 }] });

  assert.equal(await refresh, true);
  assert.deepEqual(loader.state.data.processes, [{ id: 8 }]);
});
