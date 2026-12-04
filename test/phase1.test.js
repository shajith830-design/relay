"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  calculateDelayEconomics,
  criticalPathTaskIds,
  overdueCriticalClientTaskIds
} = require("../implementation-scheduling");
const { stagesRequiringApprovalBeforeMove } = require("../stage-gates");

test("critical path identifies the longest unfinished path and overdue client tasks", () => {
  const tasks = [
    { id: 1, status: "done", due_at: "2026-11-01", responsible_party: "client", estimated_duration_days: 1 },
    { id: 2, status: "in_progress", due_at: "2026-11-20", responsible_party: "client", estimated_duration_days: 3 },
    { id: 3, status: "not_started", due_at: "2026-11-25", responsible_party: "relay", estimated_duration_days: 2 },
    { id: 4, status: "not_started", due_at: "2026-11-20", responsible_party: "client", estimated_duration_days: 4 }
  ];
  const dependencies = [
    { implementation_step_id: 2, depends_on_step_id: 1 },
    { implementation_step_id: 3, depends_on_step_id: 2 },
    { implementation_step_id: 4, depends_on_step_id: 2 }
  ];
  const critical = criticalPathTaskIds(tasks, dependencies);
  assert.deepEqual([...critical].sort((a, b) => a - b), [2, 4]);
  assert.deepEqual(
    [...overdueCriticalClientTaskIds(tasks, dependencies, "2026-11-23")].sort((a, b) => a - b),
    [2, 4]
  );
});

test("delay economics separates recorded shifts, forecast risk, and delivery cost", () => {
  const result = calculateDelayEconomics({
    baseline: {
      baseline_date: "2026-11-20",
      source: "audit_history",
      captured_at: "2026-10-01T10:00:00Z",
      source_audit_id: 17
    },
    targetLaunchDate: "2026-11-25",
    projectedGoLiveDate: "2026-11-28",
    shiftHistory: { confirmed_shift_days: "3", shifted_task_count: "2", last_shift_date: "2026-11-18" },
    tasks: [
      { id: 1, status: "in_progress", due_at: "2026-11-19", is_blocked: false, estimated_duration_days: 2 },
      { id: 2, status: "not_started", due_at: "2026-11-30", is_blocked: true, estimated_duration_days: 1 }
    ],
    dependencies: [{ implementation_step_id: 2, depends_on_step_id: 1 }],
    asOfDate: "2026-11-23",
    financialAvailable: true,
    timeTotals: { logged_minutes: "120", delivery_cost: "250.5", unpriced_minutes: "30" }
  });

  assert.equal(result.targetOffsetDays, 5);
  assert.equal(result.projectedOffsetDays, 8);
  assert.equal(result.confirmedSlippage.days, 3);
  assert.equal(result.forecast.status, "at_risk");
  assert.equal(result.forecast.overdueCount, 1);
  assert.equal(result.forecast.blockedCount, 1);
  assert.deepEqual(result.deliveryCost, {
    recordedCost: 250.5,
    loggedMinutes: 120,
    unpricedMinutes: 30
  });
});

test("delay economics distinguishes missing schedule data and invalid dependency graphs", () => {
  const base = {
    baseline: null,
    targetLaunchDate: "",
    projectedGoLiveDate: "",
    shiftHistory: { confirmed_shift_days: 0, shifted_task_count: 0, last_shift_date: null },
    dependencies: [],
    asOfDate: "2026-11-23",
    financialAvailable: false,
    timeTotals: { logged_minutes: 0, delivery_cost: 0, unpriced_minutes: 0 }
  };
  const missingDates = calculateDelayEconomics({
    ...base,
    tasks: [{ id: 1, status: "not_started", due_at: "", is_blocked: false }]
  });
  assert.equal(missingDates.forecast.status, "insufficient_data");
  assert.equal(missingDates.deliveryCost, null);

  const invalidGraph = calculateDelayEconomics({
    ...base,
    tasks: [
      { id: 1, status: "not_started", due_at: "2026-11-30", estimated_duration_days: 1 },
      { id: 2, status: "not_started", due_at: "2026-11-30", estimated_duration_days: 1 }
    ],
    dependencies: [
      { implementation_step_id: 1, depends_on_step_id: 2 },
      { implementation_step_id: 2, depends_on_step_id: 1 }
    ]
  });
  assert.equal(invalidGraph.forecast.status, "unavailable");
});

test("Phase 1 migration adds scoped delegation, change orders, shift ledger, and audit retention", () => {
  const migration = fs.readFileSync(path.join(__dirname, "..", "migrations", "013_phase1_critical_path_change_orders_delegation.sql"), "utf8");
  assert.match(migration, /product_change_orders/);
  assert.match(migration, /product_customer_task_delegations/);
  assert.match(migration, /product_implementation_go_live_shifts/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS audit_logs/);
  assert.match(migration, /prevent_audit_log_mutation/);
  assert.match(migration, /pending_client/);
});

test("rejected change orders release their linked tasks", () => {
  const routes = fs.readFileSync(path.join(__dirname, "..", "product-routes.js"), "utf8");
  assert.doesNotMatch(routes, /co\.status IN \('pending_client', 'rejected'\)/);
  assert.match(routes, /co\.status = 'pending_client'/);
});

test("stage gates require approvals only for stages being passed", () => {
  assert.deepEqual(stagesRequiringApprovalBeforeMove("kickoff", "configuration"), ["kickoff"]);
  assert.deepEqual(stagesRequiringApprovalBeforeMove("testing", "launch"), ["testing"]);
  assert.deepEqual(stagesRequiringApprovalBeforeMove("kickoff", "complete"),
    ["kickoff", "configuration", "testing", "launch", "hypercare"]);
  assert.deepEqual(stagesRequiringApprovalBeforeMove("launch", "testing"), []);
  assert.equal(stagesRequiringApprovalBeforeMove("unknown", "launch"), null);
});

test("stage-gated approval migration assigns legacy approvals and validates stage values", () => {
  const migration = fs.readFileSync(path.join(__dirname, "..", "migrations", "019_stage_gated_approvals.sql"), "utf8");
  assert.match(migration, /SET stage_gate = implementation\.stage_gate_status/);
  assert.match(migration, /stage_gate IN \('kickoff', 'configuration', 'testing', 'launch', 'hypercare', 'complete'\)/);
  assert.match(migration, /product_approval_requests_gate_status_idx/);
});

test("Phase 4 migration preserves date-baseline provenance and audits historical backfills", () => {
  const migration = fs.readFileSync(
    path.join(__dirname, "..", "migrations", "025_explainable_delay_economics.sql"),
    "utf8"
  );
  assert.match(migration, /audit_history/);
  assert.match(migration, /rollout_snapshot/);
  assert.match(migration, /source_audit_id/);
  assert.match(migration, /implementation\.target_date_baseline_backfilled/);
  const worker = fs.readFileSync(path.join(__dirname, "..", "cloudflare-worker.mjs"), "utf8");
  assert.match(worker, /025_explainable_delay_economics\.sql/);
});
