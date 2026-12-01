"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { buildOperationsReport } = require("../public/operations-report");

test("operations report counts recorded risks and prepares a privacy-safe aggregate summary", () => {
  const report = buildOperationsReport({
    activeImplementations: "3",
    openTasks: 12,
    blockedTasks: 2,
    overdueTasks: 1,
    implementationsMissingInputs: 1,
    pendingApprovals: 4,
    failedSyncs: 2,
    failedDeliveries: 0
  }, "2026-12-01T10:00:00Z");

  assert.equal(report.generatedAt, "2026-12-01T10:00:00.000Z");
  assert.deepEqual(report.metrics, {
    activeImplementations: 3,
    openTasks: 12,
    blockedTasks: 2,
    overdueTasks: 1,
    implementationsMissingInputs: 1,
    pendingApprovals: 4,
    failedSyncs: 2,
    failedDeliveries: 0
  });
  assert.match(report.attention.join(" "), /blocked task/i);
  assert.match(report.attention.join(" "), /integration sync/i);
  assert.match(report.shareText, /2 blocked, 1 overdue/);
  assert.match(report.shareText, /no customer names, credentials, or financial data/i);
  assert.doesNotMatch(report.shareText, /Example Corp|password|token/i);
});

test("operations report marks an empty snapshot without manufacturing activity", () => {
  const report = buildOperationsReport({}, "2026-12-01T10:00:00Z");

  assert.equal(report.metrics.openTasks, 0);
  assert.deepEqual(report.attention, [
    "No blockers, overdue work, missing inputs, or failed connections were recorded in this snapshot."
  ]);
  assert.throws(() => buildOperationsReport({}, "not a date"), /valid date/);
});

test("operations report pluralizes failed notification deliveries correctly", () => {
  const report = buildOperationsReport({ failedDeliveries: 2 }, "2026-12-01T10:00:00Z");

  assert.match(report.attention.join(" "), /2 notification deliveries need review/);
});
