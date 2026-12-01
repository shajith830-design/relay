"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { buildImplementationWorkQueue } = require("../public/implementation-work-queue");

const members = [
  { id: 1, email: "owner@example.test", role: "owner" },
  { id: 2, email: "teammate@example.test", role: "contributor" },
  { id: 3, email: "viewer@example.test", role: "executive_viewer" }
];

test("work queue ranks recorded blockers and overdue work before due-soon work", () => {
  const queue = buildImplementationWorkQueue({
    today: "2026-12-01",
    features: { blockers: true, dependencies: true },
    tasks: [
      { task_id: 1, implementation_id: 10, title: "Blocked", customer_name: "Acme", status: "in_progress", due_at: "2026-12-01", is_blocked: true, responsible_party: "relay", blocker_reason: "Access missing" },
      { task_id: 2, implementation_id: 10, title: "Overdue", customer_name: "Acme", status: "not_started", due_at: "2026-11-29" },
      { task_id: 3, implementation_id: 10, title: "Due soon", customer_name: "Acme", status: "not_started", due_at: "2026-12-03" },
      { task_id: 4, implementation_id: 10, title: "Waiting", customer_name: "Acme", status: "not_started", due_at: "2026-11-28", waiting_on: "Overdue" },
      { task_id: 5, implementation_id: 10, title: "Completed", customer_name: "Acme", status: "done" }
    ],
    members,
    teamWorkload: [{ id: 1, open_tasks: 6 }, { id: 2, open_tasks: 2 }, { id: 3, open_tasks: 0 }],
    canAssign: true
  });

  assert.deepEqual(queue.items.slice(0, 4).map((item) => item.title), ["Blocked", "Overdue", "Due soon", "Waiting"]);
  assert.equal(queue.total, 4);
  assert.equal(queue.highRiskCount, 3);
  assert.equal(queue.waitingCount, 1);
  assert.match(queue.items[0].reason, /Access missing/);
  assert.equal(queue.items[0].suggestedOwner.email, "teammate@example.test");
  assert.match(queue.items[3].nextAction, /Complete the prerequisite/);
});

test("owner suggestions use current workload and omit customer-owned tasks", () => {
  const queue = buildImplementationWorkQueue({
    today: "2026-12-01",
    tasks: [
      { task_id: 1, implementation_id: 10, title: "Relay task", customer_name: "Acme", status: "not_started", due_at: "2026-12-10", responsible_party: "relay" },
      { task_id: 2, implementation_id: 10, title: "Customer task", customer_name: "Acme", status: "not_started", due_at: "2026-12-10", responsible_party: "client" }
    ],
    members,
    teamWorkload: [{ id: 1, open_tasks: 4 }, { id: 2, open_tasks: 1 }, { id: 3, open_tasks: 0 }],
    canAssign: true
  });

  assert.equal(queue.items.find((item) => item.title === "Relay task").suggestedOwner.email, "teammate@example.test");
  assert.equal(queue.items.find((item) => item.title === "Customer task").suggestedOwner, null);
  const withoutWorkload = buildImplementationWorkQueue({
    tasks: [{ task_id: 3, implementation_id: 10, title: "Unknown load", status: "not_started", responsible_party: "relay" }],
    members,
    canAssign: true
  });
  assert.equal(withoutWorkload.items[0].suggestedOwner, null);
});

test("work queue reports when its bounded scan is incomplete", () => {
  const queue = buildImplementationWorkQueue({
    tasks: [{ task_id: 1, implementation_id: 10, title: "Open", status: "not_started" }],
    totalOpenTasks: 300
  });

  assert.equal(queue.total, 300);
  assert.equal(queue.scannedCount, 1);
  assert.equal(queue.truncated, true);
});

test("disabled plan signals are ignored and invalid dates do not create false urgency", () => {
  const queue = buildImplementationWorkQueue({
    today: "2026-12-01",
    features: { blockers: false, dependencies: false },
    tasks: [{
      task_id: 1,
      implementation_id: 10,
      title: "Unscheduled task",
      customer_name: "Acme",
      status: "not_started",
      due_at: "not-a-date",
      is_blocked: true,
      blocker_reason: "Hidden plan signal",
      waiting_on: "Hidden prerequisite",
      responsible_party: "client"
    }],
    members,
    canAssign: false
  });

  assert.equal(queue.items[0].stateLabel, "Needs owner");
  assert.doesNotMatch(queue.items[0].reason, /Hidden|Blocked/);
  assert.equal(queue.items[0].suggestedOwner, null);
});
