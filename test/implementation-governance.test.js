"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  assessLaunchReadiness,
  createScopeChangeDraft,
  summarizeScopeImpact
} = require("../public/implementation-governance");

function readyImplementation(overrides = {}) {
  return {
    steps: [{ id: 1, title: "Configure workspace", status: "done" }],
    requirements: [{ id: 1, name: "Project URL", required: true, value: "https://example.test" }],
    success_criteria: "Customer completes a successful test.",
    test_plan: "Run the agreed test cases.",
    acceptance_status: "accepted",
    training_status: "complete",
    support_owner_name: "Support lead",
    support_owner_email: "support@example.test",
    rollback_plan: "Restore the last known working configuration.",
    launchStakeholders: [{ approval_status: "approved" }],
    approvals: [{ stage_gate: "launch", status: "approved" }],
    launchRisks: [],
    sow_scope: "Configure the workspace.",
    sow_milestones: "Configure, test, launch.",
    ...overrides
  };
}

test("launch readiness requires evidence and never makes the launch decision", () => {
  const report = assessLaunchReadiness(readyImplementation());

  assert.equal(report.status, "evidence_complete");
  assert.equal(report.humanDecisionRequired, true);
  assert.equal(report.blockerCount, 0);
  assert.ok(report.summary.includes("person must still approve"));
  assert.equal(report.checks.find((check) => check.id === "scope-baseline").detail,
    "Agreed scope and milestones are recorded for the launch baseline.");
});

test("launch readiness identifies incomplete work, missing inputs, approvals, and severe risks", () => {
  const report = assessLaunchReadiness(readyImplementation({
    steps: [{ id: 1, title: "Configure workspace", status: "in_progress" }],
    requirements: [{ id: 1, name: "Project URL", required: true, value: "" }],
    approvals: [{ stage_gate: "launch", status: "pending" }],
    launchRisks: [{ title: "Security review", severity: "critical", status: "open" }]
  }));
  const blockedIds = report.checks.filter((check) => check.state === "blocked").map((check) => check.id);

  assert.equal(report.status, "blocked");
  assert.ok(blockedIds.includes("tasks"));
  assert.ok(blockedIds.includes("customer-information"));
  assert.ok(blockedIds.includes("stage-approvals"));
  assert.ok(blockedIds.includes("risks"));
});

test("lower-severity open risks require review instead of being called launch blockers", () => {
  const report = assessLaunchReadiness(readyImplementation({
    launchRisks: [{ title: "Documentation follow-up", severity: "medium", status: "mitigating" }]
  }));

  assert.equal(report.status, "review_required");
  assert.equal(report.reviewCount, 1);
});

test("unconfigured customer approvals remain an explicit human-review item", () => {
  const report = assessLaunchReadiness(readyImplementation({
    launchStakeholders: [],
    approvals: []
  }));
  const reviewIds = report.checks.filter((check) => check.state === "review").map((check) => check.id);

  assert.equal(report.status, "review_required");
  assert.ok(reviewIds.includes("stakeholders"));
  assert.ok(reviewIds.includes("stage-approvals"));
  assert.ok(report.summary.includes("human review"));
});

test("scope impact sums recorded task effort and identifies already-linked scope", () => {
  const implementation = {
    target_launch_date: "2027-01-15",
    steps: [
      { id: 10, title: "Add API integration", estimated_duration_days: 3 },
      { id: 11, title: "Import customer data", estimated_duration_days: 2 }
    ],
    changeOrders: [{ status: "pending_client", task_ids: [10] }]
  };
  const impact = summarizeScopeImpact(implementation, [10, 11, 999]);

  assert.equal(impact.taskCount, 2);
  assert.equal(impact.estimatedWorkDays, 5);
  assert.deepEqual(impact.coveredTaskTitles, ["Add API integration"]);
  assert.equal(impact.targetLaunchDate, "2027-01-15");
});

test("scope-change draft cites selected evidence without guessing fee or schedule delay", () => {
  const draft = createScopeChangeDraft({
    target_launch_date: "2027-01-15",
    steps: [{
      id: 10,
      title: "Add API integration",
      description: "Connect the billing endpoint.",
      status: "not_started",
      owner: "Integration lead",
      estimated_duration_days: 3,
      due_at: "2027-01-10"
    }]
  }, [10]);

  assert.equal(draft.title, "Additional scope: 1 task");
  assert.deepEqual(draft.taskIds, [10]);
  assert.match(draft.description, /Connect the billing endpoint/);
  assert.match(draft.description, /3 task-day\(s\)/);
  assert.match(draft.description, /not a calendar-delay forecast/);
  assert.match(draft.description, /confirm contractual scope, exclusions, fee/);
  assert.doesNotMatch(draft.description, /[$]/);
});

test("scope-change draft stays empty when no implementation tasks are selected", () => {
  const draft = createScopeChangeDraft({
    steps: [{ id: 10, title: "Add API integration", estimated_duration_days: 3 }]
  });

  assert.equal(draft.title, "");
  assert.equal(draft.description, "");
  assert.deepEqual(draft.taskIds, []);
});
