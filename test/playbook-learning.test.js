"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  MIN_COMPARABLE_IMPLEMENTATIONS,
  buildPlaybookLearningReport
} = require("../public/playbook-learning");

function cohort(count = MIN_COMPARABLE_IMPLEMENTATIONS) {
  return Array.from({ length: count }, (_, index) => ({
    id: index + 1,
    createdAt: "2026-01-01T00:00:00.000Z"
  }));
}

function transitionsFor(implementations) {
  const transitions = [];
  for (const implementation of implementations) {
    const start = Date.parse(implementation.createdAt);
    const add = (fromStage, toStage, days) => transitions.push({
      implementationId: implementation.id,
      fromStage,
      toStage,
      at: new Date(start + days * 86400000).toISOString()
    });
    add("kickoff", "configuration", 2);
    add("configuration", "testing", 10);
    add("testing", "launch", 12);
    add("launch", "complete", 14);
  }
  return transitions;
}

function repeatedTaskSignals(implementations) {
  return implementations.slice(0, 3).flatMap((implementation) => {
    const start = Date.parse(implementation.createdAt);
    const at = (days) => new Date(start + days * 86400000).toISOString();
    return [
      {
        implementationId: implementation.id,
        taskId: implementation.id * 10,
        statusBefore: "in_progress",
        status: "in_progress",
        blockedBefore: false,
        isBlocked: true,
        blockerCategory: "customer_input",
        stage: "kickoff",
        at: at(1)
      },
      {
        implementationId: implementation.id,
        taskId: implementation.id * 10,
        statusBefore: "in_progress",
        status: "in_progress",
        blockedBefore: true,
        isBlocked: false,
        blockerCategory: "",
        stage: "kickoff",
        at: at(3)
      },
      {
        implementationId: implementation.id,
        taskId: implementation.id * 10,
        statusBefore: "done",
        status: "in_progress",
        blockedBefore: false,
        isBlocked: false,
        blockerCategory: "",
        stage: "kickoff",
        at: at(4)
      }
    ];
  });
}

test("small cohorts never receive playbook recommendations", () => {
  const report = buildPlaybookLearningReport({
    cohort: cohort(MIN_COMPARABLE_IMPLEMENTATIONS - 1),
    transitions: transitionsFor(cohort()),
    taskEvents: repeatedTaskSignals(cohort()),
    customerPulses: cohort().slice(0, 3).map((item) => ({
      implementationId: item.id,
      response: "need_support"
    }))
  });

  assert.equal(report.status, "insufficient_evidence");
  assert.equal(report.recommendations.length, 0);
  assert.equal(report.templateChanged, false);
});

test("qualified recommendations cite stage timing, categorized waits, rework, and voluntary support signals", () => {
  const implementations = cohort();
  const report = buildPlaybookLearningReport({
    templateId: 20,
    revision: 3,
    comparableSince: "2026-01-01T00:00:00.000Z",
    cohort: implementations,
    transitions: transitionsFor(implementations),
    taskEvents: repeatedTaskSignals(implementations),
    customerPulses: implementations.slice(0, 3).map((item, index) => ({
      implementationId: item.id,
      response: index === 0 ? "some_concerns" : "need_support"
    }))
  });
  const recommendationIds = report.recommendations.map((item) => item.id);

  assert.equal(report.status, "evidence_ready");
  assert.equal(report.stageTiming.find((item) => item.stage === "configuration").medianDays, 8);
  assert.equal(report.waitingReasons[0].implementationCount, 3);
  assert.equal(report.waitingReasons[0].medianDays, 2);
  assert.equal(report.rework[0].implementationCount, 3);
  assert.equal(report.customerSupport.responseCount, 3);
  assert.ok(recommendationIds.includes("stage-configuration"));
  assert.ok(recommendationIds.includes("wait-customer_input"));
  assert.ok(recommendationIds.includes("rework-kickoff"));
  assert.ok(recommendationIds.includes("customer-support"));
  assert.equal(report.templateChanged, false);
  assert.ok(report.recommendations.every((item) => item.requiresHumanReview && item.evidence));
});

test("uncategorized waits and unrelated or invalid pulse responses are excluded", () => {
  const implementations = cohort();
  const taskEvents = repeatedTaskSignals(implementations).map((item) => ({
    ...item,
    blockerCategory: ""
  }));
  const report = buildPlaybookLearningReport({
    cohort: implementations,
    transitions: transitionsFor(implementations),
    taskEvents,
    customerPulses: [{ implementationId: 1, response: "customer_score_1" }]
  });

  assert.equal(report.waitingReasons.length, 0);
  assert.equal(report.customerSupport.responseCount, 0);
  assert.equal(report.customerSupport.implementationCount, 0);
});

test("stage timing ignores incomplete, skipped, negative, and excessive intervals", () => {
  const implementations = cohort();
  const transitions = transitionsFor(implementations).filter((item) =>
    item.fromStage !== "configuration"
  );
  transitions.push({
    implementationId: 1,
    fromStage: "kickoff",
    toStage: "complete",
    at: "2026-01-01T00:00:00.000Z"
  });
  const report = buildPlaybookLearningReport({ cohort: implementations, transitions });

  assert.equal(report.stageTiming.some((item) => item.stage === "configuration"), false);
  assert.equal(report.stageTiming.some((item) => item.stage === "kickoff" && item.medianDays < 0), false);
});
