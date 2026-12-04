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
const renderWorkspaceMetricsSource = productScript.match(/function renderWorkspaceMetrics\(implementations, activeCount, needsAttention\) \{[\s\S]*?\n\}/)?.[0];
assert.ok(renderWorkspaceMetricsSource, "product.js should define renderWorkspaceMetrics");
const renderCrmImportDraftsSource = productScript.match(/function renderCrmImportDrafts\(drafts, enabled\) \{[\s\S]*?\n\}/)?.[0];
assert.ok(renderCrmImportDraftsSource, "product.js should define renderCrmImportDrafts");
const escapeHtmlSource = productScript.match(/function escapeHtml\(value\) \{[\s\S]*?\n\}/)?.[0];
assert.ok(escapeHtmlSource, "product.js should define escapeHtml");

function renderWorkspaceMetrics({ implementations = [], activeCount = 0, needsAttention = 0 } = {}) {
  const elements = {
    "workspace-overview-metrics": { innerHTML: "" },
    "workspace-overview-status": { textContent: "", dataset: {} }
  };
  const context = {
    document: { getElementById: (id) => elements[id] },
    escapeHtml: (value) => String(value)
  };
  runInNewContext(
    `${renderWorkspaceMetricsSource}; renderWorkspaceMetrics(implementations, activeCount, needsAttention);`,
    { ...context, implementations, activeCount, needsAttention }
  );
  return elements;
}

function renderCrmImportDrafts(drafts, enabled) {
  const elements = {
    "crm-import-review-panel": { hidden: true },
    "crm-import-draft-list": { innerHTML: "" },
    "crm-import-review-status": {
      textContent: "",
      setAttribute(name, value) { this[name] = value; }
    }
  };
  const context = {
    document: { getElementById: (id) => elements[id] }
  };
  runInNewContext(
    `${escapeHtmlSource};\n${renderCrmImportDraftsSource};\nrenderCrmImportDrafts(drafts, enabled);`,
    { ...context, drafts, enabled }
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

test("CRM import drafts show source and template facts without rendering untrusted text", () => {
  const elements = renderCrmImportDrafts([
    {
      id: 1,
      provider: "hubspot",
      source_record_id: "deal-42",
      source_record_name: "<img src=x onerror=alert(1)>",
      source_facts: {
        dealName: "Pilot deal",
        pipelineId: "pipeline-1",
        stageId: "closed-won",
        companyName: "Example Company"
      },
      template_snapshot: {
        templates: [{ name: "Onboarding template" }],
        steps: [{ title: "Verify access" }]
      },
      status: "pending_review"
    },
    {
      id: 2,
      provider: "salesforce",
      source_record_id: "opportunity-42",
      source_record_name: "Pilot opportunity",
      source_facts: {
        accountName: "Example Account",
        productSkus: ["SKU-1"],
        templateMappings: [{ sku: "SKU-1", templateName: "Sales onboarding" }]
      },
      template_snapshot: {
        templates: [{ name: "Sales onboarding" }],
        steps: [{ title: "Configure account" }]
      },
      status: "pending_review"
    }
  ], true);
  const rendered = elements["crm-import-draft-list"].innerHTML;

  assert.equal(elements["crm-import-review-panel"].hidden, false);
  assert.equal(elements["crm-import-review-status"].role, "status");
  assert.match(rendered, /Example Company/);
  assert.match(rendered, /Onboarding template/);
  assert.match(rendered, /Verify access/);
  assert.match(rendered, /SKU-1 → Sales onboarding/);
  assert.match(rendered, /Configure account/);
  assert.match(rendered, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(rendered, /<img src=x/);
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

test("the redesigned workspace overview uses neutral values until work exists", () => {
  const elements = renderWorkspaceMetrics();
  const metrics = elements["workspace-overview-metrics"].innerHTML;

  assert.equal((metrics.match(/class="workspace-overview-metric"/g) || []).length, 4);
  assert.equal((metrics.match(/data-state="idle"/g) || []).length, 4);
  assert.match(metrics, /<strong>—<\/strong>/);
  assert.doesNotMatch(metrics, /0%/);
  assert.match(metrics, /No plans started yet/);
  assert.match(metrics, /Waiting for the first task/);
  assert.match(metrics, /No tasks to assign/);
  assert.match(metrics, /No customer plans to review/);
  assert.equal(elements["workspace-overview-status"].textContent, "Waiting for your first customer plan");
  assert.equal(elements["workspace-overview-status"].dataset.level, "idle");
  assert.match(productHtml, /Operations at a glance/);
  assert.doesNotMatch(productHtml, /METAPHOR ONLY|Electrical component visual metaphor/);
});

test("the workspace overview shows task completion and clear status from recorded work", () => {
  const elements = renderWorkspaceMetrics({
    implementations: [{ total_steps: 2, completed_steps: 1, unowned_steps: 0 }],
    activeCount: 1
  });
  const metrics = elements["workspace-overview-metrics"].innerHTML;

  assert.match(metrics, /data-workspace-filter="all"/);
  assert.match(metrics, /data-state="current"/);
  assert.match(metrics, /50% of tasks complete/);
  assert.match(metrics, /style="width: 50%"/);
  assert.match(metrics, /data-state="clear"/);
  assert.equal(elements["workspace-overview-status"].textContent, "Workspace on track");
  assert.equal(elements["workspace-overview-status"].dataset.level, "clear");
});

test("workspace metrics flag attention and preserve implementation filters", () => {
  const elements = renderWorkspaceMetrics({
    implementations: [{ total_steps: 3, completed_steps: 1, unowned_steps: 2 }],
    activeCount: 1,
    needsAttention: 1
  });
  const metrics = elements["workspace-overview-metrics"].innerHTML;

  assert.match(metrics, /data-workspace-filter="unassigned" data-state="attention"/);
  assert.match(metrics, /data-workspace-filter="yes" data-state="attention"/);
  assert.equal(elements["workspace-overview-status"].textContent, "1 implementation needs review");
  assert.equal(elements["workspace-overview-status"].dataset.level, "attention");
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
